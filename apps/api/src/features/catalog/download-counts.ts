import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import unbzip2 from "unbzip2-stream";

/**
 * Reading download counts out of Project Gutenberg's RDF feed,
 * `rdf-files.tar.bz2`: a tar of one RDF/XML file a book
 * (`cache/epub/<id>/pg<id>.rdf`), each carrying the book's downloads in the
 * last 30 days as `<pgterms:downloads>`. The catalog CSV has no counts, and
 * Popular sorts by them.
 *
 * The tarball is about 130 MB compressed and several times that unpacked, so
 * it is streamed: bunzipped, split into files and scanned one file at a time,
 * and never written to disk. Only the counts are kept, one number a book.
 */

/** No book's RDF comes near this; a bigger entry is skipped unread rather than held in memory. */
const MAX_RDF_BYTES = 4 * 1024 * 1024;

const BLOCK = 512;

/**
 * A bzip2 decoder as a standard Transform. `unbzip2-stream` is an old-style
 * `through` stream, which `pipeline` does not drive reliably (it stalls or
 * closes early); its `write` and `end` decode synchronously and emit their
 * output and any error before returning, so a Transform can wrap them whole
 * and inherit the usual backpressure and error handling.
 */
function bunzip2(): Transform {
  const decoder = unbzip2();
  let failed: Error | undefined;
  const transform = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      decoder.write(chunk);
      done(failed);
    },
    flush(done) {
      decoder.end();
      done(failed);
    },
  });
  decoder.on("data", (data: Buffer) => transform.push(data));
  decoder.on("error", (err: Error) => {
    failed ??= err;
  });
  return transform;
}

interface TarFile {
  name: string;
  data: Buffer;
}

/** A NUL-terminated header string. */
function headerString(header: Buffer, start: number, length: number): string {
  const field = header.subarray(start, start + length);
  const end = field.indexOf(0);
  return field.subarray(0, end === -1 ? field.length : end).toString("utf8");
}

/** A header's size field: octal digits, or base-256 when its first byte has the high bit set. */
function headerSize(header: Buffer): number {
  const field = header.subarray(124, 136);
  if (((field[0] ?? 0) & 0x80) !== 0) {
    let size = (field[0] ?? 0) & 0x7f;
    for (let at = 1; at < field.length; at++) size = size * 256 + (field[at] ?? 0);
    return size;
  }
  const octal = headerString(header, 124, 12).trim();
  const size = octal === "" ? 0 : parseInt(octal, 8);
  if (!Number.isSafeInteger(size) || size < 0) throw new Error(`a tar header has a bad size: ${JSON.stringify(octal)}`);
  return size;
}

/**
 * Walk a tar stream and yield each regular file up to `maxBytes`, in order.
 * Directories, links, pax and GNU long-name records are passed over, and so
 * is a file over the cap. The stream is read to its end even past the
 * archive's end marker (its padding), so whatever feeds it can finish; it
 * throws when the stream ends before that marker, so a cut download is a
 * failure rather than a short list.
 */
export async function* tarFiles(bytes: AsyncIterable<Uint8Array>, maxBytes: number): AsyncGenerator<TarFile> {
  let pending = Buffer.alloc(0);
  // The entry being read: how many bytes of it (padding included) are left, and its parts when it is kept.
  let entry: { name: string; size: number; left: number; parts: Buffer[] | null } | null = null;

  let ended = false;

  for await (const chunk of bytes) {
    if (ended) continue;
    pending = pending.length === 0 ? Buffer.from(chunk) : Buffer.concat([pending, chunk]);
    for (;;) {
      if (entry !== null) {
        const take = Math.min(entry.left, pending.length);
        if (entry.parts !== null && take > 0) entry.parts.push(pending.subarray(0, take));
        entry.left -= take;
        pending = pending.subarray(take);
        if (entry.left > 0) break;
        if (entry.parts !== null) {
          yield { name: entry.name, data: Buffer.concat(entry.parts).subarray(0, entry.size) };
        }
        entry = null;
      }
      if (pending.length < BLOCK) break;
      const header = pending.subarray(0, BLOCK);
      pending = pending.subarray(BLOCK);
      // An all-zero block is the end of the archive.
      if (header.every((byte) => byte === 0)) {
        ended = true;
        break;
      }
      const size = headerSize(header);
      const type = String.fromCharCode(header[156] ?? 0);
      const prefix = headerString(header, 345, 155);
      const name = headerString(header, 0, 100);
      const regular = type === "0" || type === "\0";
      entry = {
        name: prefix === "" ? name : `${prefix}/${name}`,
        size,
        left: Math.ceil(size / BLOCK) * BLOCK,
        parts: regular && size <= maxBytes ? [] : null,
      };
    }
  }
  if (!ended) throw new Error("the tar stream ended before its end marker");
}

const EBOOK_ID = /<pgterms:ebook\b[^>]*\brdf:about="ebooks\/(\d+)"/;
const DOWNLOADS = /<pgterms:downloads\b[^>]*>\s*(\d+)\s*<\/pgterms:downloads>/;
const NAMED_ID = /pg(\d+)\.rdf$/;

/** The book id and downloads one RDF file records, or null when it records no count. */
export function downloadsFromRdf(name: string, rdf: string): { id: number; downloads: number } | null {
  const downloads = DOWNLOADS.exec(rdf)?.[1];
  const id = EBOOK_ID.exec(rdf)?.[1] ?? NAMED_ID.exec(name)?.[1];
  if (downloads === undefined || id === undefined) return null;
  return { id: Number(id), downloads: Number(downloads) };
}

/**
 * Every book's download count from a bzip2'd tar of RDF files. Throws when the
 * stream is not bzip2, is cut short, or is not a tar. The caller refuses an
 * empty result.
 */
export async function readDownloadCounts(compressed: AsyncIterable<Uint8Array>): Promise<Map<number, number>> {
  const counts = new Map<number, number>();
  await pipeline(compressed, bunzip2(), async (tar: AsyncIterable<Buffer>) => {
    for await (const file of tarFiles(tar, MAX_RDF_BYTES)) {
      if (!file.name.endsWith(".rdf")) continue;
      const found = downloadsFromRdf(file.name, file.data.toString("utf8"));
      if (found !== null) counts.set(found.id, found.downloads);
    }
  });
  return counts;
}

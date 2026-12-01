import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import unbzip2 from "unbzip2-stream";

const MAX_RDF_BYTES = 4 * 1024 * 1024;

const BLOCK = 512;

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

function headerString(header: Buffer, start: number, length: number): string {
  const field = header.subarray(start, start + length);
  const end = field.indexOf(0);
  return field.subarray(0, end === -1 ? field.length : end).toString("utf8");
}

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

export async function* tarFiles(bytes: AsyncIterable<Uint8Array>, maxBytes: number): AsyncGenerator<TarFile> {
  let pending = Buffer.alloc(0);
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

export function downloadsFromRdf(name: string, rdf: string): { id: number; downloads: number } | null {
  const downloads = DOWNLOADS.exec(rdf)?.[1];
  const id = EBOOK_ID.exec(rdf)?.[1] ?? NAMED_ID.exec(name)?.[1];
  if (downloads === undefined || id === undefined) return null;
  return { id: Number(id), downloads: Number(downloads) };
}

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

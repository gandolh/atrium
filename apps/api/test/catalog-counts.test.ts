import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { downloadsFromRdf, readDownloadCounts, tarFiles } from "../src/features/catalog/download-counts.js";

// Download counts from a fixture RDF tarball: nine books' RDF files (one with
// no count), a README, directories and a pax header before every entry, as
// `tar --format=pax` writes them, compressed with bzip2.

const FIXTURE_TAR = readFileSync(new URL("fixtures/catalog/rdf-files.tar.bz2", import.meta.url));

async function* chunked(bytes: Buffer, size: number): AsyncGenerator<Uint8Array> {
  for (let at = 0; at < bytes.length; at += size) yield bytes.subarray(at, at + size);
}

/** A tar header for one regular file, ustar, with its checksum left blank (the reader never checks it). */
function tarHeader(name: string, size: number, type = "0"): Buffer {
  const header = Buffer.alloc(512);
  header.write(name, 0, "utf8");
  header.write(`${size.toString(8).padStart(11, "0")}\0`, 124, "ascii");
  header.write(type, 156, "ascii");
  header.write("ustar\0", 257, "ascii");
  return header;
}

const padded = (data: Buffer) => Buffer.concat([data, Buffer.alloc((512 - (data.length % 512)) % 512)]);

describe("reading download counts", () => {
  it("streams each book's count out of the fixture tarball, in small chunks", async () => {
    const counts = await readDownloadCounts(chunked(FIXTURE_TAR, 64));
    assert.deepEqual(
      [...counts].sort(([a], [b]) => a - b),
      [
        [11, 61203],
        [36, 12544],
        [46, 40877],
        [84, 98012],
        [98, 31066],
        [1342, 87454],
        [1400, 29871],
        [64317, 45110],
      ],
    );
  });

  it("fails on a tarball cut short, rather than answering fewer counts", async () => {
    await assert.rejects(readDownloadCounts(chunked(FIXTURE_TAR.subarray(0, FIXTURE_TAR.length - 40), 64)));
  });

  it("fails on bytes that are not bzip2", async () => {
    await assert.rejects(readDownloadCounts(chunked(Buffer.from("<html>Just a moment...</html>"), 64)));
  });

  it("takes the id from the RDF, or from the file name, and refuses a file without a count", () => {
    const rdf = (about: string, downloads: string) =>
      `<pgterms:ebook ${about}>\n<pgterms:downloads rdf:datatype="x#integer">${downloads}</pgterms:downloads>`;
    assert.deepEqual(downloadsFromRdf("x/pg5.rdf", rdf('rdf:about="ebooks/7"', "12")), { id: 7, downloads: 12 });
    assert.deepEqual(downloadsFromRdf("x/pg5.rdf", rdf("", "12")), { id: 5, downloads: 12 });
    assert.equal(downloadsFromRdf("x/pg5.rdf", "<pgterms:ebook/>"), null);
  });

  it("walks a tar across chunk boundaries, passing over directories, records and files over the cap", async () => {
    const small = Buffer.from("small file");
    const big = Buffer.alloc(2000, 1);
    const tar = Buffer.concat([
      tarHeader("dir/", 0, "5"),
      tarHeader("PaxHeader", 20, "x"),
      padded(Buffer.from("20 comment=fixture\n")),
      tarHeader("dir/small.rdf", small.length),
      padded(small),
      tarHeader("dir/big.rdf", big.length),
      padded(big),
      tarHeader("dir/empty.rdf", 0),
      Buffer.alloc(1024),
    ]);
    for (const size of [1, 100, 511, 512, 513, tar.length]) {
      const files = [];
      for await (const file of tarFiles(chunked(tar, size), 1000)) files.push([file.name, file.data.toString()]);
      assert.deepEqual(
        files,
        [
          ["dir/small.rdf", "small file"],
          ["dir/empty.rdf", ""],
        ],
        `chunks of ${size}`,
      );
    }
  });

  it("refuses a tar that ends without its end marker", async () => {
    const tar = Buffer.concat([tarHeader("a.rdf", 3), padded(Buffer.from("abc"))]);
    await assert.rejects(async () => {
      for await (const _file of tarFiles(chunked(tar, 100), 1000));
    }, /end marker/);
  });
});

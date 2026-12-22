import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { LIBRARY_FILES_DIR } from "../../src/config.js";
import { initDatabase } from "../../src/db/bootstrap.js";
import { getBook, insertBook } from "../../src/db/library-store.js";
import { isConverting, startConvert } from "../../src/features/library/convert.service.js";
import { cancelOrDeleteConversion } from "../../src/features/library/service.js";
import { filePathFor } from "../../src/lib/paths.js";
import { present } from "../../src/lib/present.js";
import { convertedFileOf, holdConnection, waitFor } from "../connection.js";

const [title = "", moment = ""] = process.argv.slice(2);

await initDatabase();
const id = randomUUID();
await insertBook({
  id,
  title,
  author: null,
  format: "pdf",
  size_bytes: 8,
  progress: 0,
  created_at: new Date().toISOString(),
  last_opened_at: null,
  series: null,
  series_index: null,
  subjects: "[]",
  source: "upload",
  source_id: null,
  kind: "book",
  duration_seconds: null,
});
mkdirSync(LIBRARY_FILES_DIR, { recursive: true });
writeFileSync(filePathFor(id, "pdf"), "%PDF-1.4");

const started = await startConvert(present(await getBook(id), "the book just added"));
if (started.kind !== "started") throw new Error(`the conversion did not start: ${started.kind}`);
if (moment === "while the copy is deleted") {
  await waitFor(() => !isConverting(id), "the conversion");
  const connection = await holdConnection();
  void cancelOrDeleteConversion(id);
  await connection.letThrough(1);
} else {
  const connection = await holdConnection();
  await convertedFileOf(started);
  await connection.letThrough(moment === "after the insert" ? 3 : 0);
}
process.stdout.write(`${JSON.stringify({ id, convertedBookId: started.convertedBookId })}\n`);
setInterval(() => undefined, 1_000);

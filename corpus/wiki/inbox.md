---
summary: The inbox (INBOX_DIR, D65) — the second way a file enters the library, imported by the upload's own step. What a pass takes, skips and rejects, when it runs, what happens when an import or the delete fails, and what a writer into the inbox has to know.
updated: 2026-12-24
---

# The inbox

A storage root whose supported files are imported like uploads and then deleted
([D65](decisions.md)). The user's side of it is in
[getting-started.md](../../docs/getting-started.md#the-inbox).

## One import step

`importBook` in [`service.ts`](../../apps/api/src/features/library/service.ts) serves the upload's stream, a
file on disk and a Gutenberg download: copy to `<id>.<ext>.uploading` in the library, extract metadata and cover,
mark `<id>.<ext>.adding`, rename, insert the row, drop the marker. After a kill the next start removes the
`.uploading` file, or the marked file that has no row ([conversion-end.md](conversion-end.md)). The inbox file is
copied, never moved, because the two folders are separate mounts in the deploy. Its row has `source: "inbox"`.

## A pass

[`inbox.service.ts`](../../apps/api/src/features/library/inbox.service.ts). `scanInbox(log)` runs one; a call made
while one runs gets that one. `server.ts` starts the timer (at start, then every 60 seconds) once the two boot
sweeps are done, since they delete covers and part files that no row names yet, and stops it on shutdown.

- **Skipped:** names starting with a dot, anything that isn't a regular file (folders, links), and files whose
  modification time is under 30 seconds old.
- **Rejected** to `rejected/`: a name `detectFileType` refuses, a file of 0 bytes (2026-12-24), or a size over `MAX_UPLOAD_BYTES`. An earlier
  rejected file of the same name is kept.
- **Changed while being copied:** nothing is imported, and a later pass tries again.
- **Failed import:** the file stays, nothing is left in the library, the next pass tries again.
- **Failed delete** (the folder isn't writable by the API): the import is taken back. Keeping it would import the
  same file again on every pass, after every restart.

A process killed between the insert and the delete imports the file a second time on the next start. There is no
duplicate check.

## Writing into the inbox

A writer either uses a dot name (or a dot folder) and renames when done, or relies on the 30 seconds. A rename
keeps the modification time, so a file finished a moment ago and renamed into place is skipped by a pass asked for
at once, and taken by a later one.

An old web client refuses a library that holds a `source` it doesn't know, so a release that adds one ships the
web client with the API.

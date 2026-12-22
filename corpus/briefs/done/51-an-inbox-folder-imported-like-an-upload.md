# Brief 51: An inbox folder, imported like an upload

**Depends on:** nothing. vps-deploy task 69 adds the folder to the deployed stack after this brief and brief 52.

**Builder:** Sonnet: a new storage root and a timed pass around the upload code that exists.

**Before you start:** run `brief-board guide`.

Filed 2026-12-21 from the owner's ask that day: search and download music inside Atrium, which "downloads to a
specific path and atrium can read it" ([D65](../../wiki/decisions.md)). The inbox is that path.

## Context

Today a file enters the library only through the upload. `uploadBook` in
[`service.ts`](../../../apps/api/src/features/library/service.ts) streams it into `LIBRARY_FILES_DIR` under a path
derived from a new id (D39), checks it against `MAX_UPLOAD_BYTES`, reads its metadata and cover (`extractMeta`), and
inserts the row with `source: "upload"`. The sources are a shared list, `BOOK_SOURCES` in
[`library-book.ts`](../../../packages/shared/src/library-book.ts) (`upload`, `gutenberg`, `latex`); the web app
only compares `source` with `latex` and `gutenberg`. D59 made the upload the only way in; D65 adds the inbox. Brief
52's fetch writes into it, and a file copied in by hand arrives the same way.

The storage roots are set in [`config.ts`](../../../apps/api/src/config.ts) (`LIBRARY_DATA_DIR`, `LIBRARY_FILES_DIR`,
`THUMBNAILS_DIR`, `LATEX_PROJECTS_DIR`, `DOCUMENT_VERSIONS_DIR`), mounted one by one in
[`docker-compose.yml`](../../../infrastructure/docker-compose.yml) from `ATRIUM_*_DIR`, and made and handed to `node`
in [`Dockerfile`](../../../infrastructure/Dockerfile). The catalog refresh
([`refresh.service.ts`](../../../apps/api/src/features/catalog/refresh.service.ts)) is the server's existing timer.

## Decisions

All settled. None is open.

- **A storage root of its own.** `INBOX_DIR` in `config.ts`, from the environment like the others, defaulting to
  `<api root>/inbox`. Compose mounts `${ATRIUM_INBOX_DIR:-../apps/api/inbox}` at `/app/apps/api/inbox`; the
  Dockerfile makes the folder, hands it to `node` and sets `INBOX_DIR` beside the other roots.
- **What is imported:** each regular file at the inbox's top level that `detectFileType` in
  [`file-validation.ts`](../../../packages/shared/src/file-validation.ts) accepts, any format the upload takes, under
  the same `MAX_UPLOAD_BYTES`. Skipped and left alone: names that start with a dot (a fetch in progress writes under
  `.incoming/`), files changed in the last 30 seconds (a copy may still be running), and subfolders.
- **The upload's own code.** One import step serves both: the upload's stream and a file already on disk. It copies
  the file into the library, runs `extractMeta` and the cover, and inserts the row; an inbox file's row has
  `source: "inbox"`, a fourth value in `BOOK_SOURCES`. The inbox file is deleted once the row is in. The upload's
  behaviour and answers don't change. An imported song shows on the home grid, plays in the Dock and joins the
  Jukebox's Playlist (D56) like an uploaded one.
- **A file that can't be imported** (a format the upload refuses, or over the cap) moves to `inbox/rejected/`, with
  one warning in the log naming the file and the reason. It is never retried by itself.
- **When it runs:** one pass at start, then every 60 seconds, one pass at a time (a tick that finds a pass still
  running is skipped). The timer starts and stops with the server, like the catalog refresh. `scanInbox()` is
  exported so brief 52's fetch and brief 54's page can ask for a pass at once. No `fs.watch`: polling works the same
  in development and on a container's bind mount.
- **No duplicate check.** The same song imported twice is two items, as with two uploads.

## Files you OWN

- `apps/api/src/config.ts` (`INBOX_DIR`)
- `packages/shared/src/library-book.ts` (`"inbox"` in `BOOK_SOURCES`, and its comment)
- `apps/api/src/features/library/` (the shared import step, a new `inbox.service.ts`, the timer's start and stop)
- `apps/api/test/` (new inbox tests; fixtures it needs)
- `infrastructure/docker-compose.yml` (the mount), `infrastructure/Dockerfile` (the folder and `INBOX_DIR`)
- `.env.example` (`INBOX_DIR`, commented out like the other roots)
- `docs/` (the page that lists the storage roots)
- `corpus/wiki/` (the page on the library's storage, found from `corpus/index.md`), `corpus/log.md`

## Files you must NOT touch

- `apps/web/`, other API features, the rest of `packages/`, vps-deploy

## Steps

1. Add the root: config, compose, Dockerfile, `.env.example`.
2. Split the upload so a stream and a file on disk share one import step. Run the upload tests: same results.
3. Write `inbox.service.ts`: the pass, the move to `rejected/`, the timer and `scanInbox()`.
4. Tests:
   - an MP3 fixture copied into a temporary inbox (its time set back past 30 seconds) is imported once: one row with
     `source` `inbox`, title and author from its tags, a cover file, and the inbox is empty;
   - a dot file, a folder, and a file changed a second ago stay where they are;
   - a `.txt` file and a file over the cap move to `rejected/`;
   - two passes started together import a file once.
5. Docs: where the inbox is, what it takes, and that it empties itself.

## Acceptance

- [ ] `npm run check` passes, the upload tests unchanged.
- [ ] The tests in step 4 pass.
- [ ] With `npm run dev`, an MP3 copied into `apps/api/inbox/` shows on the home grid within about 90 seconds and
      plays in the Dock, and the inbox no longer holds it.
- [ ] `bash corpus/lint.sh` passes.

## Owner steps

- None yet. The deploy waits for brief 52 and vps-deploy task 69; then one `node cli.ts atrium server` covers all
  three.

## Owner decisions

- 2026-12-21, owner: "a service that uses spotify-dl and youtube-dl, downloads to a specific path and atrium can read
  it", then "no new service, it should be in atrium developed".

## Outcome (2026-12-22)

Built in db9b762 (the root), 49f3f4c (the one import step), 2022f32 (the pass and its tests), 034207e (docs) and
1f1a989. How it behaves is on [wiki/inbox.md](../../wiki/inbox.md).

- **Checks:** `npm run check` exit 0 (typeset 647, API 225 from 219, web 18). The eight test files that upload pass
  91 of 91 before and after the split. `bash corpus/lint.sh`.
- **Dev check:** the API and Vite on scratch storage roots, so the inbox was a scratch folder, not `apps/api/inbox/`,
  and on a port of their own. A generated tone with tags, copied in, was on the home grid 60 s later, played in the
  Dock, and had left the inbox.
- **Where it goes past the brief:** the timer is wired in `server.ts`, after the two boot sweeps, which delete files
  no row names yet. An import whose inbox file can't be deleted is taken back, or it would be imported again on every
  pass. Links are skipped, a file that changes while being copied is left for later, and a rejected file never
  overwrites an earlier one. `.gitignore`, `.dockerignore`, `README.md` and the docs pages that counted five storage
  roots changed too.
- **Not tested:** a file that changes while it is being copied.

**Owner steps:** after brief 52 and vps-deploy task 69, `node cli.ts atrium all`, not `server`: the web client bundles
the list of sources, and an old one fails to load a library that holds an inbox item.

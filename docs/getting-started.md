# Getting started

Everything needed to run Atrium on your own machine, with your own library or a throwaway one.

## Prerequisites

- Node 26 or later (`.nvmrc` pins 26.15.0) and npm 11.21.3 or later, which comes with it.
- Optional: a local Ward, the estate's sign-in service, for the "Sign in with Ward" button. Atrium has its own accounts and runs without it. Ward runs in Docker from the sibling repo, `wzd_auth/infrastructure/local`, and answers on http://localhost:8792.
- Calibre, optional. Convert shells out to its `ebook-convert`. Without it the API logs a warning at startup and each conversion fails with that reason; everything else works.
- yt-dlp, ffmpeg and Python 3.11 or later on the `PATH`, optional. [Fetching a song](#fetching-a-song) needs them; everything else works without.

## 1. Install

```bash
npm install
```

The workspaces are `packages/shared`, `packages/typeset` and `apps/*`. Their npm names keep the old scope, `@ebook-reader/*`.

## 2. Create an account, and optionally start Ward

Atrium signs people in with a local username and password. There is no Register page; make an account with the seed script, which reads `SEED_USERNAME` and `SEED_PASSWORD` from the environment or prompts for them:

```bash
SEED_USERNAME=you SEED_PASSWORD=... SEED_ROLE=member npm run seed:user -w @ebook-reader/api
```

An account that already exists is left as it is. To give an existing account a new password, add `-- --set-password` (see [Upgrading to local accounts](#upgrading-to-local-accounts)).

For "Sign in with Ward" as well, follow the README in `wzd_auth/infrastructure/local`. In short, from that folder:

```bash
docker compose up -d --build
node seed.mjs
```

`seed.mjs` registers atrium as an OpenID Connect client and writes `WARD_OIDC_ISSUER`, `WARD_OIDC_CLIENT_ID`, `WARD_OIDC_CLIENT_KEY`, `WARD_OIDC_REDIRECT_URI` and `WARD_OIDC_POST_LOGOUT_REDIRECT_URI` into this repo's `.env`. It is safe to re-run. Skip this step and leave `WARD_OIDC_ISSUER` unset, and the login page has no Ward button.

## 3. Configure

There is one `.env`, at the repo root, read by both the web app and the API.

```bash
cp .env.example .env
```

The copy runs on local accounts as it is: the `WARD_OIDC_*` lines in `.env.example` are commented out, because with `WARD_OIDC_ISSUER` set and no client key the API refuses to start. To use "Sign in with Ward", run the Ward seed (step 2) so the `WARD_OIDC_*` values are real. Every variable below is required unless marked optional; the API stops at startup with a list of what is missing.

| Variable | Purpose | Value locally |
|---|---|---|
| `VITE_API_URL` | Where the browser calls the API | `http://localhost:5173/atrium-api` (the web dev server proxies it) |
| `BASE_PATH` | Sub-path the web app is served under | `/atrium/` |
| `PORT`, `HOST` | Where the API listens | `3001`, `0.0.0.0` |
| `PUBLIC_ORIGIN` | Atrium's origin as the browser sees it, no path | `http://localhost:5173` |
| `WARD_OIDC_ISSUER` | Optional. Ward's issuer, ending in `/oidc`. Unset, atrium runs on local accounts only | `http://localhost:8792/ward-api/oidc` |
| `WARD_OIDC_CLIENT_ID` | Atrium's client id at Ward, required with the issuer | `atrium` |
| `WARD_OIDC_CLIENT_KEY` | Atrium's private key at Ward. A secret: server-side only, never logged | written by `seed.mjs` |
| `WARD_OIDC_REDIRECT_URI` | The callback as the browser reaches it, registered at Ward | `http://localhost:5173/atrium-api/auth/ward/callback` |
| `WARD_OIDC_POST_LOGOUT_REDIRECT_URI` | Optional. Where Ward returns after "Sign out of Ward too" | `http://localhost:5173/atrium/` |
| `AUTH_TRUSTED_PROXIES` | Proxies whose `X-Forwarded-For` the sign-in lockout believes, comma-separated. Required behind a container proxy: unset, every client shares one lockout counter, and the API warns at boot when `NODE_ENV=production` | `172.16.0.0/12` (Docker's default bridges; harmless locally, where the proxy is loopback) |
| `MAX_UPLOAD_MB` | Largest file one upload may be | `50` |
| `CONVERT_JOB_TIMEOUT_MS` | Last-resort ceiling on one Convert job | `86400000` (24 hours) |
| `GUTENBERG_SOURCES` | Optional. Where Discover's catalog, covers and books come from: base URLs, tried in order, separated by commas or spaces | `https://gutenberg.pglaf.org`, then `https://www.gutenberg.org` |
| `CATALOG_REFRESH` | Optional. `off` leaves Discover's catalog as it is on disk: nothing is fetched at the start or later, for a test server. A server without a copy then has no books in Discover | `on` |
| `NOTE_MAX_MB` | Largest note one save may be | `16` |
| `LATEX_TIMEOUT_MS`, `LATEX_MAX_OUTPUT_MB`, `LATEX_MAX_PROJECT_MB` | Optional LaTeX limits | defaults in `.env.example` |
| `YTDLP_PATH` | Optional. The yt-dlp a fetch runs | `yt-dlp` on the `PATH` when unset |
| `LIBRARY_DATA_DIR`, `LIBRARY_FILES_DIR`, `THUMBNAILS_DIR`, `LATEX_PROJECTS_DIR`, `DOCUMENT_VERSIONS_DIR`, `INBOX_DIR` | Optional storage roots, see below | folders under `apps/api/` when unset |

`.env.example` explains each one in more detail.

## 4. Run

```bash
npm run dev
```

This builds `packages/shared` and `packages/typeset`, then runs three processes together: the web app on Vite (port 5173), the API under `tsx watch` (port `PORT`), and a `tsc --watch` on the typesetting engine. Open http://localhost:5173/atrium/.

The web dev server serves everything on one origin, the way Caddy does in the deploy: `/atrium-api` goes to the API (prefix stripped), so the API never needs CORS. There is no `/ward` proxy: "Sign in with Ward" sends the browser to Ward's own origin (http://localhost:8792) and back to the callback under `/atrium-api`. `GET /atrium-api/health` answers without signing in.

The API's `API ready` log line lists the six storage roots it is using. Check it whenever you point Atrium at other data.

## The inbox

A file put at the top level of `apps/api/inbox/` (`INBOX_DIR`) is imported like an upload, and the folder empties itself: once the file is in the library, it is deleted from the inbox. The API looks at start and then every 60 seconds, so reload the home page after a minute or so.

- It takes what the upload takes (PDF, EPUB, MP3, MP4, WebM), up to `MAX_UPLOAD_MB`.
- It leaves alone names that start with a dot, subfolders, links, and files changed in the last 30 seconds.
- A file it can't take (another format, or too large) moves to `rejected/` inside the inbox, with a warning in the log. Nothing retries it.
- Putting the same file in twice makes two library items, as two uploads would.

The API must be able to delete from the folder. If it can't, it takes the import back, warns, and tries again on the next pass.

## Fetching a song

One command gets one song from YouTube into the inbox, as an MP3 with its title, artist, album, year and cover:

```bash
npm run music:fetch -w @ebook-reader/api -- "Kevin MacLeod Monkeys Spinning Monkeys"
```

In the container the built copy is `node apps/api/dist/scripts/fetch-music.js "<name or link>"`. It prints the file it wrote, and a running API imports that file on its next look at the inbox, within a minute.

- A name takes the first result of YouTube Music's songs search, so give the artist with the title.
- A link to `youtube.com`, `music.youtube.com` or `youtu.be` takes that video; a link to a playlist takes its first one. Links to other sites, Spotify included, are refused.
- One song per command, in quotes. A fetch that takes more than 10 minutes is stopped.
- The song still has to fit `MAX_UPLOAD_MB`, or the inbox moves it to `rejected/`.
- "yt-dlp may need an update" in the message usually means YouTube changed. The container's yt-dlp is pinned in `infrastructure/Dockerfile` ([corpus/wiki/music-fetch.md](../corpus/wiki/music-fetch.md) has the steps); locally, install the latest release.

## Upgrading to local accounts

Before local accounts (D58) every person signed in with Ward, and their profiles, notes, LaTeX projects and reading positions are keyed on their Ward subject. The first boot of a version with local accounts turns each such subject into a local account whose id is that subject, so nothing moves. The account is named `user-` and the first eight characters of the subject (`user-0a1b2c3d`), has full access, and has **no password**. The boot logs one line per account it made:

```
Ward subject 0a1b2c3d-… is now user-0a1b2c3d with no password: sign in with Ward, then set a password in Settings
```

The data belongs to those accounts. Seeding a new account for the same person makes an empty one, and linking their Ward account to it fails, because the Ward subject is already linked to the migrated account. For the first deploy:

1. Keep every `WARD_OIDC_*` variable set. Without them the migrated accounts have no way in, and the boot line says so.
2. Deploy and read the boot log for the `user-…` names.
3. Each person signs in with Ward, lands in their own library, and sets a password in Settings. From then on the password works while Ward is down.
4. For a person who cannot sign in with Ward, set the password from the server instead. It changes only the password and signs out the account's sessions:

   ```bash
   SEED_USERNAME=user-0a1b2c3d SEED_PASSWORD=... npm run seed:user -w @ebook-reader/api -- --set-password
   ```

   In the container the built copy is `node apps/api/dist/scripts/seed-user.js --set-password`. An unknown username is an error; it never creates an account.
5. Only then seed new accounts: the Discord bot's `jukebox` account, and anyone who never had a Ward account.

A username cannot be changed yet; the vendored Ward library has no rename.

## Run against a scratch library

By default the library lives under `apps/api/` (`data/`, `library/`, `images/`, `latex/`, `versions/`, `inbox/`, all gitignored). To try things without touching it, point all six storage roots somewhere else on the command line:

```bash
S=/tmp/atrium-scratch
mkdir -p "$S"/data "$S"/library "$S"/thumbnails "$S"/latex "$S"/versions "$S"/inbox
LIBRARY_DATA_DIR=$S/data LIBRARY_FILES_DIR=$S/library THUMBNAILS_DIR=$S/thumbnails \
LATEX_PROJECTS_DIR=$S/latex DOCUMENT_VERSIONS_DIR=$S/versions INBOX_DIR=$S/inbox npm run dev
```

Redirect all six together. Moving only the database leaves the other roots on the real files, which is how a test run deleted a real book on 2026-08-25. Values passed on the command line win over `.env`.

## Build, typecheck, test

```bash
npm run build        # every workspace, shared and typeset first
npm run typecheck
npm test             # the typesetting engine's suite, then the API's
```

`packages/shared` and `packages/typeset` publish their types and code from their `dist/` folders, which only a build creates. So `npm run typecheck` and `npm test` build those two packages first (`npm run build:packages`, a few seconds), and both work on a fresh clone in any order. Run a single workspace's script, such as `npm run typecheck -w @ebook-reader/api`, only after one of them has.

The API tests run on a harness that cannot reach the real library ([corpus/wiki/api-layering.md](../corpus/wiki/api-layering.md) says how).

## The docs site

The site at `/atrium/docs/` is the workspace in `apps/docs` (Docusaurus). It renders the `corpus/` wiki and adds a route table and the database schema. Its scripts are in `apps/docs/package.json`.

## Common problems

- **The API will not start and names a `WARD_OIDC_*` variable.** With `WARD_OIDC_ISSUER` set, the client id, key and redirect URI are required too. Re-run Ward's `seed.mjs`, or unset the issuer to run on local accounts only.
- **"Sign in with Ward" fails or returns an error.** Check that http://localhost:8792 answers and that `WARD_OIDC_ISSUER` points at it. The redirect URI in `.env` must match the one registered at Ward exactly; re-run `seed.mjs` if it does not. Password sign-in works while Ward is down.
- **Sign-in POSTs are refused.** `PUBLIC_ORIGIN` must be the origin in the browser's address bar, here `http://localhost:5173`.
- **Convert fails on every book.** `ebook-convert` is not on `PATH`; install Calibre.
- **Everyone gets 429 on password sign-in, in a container.** The lockout is counting the proxy, not the clients, so one person's wrong passwords lock everybody out. Set `AUTH_TRUSTED_PROXIES` to the proxy's network (`docker network inspect` shows its subnet). A log line "X-Forwarded-For ignored for the login lockout" names the peer that is missing.

# Atrium

A private library and reading room for one household: your own books, music and video on your own server, read and played in the browser, with notebooks and LaTeX documents in the same place.

<p align="center">
  <img src="docs/images/hero.webp" width="100%" alt="Atrium's library page: a rail with Library, Notes, LaTeX, Jukebox and Browse catalogs, the profile and the Light, Warm, Dark and System theme switch; a search box and an Add button; a Continue card for Pride and Prejudice with the time left; filter chips for All, Books, Music and Video; and a grid of public-domain book covers on tinted tiles">
</p>

**Status:** Personal project, built and used by its owner. Deployed on the production site at `/atrium/` since 2026-10-13, behind the estate's sign-in, with no public sign-up. What came after that deploy is built on `main` and waits on the next one: the Jukebox (a remote for a Discord music bot), the "Rail and reading table" redesign of 2026-11-13 and the Gutenberg catalog among them. The images show `main` on 2026-12-06.

## What it does

- Keeps books (EPUB, PDF), music (MP3) and video (MP4, WebM) in one library on your server. Covers come out of the files, and free classics can be imported from Project Gutenberg.
- Opens EPUB and PDF in the browser, with page turns, contents, search, three themes, two typefaces, and adjustable size, spacing and margins.
- Gives each person in the household a profile with their own reading position and settings. Switching profiles takes one tap and no password.
- Installs as an app and keeps downloaded books readable offline. The app itself has a Light, Warm, Dark or System theme, chosen per profile.
- Converts a book between EPUB and PDF with Calibre and keeps both copies linked.
- Looks up a wrong or missing title and cover on request: songs in MusicBrainz and the Cover Art Archive, books in Open Library. Nothing is looked up on upload.
- Holds paged notebooks (pen strokes and text boxes) and LaTeX projects. LaTeX compiles with Atrium's own TypeScript engine, so no TeX install is needed, and a compiled document can be published into the library.

It is deliberately smaller than a media server such as Jellyfin. It takes files by upload, or from an inbox folder it empties, reads metadata from the files and looks it up online only when you ask, one item at a time, plays only the formats a browser plays without transcoding, and keeps its own accounts, with "Sign in with Ward" as an optional second way in.

## Screenshots

<p align="center">
  <img src="docs/images/reader-flow.gif" width="100%" alt="Opening Pride and Prejudice from the Continue card, turning three pages, then switching the reader from the light theme to sepia and dark in the reader settings">
</p>

In the clip, Pride and Prejudice opens from the Continue card, three pages turn, and the reader settings (the "Aa" button) switch the reader's theme from Light to Sepia to Dark.

| The reader, with its bar showing | LaTeX: source, compiled preview and log |
|---|---|
| ![The EPUB reader on the illustrated opening page of Chapter I of Pride and Prejudice, with the bottom bar: home, contents, search, reader settings, the download and scroll-view toggles, and page 33 of 654](docs/images/reader-desktop.webp) | ![The LaTeX editor: a short made-up document about a sundial in the source pane and its compiled PDF, with a section heading, an equation and a table, in the preview pane](docs/images/latex-editor.webp) |

| Library on a phone | Reader on a phone |
|---|---|
| <img src="docs/images/library-phone.webp" width="300" alt="The library on a phone: the header with the profile, theme and account buttons, the search box, the Continue card, Browse catalogs and Add, the filter chips, and the bottom bar with Library, Notes, LaTeX and Jukebox"> | <img src="docs/images/reader-phone.webp" width="300" alt="The reader on a phone, on the first page of Chapter I of Pride and Prejudice, with the bottom bar and page 60 of 1349"> |

## How it works

`apps/web` is a React and Vite app, and the browser renders the books itself (epub.js for EPUB, PDF.js for PDF). `apps/api` is a Fastify server that stores files and covers on disk, keeps rows and per-profile progress in SQLite, runs Calibre conversions, and compiles LaTeX with `packages/typeset` on a worker thread. `packages/shared` holds the Zod contracts both apps import. Every API request carries atrium's own session cookie, and a guard checks it on every route except `/health`. Accounts are atrium's own, and "Sign in with Ward" is a second way in. More in [docs/architecture.md](docs/architecture.md).

## Run it locally

Requires Node 26 or later, with npm 11.21.3 or later. Calibre is optional; without it only Convert fails. Atrium runs on its own accounts with no other service. "Sign in with Ward" is optional: it needs a local Ward, the container in the sibling repo's `wzd_auth/infrastructure/local`, whose `seed.mjs` writes atrium's `WARD_OIDC_*` settings into `.env`.

```bash
npm install
cp .env.example .env     # runs on local accounts as it is; Ward's seed.mjs adds the WARD_OIDC_* values
npm run dev              # web on :5173, API on :3001
```

Then open http://localhost:5173/atrium/ and sign in with a local account (`npm run seed:user -w @ebook-reader/api` makes one) or with "Sign in with Ward". Starting Ward, using a scratch library, env vars and tests: [docs/getting-started.md](docs/getting-started.md).

## Project layout

| Path | What lives there |
|---|---|
| `apps/web` | The client: library, reader, notes, LaTeX editor, Jukebox |
| `apps/api` | The API: library storage, profiles and progress, Convert, LaTeX compiles, Jukebox |
| `apps/docs` | The Docusaurus docs site, built from `corpus/` and the TypeScript |
| `packages/shared` | Zod schemas and types shared by web and API |
| `packages/typeset` | The LaTeX-subset typesetting engine |
| `infrastructure` | Dockerfile and compose file for the API container |
| `corpus` | Project wiki and the briefs that built it |

## Docs

- [docs/](docs/README.md): setup, architecture and the images used here
- Docs site: served at `/atrium/docs/` (source in `apps/docs`)
- Project wiki: [corpus/](corpus/index.md), with the decisions, glossary, status and briefs

## License

No license yet; all rights reserved.

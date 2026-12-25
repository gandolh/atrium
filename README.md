# Atrium

A private library and reading room for one household. Your books, music and video sit on your own server, and you read
and play them in the browser.

<p align="center">
  <img src="docs/images/hero.webp" width="100%" alt="The library: a rail with Library, Notes, LaTeX, Jukebox and Browse catalogs, a Continue card for Pride and Prejudice, filters for books, music and video, and a shelf of public-domain covers">
</p>

**Status:** Personal project, live and in use by its owner. There's no public sign-up. The
[status page](corpus/wiki/status.md) says what was built when, and what still waits for a deploy.

An atrium is the open room in the middle of a Roman house.

## What it does

- Takes EPUB, PDF, MP3, MP4 and WebM by upload, or from an inbox folder that it empties. Covers come out of the files.
  Free classics can be fetched from Project Gutenberg.
- Reads EPUB and PDF in the browser, with contents, search, three themes, two typefaces and your own size, spacing and
  margins.
- Gives everyone at home a profile with their own place in each book. Switching takes one tap and no password.
- Installs as an app and keeps the books you downloaded readable without a network.
- Converts between EPUB and PDF with Calibre and keeps both.
- Looks a missing title or cover up when you ask, one item at a time. It never goes online by itself after an upload.
- Holds notebooks for pen and text, and LaTeX documents. Its own typesetting engine compiles them, so you don't install
  TeX, and the result can go into the library.
- Works as a remote for a Discord music bot, the Jukebox.

It's smaller than a media server such as Jellyfin on purpose. It plays only what a browser plays, and it never
transcodes.

## Screenshots

<p align="center">
  <img src="docs/images/reader-flow.gif" width="100%" alt="Pride and Prejudice opens from the Continue card, three pages turn, and the reader's settings switch it from light to sepia to dark">
</p>

| The reader | A LaTeX document |
|---|---|
| ![The first page of chapter II of Pride and Prejudice with the reader's bar: home, contents, search, settings and page 37 of 643](docs/images/reader-desktop.webp) | ![The LaTeX editor: a short document about a sundial on the left and its compiled page on the right](docs/images/latex-editor.webp) |

| The library on a phone | The reader on a phone |
|---|---|
| <img src="docs/images/library-phone.webp" width="280" alt="The library on a phone: search, the Continue card, Browse catalogs, Add, and a bar with Library, Notes, LaTeX and Jukebox"> | <img src="docs/images/reader-phone.webp" width="280" alt="A page of Pride and Prejudice on a phone with the reader's bar below it"> |

The library shown is a throwaway one with books from Project Gutenberg. [docs/images/shots.md](docs/images/shots.md) has
the recipe.

## How it works

The browser draws the books itself, with epub.js and PDF.js. A Fastify server keeps the files and covers on disk and
everything else in SQLite, runs Calibre, and compiles LaTeX on a worker thread. The web app and the server share one
package of zod schemas, so they agree on every request. Accounts are Atrium's own, with "Sign in with Ward" as a second
way in. More in [docs/architecture.md](docs/architecture.md).

## Run it locally

You need Node 26 and npm 11.21.3 or later. Calibre is optional: without it only Convert fails.

```bash
npm install
cp .env.example .env
npm run seed:user -w @ebook-reader/api   # makes your account, asks for a username and password
npm run dev
```

Open <http://localhost:5173/atrium/>. The API is on port 3001. To try it without touching a library you already have,
point its folders somewhere else, as [docs/getting-started.md](docs/getting-started.md#run-against-a-scratch-library)
shows. The same page covers the settings, the tests and sign-in with Ward.

## Project layout

| Path | What lives there |
|---|---|
| `apps/web` | The app: library, reader, notes, LaTeX, Jukebox |
| `apps/api` | The server |
| `apps/docs` | The docs site, built from the wiki and the code |
| `packages/shared` | The API contract |
| `packages/typeset` | The LaTeX engine |
| `infrastructure` | The API's Dockerfile and compose file |
| `docs` | Setup, architecture, the main flows, and the images used here |
| `corpus` | The project's wiki and the briefs that built it |

## Docs

- [docs/](docs/README.md): setup, architecture, and charts of the five things people do most
- [corpus/](corpus/index.md): decisions, glossary, where things stand
- [PRODUCT.md](PRODUCT.md): who it's for and why

## License

No license yet; all rights reserved.

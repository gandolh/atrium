# README images

How each image was made, so the next refresh is a re-run. Re-take an image when the screen it shows changes.

| File | Shows | How to reach that state | Viewport | Data | Taken |
|---|---|---|---|---|---|
| hero.webp | Library home with the Continue card and covers | sign in, pick the profile, open a book once so Continue fills, return home | 1440×900 @2x | scratch library below | 2026-12-06 |
| reader-desktop.webp | EPUB reader on the illustrated opening page of Chapter I of Pride and Prejudice, bar showing | open the book, Show contents, "Chapter I.", close the contents, move the mouse to the bottom | 1440×900 @2x | same | 2026-12-06 |
| reader-flow.gif | Open from Continue, three page turns, theme Light → Sepia → Dark | eight screenshots of those steps, stitched (see below) | 1280×800, scaled to 960 | same | 2026-12-06 |
| latex-editor.webp | LaTeX editor with a compiled made-up document | LaTeX, New project, title "Sundial notes", paste the source below, Compile, then Fit width (100% in this pane; the zoom steps skip 120%) | 1440×900 @2x | made-up document | 2026-12-06 |
| library-phone.webp | Library home on a phone | same state as the hero | iPhone 14 emulation, scaled to 780 px wide | same | 2026-12-06 |
| reader-phone.webp | Reader on a phone, first page of Chapter I | open the book where its saved place is Chapter I's first page, tap the middle to show the bar (see below) | iPhone 14 emulation, scaled to 780 px wide | same | 2026-12-06 |

## Demo data

The owner's real library never appears. The screenshots use a throwaway library of public-domain books:

1. Download Project Gutenberg EPUBs (`https://www.gutenberg.org/ebooks/<id>.epub3.images`) into a scratch folder. These were used: 1342 Pride and Prejudice, 84 Frankenstein, 2701 Moby-Dick, 11 Alice's Adventures in Wonderland, 1661 The Adventures of Sherlock Holmes, 345 Dracula, 1260 Jane Eyre, 768 Wuthering Heights, 35 The Time Machine, 174 The Picture of Dorian Gray, 98 A Tale of Two Cities, 1400 Great Expectations, 16 Peter Pan, 2554 Crime and Punishment. Leave out any book whose cover credits a living person; Kafka's Metamorphosis (5200) was removed for that reason.
2. Start the dev servers on scratch storage roots, as in [getting-started.md](../getting-started.md#run-against-a-scratch-library). Check the `API ready` log line: all five roots must be under the scratch folder.
3. Sign in with a test account (never the owner's) and keep the profile called "Default". Upload the EPUBs with the library's Upload files button.
4. Reader settings must be Light, Newsreader, 18px when you finish; the GIF changes the theme.

The API needs the full set of settings in `.env.example`, so copy `.env.example` to `.env` (it is gitignored) and
keep the five storage roots on the command line, which wins over `.env`. On 2026-12-06 the account came from
`npm run seed:user -w @ebook-reader/api` with `SEED_USERNAME`/`SEED_PASSWORD` set and stdin closed, and the books went
in through `POST /atrium-api/library` (multipart, one file each) after `POST /atrium-api/auth/login`.

The LaTeX document is made up:

```latex
\documentclass{article}
\title{The Sundial in the Courtyard}
\begin{document}
\maketitle

\section{Why the shadow moves}
A sundial reads the sun's hour angle $h$, which grows by $15^\circ$ every hour. On a horizontal dial at latitude $\varphi$, the shadow for hour angle $h$ falls at an angle $\theta$ from the noon line, where
\begin{equation}
\tan\theta = \sin\varphi \, \tan h .
\end{equation}

\section{The hour lines at $45^\circ$ north}
\begin{tabular}{lr}
Hour & Angle from noon \\
\hline
9 a.m. & $35.3^\circ$ \\
10 a.m. & $22.2^\circ$ \\
11 a.m. & $10.7^\circ$ \\
\end{tabular}

\begin{itemize}
  \item The gnomon points at the celestial pole, so its edge rises at the latitude angle.
  \item Sun time and clock time drift apart by up to a quarter of an hour over the year.
\end{itemize}
\end{document}
```

## Capture

On 2026-12-06: Playwright scripts outside the repo with the preinstalled Chromium, service workers blocked, signed in the
way `apps/web/e2e/fixtures.ts` does (log in through the API, set the profile's theme to `light`, put the profile id in
`localStorage`). Then `ffmpeg -i shot.png -c:v libwebp -quality 82 shot.webp`, with `-vf scale=780:-1:flags=lanczos`
for the phone shots. Traps in the reader:

- On a phone a layer sits over the bottom bar, so its buttons take a DOM `click()`, not a pointer click; the phone
  reader has no Next page button, so a page turn there is a tap or the right-arrow key.
- The contents panel stays open or shut from one visit to the next, so check for Show contents before pressing it.
- On a phone, the contents entry "Chapter I." lands in the list of illustrations, and that place is saved as the
  reading position. To get the phone onto Chapter I, search the book for "truth universally acknowledged", open the
  result, then open the book again from the library so the search highlight is gone, and tap the middle of the page
  to show the bar.
- The reader themes are Light, Sepia and Dark; the app's own theme switch says Light, Warm, Dark and System.

The GIF is stitched from screenshots, not recorded. `agent-browser record start` opens a fresh browser context, which drops the chosen profile and the cached book, so the recording showed the profile picker and a download bar. Take one screenshot per step at 1280×800, list them with a hold time each in an ffmpeg concat file (`file '01.png'` / `duration 1.8`, and so on), then:

```bash
ffmpeg -f concat -safe 0 -i list.txt \
  -vf "scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" \
  -vsync vfr -loop 0 reader-flow.gif
```

Check every frame before committing: `ffmpeg -i reader-flow.gif -vsync 0 frame%02d.png`.

---
summary: Dated snapshot (2026-11-02) of Atrium, per area — the media library (books, music, video) and its readers, Notes, the LaTeX editor on its own typesetting engine, profiles, accounts (local plus "Sign in with Ward", in production since 2026-10-13), the Jukebox, the two improvement sweeps (done 2026-10-03 and 2026-10-27), the metadata lookup (2026-10-28); what is deployed, what the owner still owes, and where the older history lives. The web app wears the "Rail and reading table" redesign (D63, 2026-11-13): a rail and bottom bar shell, stronger tints, sentence-case labels; it needs the web deploy.
updated: 2026-12-28
---

# Status — 2026-11-02

On 2026-12-22 `npm run check` passes with 940 tests (647 in the typesetting
engine, 275 in the API, 18 in the web app). Brief numbering restarted at 01 on
2026-11-02 (see [`../log.md`](../log.md), "Briefs reset"); briefs 56 to 81 are
in `briefs/todo/`, and briefs 53 and 54 wait in `briefs/blocked/`.

## By area

- **The media library** (books since 2026-07-02, music and video since
  2026-07-16). Upload PDF, EPUB, MP3, MP4 or WebM; covers are extracted on the
  server (video covers in the browser, D40); per-kind areas at `/books`,
  `/music`, `/videos`; the Gutenberg discover page (**More** adds
  books since 2026-12-24, not deployed); PDF ⇄ EPUB conversion
  through Calibre (D34, 2026-08-26); cross-library search on the home
  (2026-08-24). **Look up…** asks MusicBrainz or Open Library on request and
  applies only the ticked fields (D59, 2026-10-28)
  ([conversion.md](conversion.md), [jellyfin-comparison.md](jellyfin-comparison.md)).
  An inbox folder imports like an upload ([inbox.md](inbox.md)), and a command
  fetches a song from YouTube into it ([music-fetch.md](music-fetch.md)), both
  2026-12-22 and not deployed. Since 2026-12-24 (not deployed) an
  empty file is refused and a blank title takes the file's name. An empty download from Project Gutenberg tries
  the next source (2026-12-26, not deployed).
- **The readers** (2026-07-02, Reading Room since 2026-08-24). PDF and EPUB
  read in the browser, with per-profile progress and resume (the later reading
  wins over an older one sent later, 2026-12-23, not deployed; an EPUB keeps its line through a resize, a key in
  its text turns one page, 2026-12-24, and in scroll view a book opens on the line it was left at, 2026-12-25, not
  deployed, [reader-place.md](reader-place.md)), offline reading as
  an installable PWA ([reader.md](reader.md), [pwa.md](pwa.md),
  [design.md](design.md)).
- **Notes** (2026-07-20, extended 2026-08-30). Per-profile paged notebooks with
  ink tools, folders and PDF export; an unsaved-notes stash survives an expired
  session (2026-10-21), and an old tab doesn't replace a newer text
  (2026-12-22, [note-saving.md](note-saving.md)). The editor's writing half sits in the note kit behind one
  entry file (2026-12-02, [note-kit.md](note-kit.md)). Below 768 px its tools fold into one row with a
  "More tools" panel over the page (2026-12-24); it needs the web deploy. Each page is portrait or
  landscape (2026-12-02); it needs `node cli.ts atrium all`. A "Handwriting to text"
  switch reads written lines into text boxes in the browser (2026-12-04, brief 36,
  [note-kit-writing-assist.md](note-kit-writing-assist.md));
  it needs `node cli.ts atrium deploy` and the owner's phone test.
- **Checked models** (2026-12-22, brief 55). Saving a note and converting a book each have a TLA+ model that TLC walks in
  every order: the `verify-notes` and `verify-conversions` skills. Both hold with today's code
  ([note-saving.md](note-saving.md), [conversion-end.md](conversion-end.md)). The reading place kept for reading
  without a network has a third, `verify-reading-place` (2026-12-24, brief 81): it found three ways its first rule
  broke, each replayed. All three are repaired: two by brief 93, and the one of two page turns by brief 94, where a
  browser counts its page turns and the server takes only a later one from the same browser ([pwa.md](pwa.md)). An
  answer corrects the lists that are kept and fetches none (brief 95), and marks only the page turn it is for as sent
  (2026-12-25, brief 96). The opening of any book gives way to a page turned elsewhere meanwhile (brief 97),
  and a kept row has the later place of a book and its converted copy (brief 98). Eight
  counts are held back for the pages a book is left by (brief 99). A browser whose
  count is behind the server's counts on from there (brief 100). A page of an older download outlives its
  tab (brief 101). A page is sent once more when the network comes back while a try to send it is
  still failing (2026-12-26, brief 119). A list of books that is being taken in never writes its older place over a
  page that was just sent (2026-12-28, brief 120). `npm run check` fails
  when a file a model covers changes without it. The five main
  flows are drawn in [`docs/user-flows.md`](../../docs/user-flows.md).
- **LaTeX** (2026-08-27). An editor with projects, drafts and published
  versions, on Atrium's own TypeScript typesetting engine (D38): a declared
  subset of LaTeX, figures, tables, bibliography and math (2026-08-26 to
  2026-08-29), compiled on a worker thread ([latex.md](latex.md),
  [typeset.md](typeset.md), [typeset-scope.md](typeset-scope.md)). Since 2026-12-23 an old
  tab doesn't write over what another device saved ([latex-saving.md](latex-saving.md)); since 2026-12-25 a save to the
  gallery that fails leaves nothing half-done. Neither is deployed.
- **Profiles** (2026-08-25). An identity boundary inside an account, not a
  security one (D35). Since 2026-12-23 the profile on the screen and the one the
  server answers for stay the same, also in a second tab and after a pick
  without a network ([profile-switch.md](profile-switch.md)); not deployed.
  Since 2026-12-24 (not deployed) deleting a profile moves its LaTeX projects to
  the default one, as its notes, and the button reads "Move & delete" for both.
- **Accounts** (2026-10-13, in production). Atrium's own accounts again (D58):
  a local password, with "Sign in with Ward" as a second way in, on Ward's
  vendored library. Ward's record of the cutover says production atrium serves
  its own `/auth/session` with Ward enabled since 2026-10-13. Since 2026-11-19 (built,
  not deployed) linking and unlinking Ward ask for the password again,
  and Account settings let a person change their username (a look-alike of another name is
  refused). Profiles are keyed by the account id, so a rename cuts nothing off. Since 2026-12-22 (built,
  not deployed) on ward-auth 1.3.0, 1.4.0 since 2026-12-25: the sign-in words and the sign-in form's submit are the library's, and the
  API refuses a write from another origin.
- **The Jukebox** (2026-10-08 to 2026-10-09, fixes 2026-10-27). Atrium owns
  every Player and its Queue (D57); the Discord bot is a speaker limited to the
  `jukebox` role (D55) ([jukebox.md](jukebox.md)). A browser on the server to play the music, on
  imbatranimOS's pattern, was researched on 2026-12-04: one listener at most fits inside the OS's cap, and a tab can
  play the file itself ([research-embedded-browser.md](research-embedded-browser.md)); nothing was filed.
- **The API** (2026-08-30; the house code structure since 2026-11-12, D62). Features of
  routes, service and store over Knex and `better-sqlite3` (D47), zod schemas on every
  route through the type provider, a test harness since 2026-10-03
  ([api-layering.md](api-layering.md)).
- **The improvement sweeps.** The 2026-09-25 sweep was worked through by
  2026-10-03, every API fix with a regression test; the 2026-10-20 sweep by
  2026-10-27 (the login lockout behind the proxy, migrated passwordless
  accounts, the Jukebox's delete, idle and failure fixes, the tile menu from the
  keyboard).
- **The house style** (2026-11-11, D60). Prettier at 120, the vendored `house-style` 1.1.0 ESLint
  config with typed rules, knip, dependency-cruiser, and `npm run check` /
  `npm run check:fast` as the gate. Zero lint errors; the 298 warnings left are
  `no-non-null-assertion`. React's compiler rules are errors again since 2026-12-14, once briefs 41 to 43 fixed their 48 places. Since 2026-12-14 the repo has no import cycle and
  `no-circular` is the house preset's error everywhere, the typeset package and the
  LaTeX editor included. `check-structure` runs strict since 2026-11-12. TypeScript is 6.0.3.
- **Base UI by the conventions, and a System theme** (2026-11-11, D61). Every Base
  UI import sits under `components/ui/` and `check-base-ui` runs strict (0 errors,
  0 warnings). The contents and search panels are drawers; the theme and the
  reading font are guarded toggle groups; the update prompt is a Base UI toast;
  stacking comes from `--z-index-*` tokens; `better-tailwindcss` runs in
  `npm run lint`. System is a fourth theme choice, stored per profile, so the
  shared schema gained `"system"` and the API needs the deploy too.
- **The redesign** (2026-11-13, D63). The shell is a 232 px rail at 1280 and a 64 px bottom bar on a
  phone, with the theme group at the rail's foot or in a popover; tiles, Notes, the reader's chrome and
  every small page take the new tokens. Playwright checks (focus ring, reduced motion, 390 overflow, the
  theme group, the page-turn swipe) and `npm run check:contrast` cover it. Web deploy only; the API is
  unchanged. Since 2026-12-14 the colour wheel, the note brightness slider and the Move to choices show their
  keyboard focus ring too (brief 44); the EPUB settings sliders still show none.
- **Discover** (2026-11-30, D64). Searches Atrium's own copy of the Gutenberg catalog
  (`catalog.db`, FTS5), imported from the PGLAF mirror at start and weekly, with download counts
  for Popular monthly; Gutendex, which answered the box with a Cloudflare challenge, is gone.
  Adding a book downloads from the mirror, then gutenberg.org. Needs the API and web deploy
  (`node cli.ts atrium all`); the first start imports the catalog ([discover.md](discover.md)).
- **Downloads** (2026-11-30). A library card's menu and the LaTeX editor and list can save to the computer: the item's
  file named from its title, a draft's source as a `.zip`, its last PDF ([latex.md](latex.md)). Needs the API and web
  deploy (`node cli.ts atrium all`).
- **The web build** (2026-11-26). `npm run build` prints no warning: routes other than the library home are lazy, `react`,
  `base-ui`, `motion` and `zod` are their own chunks, and the entry chunk is 291 kB (was 1,080 kB). Needs the web deploy
  (`node cli.ts atrium deploy`); the API is unchanged ([performance.md](performance.md)).
- **Docs site** (2026-10-19). Docusaurus at `/atrium/docs`, same URLs.
- **Dependencies and the image** (2026-12-14, briefs 45 and 46). better-sqlite3 13.2.0 (SQLite 3.54.1), Node 26.15.0
  with npm 11.21.3 locally and in the image, which stays on Debian 12 because Debian 13's calibre 8.5 loses chapters
  turning a PDF into an EPUB. `npm audit` reports 0 findings: the docs site dropped typedoc on 2026-12-15 (brief 47), and with it the
  generated packages reference, and takes the fixed `domutils` through a layer of our own since 2026-12-24 (D66). Debian 12 stays an accepted call ([dependency-audit.md](dependency-audit.md)). Built and
  checked; needs the deploy (`atrium` and its docs).
- **AI tells in the UI text and look** (2026-12-01, brief 16, research only). 63 word findings (41 Change, 5 Owner, 17 Keep) and 15 look findings (8 Change, 7 Keep); the Change rows wait in [the todo](../todos/unslop-the-ui.md) for the owner's go ([ai-tells.md](ai-tells.md)).

## Next (owner)

- **Deploy** what came after 2026-10-13: the docs site, the unsaved-work
  stashes, the 2026-10-20 sweep and the metadata lookup. Two migrations (the
  Jukebox idle report and the failure budget) run on that deploy.
- **just-a-bot's restated Jukebox shapes** lack `Player.failure` and the 409
  `NOT_IN_VOICE` that `/jukebox` can now get (its `jukebox/types.ts`).
- **The bot's `jukebox` account** in production, then just-a-bot's own deploy
  (its status page has the order). On 2026-12-02 the Jukebox showed the bot offline because Atrium refuses the
  bot's sign-in; the steps are in [jukebox.md](jukebox.md), "Why the bot showed offline".

## History

The run-by-run record, with what each run fixed and how it was verified, is
[status-history.md](status-history.md) (2026-08-29 to 2026-08-30),
[status-history-v2.md](status-history-v2.md) (2026-08-26 to 2026-08-27) and
[status-history-v1.md](status-history-v1.md) (the v1 era); everything since is
in [`../log.md`](../log.md).

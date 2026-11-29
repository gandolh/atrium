# Brief 15: The page sits on gray, not beige

**Depends on:** nothing.

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-11-29 the owner said: "For my app backgrounds, i would like to have gray tones instead of beige." Atrium is one of
the five apps whose page sits on a warm ground today (Shelfmark, Lantern, Almanac, ro-housing and Atrium); the
estate's other apps are already gray, and Mercatus keeps its brand palette. Its tokens, in `apps/web/src/styles/globals.css`: the Light gallery palette's `--paper` `#eeeae2`, `--paper-raised` `#fdfbf7`, `--paper-low` `#e6e0d6`, `--paper-container` `#e4ded3`, `--paper-container-high` `#d9d2c5` and `--line`/`--line-soft` `#d0c7b9`, and the dark theme's matching tokens where they are warm.

**Sepia stays sepia**: it is a reading theme, chosen for its warmth. The kind tints (the paper tint that tells a book from a song) stay, re-based on the gray so the tint test in `corpus/wiki/design.md` still passes. The design gate's palette table in `corpus/wiki/design.md` changes with the code.

## Decisions

All settled. None of them is open.

- **The same neutral grays in all five apps**, slightly cool, like brief-board's, Satchel's and Gazette's grounds:

  | Role | Light | Dark |
  |---|---|---|
  | the page (ground, paper, page) | `#eceef1` | `#111316` |
  | a surface (cards, the table box, menus) | `#ffffff` | `#1d2024` |
  | a sunk fill (inputs, wells) | `#e2e5e9` | `#0b0c0e` |
  | the hairline | `#d5d9df` | `#34383e` |

  Map each of the app's tokens onto the role it plays; a token between two roles takes the nearer one, by OKLCH
  lightness.
- **The page and a surface stay clearly apart**: at least 5 points of OKLCH lightness in both modes (the table above gives 5.2 and 5.6),
  computed in the outcome. Every surface keeps its hairline edge.
- **Only the neutrals change.** Text, accent, state colours and the type stay. Every text and control pairing still
  meets its WCAG contrast after the change (4.5:1 body text, 3:1 large text and control edges): check each.
- **Overrides an approved palette:** the owner's ask wins over the warm ground of the approved design. Update the app's
  design record (`DESIGN.md` and the wiki page that lists the palette) to the new values, with the date and the reason.

## Files you OWN

- `apps/web/src/styles/globals.css` (the neutral tokens only), any test that pins their values
- the app's design record and `corpus/` pages for this brief: the outcome, `log.md`

## Files you must NOT touch

- Components, layout, type, the accent and state colours.

## Steps

1. Before shots: the library home, a book's detail, Notes, at 1280x800 light and 390x844 dark.
2. Change the tokens; fix any test that pinned them.
3. After shots, the same screens and sizes; the lightness gaps and the contrast pairs in the outcome.

## Acceptance

- [ ] No neutral token in `apps/web/src/styles/globals.css` keeps a warm hue (OKLCH hue between 30 and 110 with chroma over 0.005).
- [ ] The page to surface gap meets the numbers above, and every text pairing meets WCAG, as the outcome lists.
- [ ] Before and after shots are in the brief's verify folder.
- [ ] `npm run check` exits 0.

## Owner steps

- Look at the before and after shots.
- `node cli.ts atrium deploy` from the vps-deploy checkout.

## Owner decisions

- Asked 2026-11-29 (owner): gray tones instead of beige for the app backgrounds. The exact grays, the gap rule and the
  five apps are the controller's calls, matching the estate's gray apps.

## Outcome

Built 2026-11-29, inline in the main session.

- **Tokens** (`apps/web/src/styles/globals.css`). Light gallery: paper `#eceef1`, paper-raised `#ffffff`,
  paper-low `#e2e5e9` (the sunk role), line and line-soft `#d5d9df`. Dark: paper `#111316`, paper-raised
  `#1d2024`, paper-low `#0b0c0e`, line and line-soft `#34383e`. The tokens between roles became grays (OKLCH
  chroma about 0.006, hue about 258) at their old WCAG luminance, on the side that never lowers contrast:
  paper-container `#dcdfe2`/`#2a2b2e`, paper-container-high `#d0d3d7`/`#313336`, outline
  `#7e8084`/`#727578`. The light and dark reading themes (`--theme-light-*`, `--theme-dark-*`: bg, surface,
  border) follow the same values, and the light elevation shadows moved from `rgb(40 30 10)` to
  `rgb(17 19 22)`. The `theme-color` meta follows the light paper.
- **Unchanged:** sepia (every token), the kind tints and `tile-initial`, the PDF cover's paper and ink, the
  ink-fill button, text, accents, danger and the code colours.
- **No warm neutral left** in Light or Dark: every changed token passes the hue check.
- **Page to raised gap**, OKLCH lightness: light 94.8 → 100.0 (5.2, was 5.1), dark 18.6 → 24.2 (5.6, was 8.3).
- **Contrast** (new, with the old value where it dropped):

  | Light | paper | raised | low | container | container-high |
  |---|---|---|---|---|---|
  | ink | 14.95 | 17.37 | 13.75 | 12.99 | 11.57 |
  | ink-variant | 5.97 | 6.93 | 5.49 | 5.18 | 4.62 |
  | accent / progress | 6.90 | 8.02 | 6.35 | 5.99 | 5.34 |
  | danger | 6.05 | 7.03 | 5.56 | 5.25 | 4.68 |
  | code command / arg | 6.69 / 7.15 | 7.78 / 8.31 | 6.16 / 6.58 | 5.82 / 6.21 | 5.18 / 5.53 |
  | outline (3:1) | 3.40 | 3.96 | 3.13 | 2.96 | 2.63 |

  | Dark | paper | raised | low | container | container-high |
  |---|---|---|---|---|---|
  | ink | 15.25 (15.67) | 13.40 | 16.04 (16.12) | 11.60 | 10.38 |
  | ink-variant | 7.02 (7.22) | 6.17 | 7.39 (7.43) | 5.34 | 4.78 |
  | accent | 9.08 (9.33) | 7.98 | 9.55 (9.60) | 6.91 | 6.18 |
  | danger | 9.02 (9.27) | 7.93 | 9.49 (9.54) | 6.86 | 6.14 |
  | progress (3:1) | 4.55 (4.67) | 3.99 | 4.78 (4.81) | 3.46 | 3.09 |
  | code command / arg | 9.24 / 8.24 | 8.12 / 7.24 | 9.71 / 8.67 | 7.03 / 6.27 | 6.29 / 5.61 |
  | outline (3:1) | 4.02 (4.09) | 3.53 | 4.22 | 3.05 | 2.73 |

  The dark drops come from the table's dark paper, which is a shade lighter than today's. Each pair stays
  above its bar. The outline on the container fills (2.96 and 2.63 light, 2.73 dark on container-high) was
  already under 3:1 before and is a little higher now (2.95, 2.62 and 2.68). The code colours keep at
  least 6.5:1 on their editor ground (`paper-low`).
- **Kind tints:** unchanged, so the closest pair is still 0.029 apart in OKLab. Their distance from the page is
  now 0.036 to 0.049 in light (was 0.030 to 0.036) and 0.078 to 0.088 in dark (was 0.093 to 0.102). Each
  still reads off the page. `wiki/design.md` records it.
- **Shots:** `corpus/verify/2026-11-29-gray-not-beige/`, before and after for the library home, the reader
  (the EPUB "A Small Tale", standing in for a book's screen: the shots spec has no detail screen) and Notes at
  1280x800 light and 390x844 dark. They were taken with `apps/web/e2e/shots.spec.ts` against the dev servers
  on five scratch storage roots, with a scratch account, a made-up EPUB and a note added through the API.
  `E2E_CHROMIUM` pointed at the local Chromium because Playwright's bundled headless shell isn't downloaded.
  The four PDF reader shots failed on both trees because the scratch library has no PDF. A pixel sample of
  the ground reads `#eeeae2` → `#eceef1` and `#110f0d` → `#111316`.
- **Checks:** `npm run check` passed.

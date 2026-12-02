# Brief 18: Library cards fill their row's height, and the artwork scales into the room

**Depends on:** nothing.

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "All cards should have full height on atrium library. Fill the gaps if needed with
background and images can scale."

What the code does today:

- The grid in [LibraryHome.tsx](../../../apps/web/src/library/LibraryHome.tsx) (`GRID`) uses `items-start`, so each card
  is as tall as its own content. A card's caption (`min-h-16`, title, author, format) grows with the title, so cards in
  one row end at different heights.
- In [CoverCard.tsx](../../../apps/web/src/library/CoverCard.tsx) the media box is `aspect-[2/3]` for books and music
  and `aspect-[4/3]` for video (which spans two columns). `CoverArt` draws a music cover as a square,
  `max-h-full max-w-full`, centred in the 2:3 box, so tint bands show above and below it. Video art is `object-contain`
  with `max-h-full max-w-full`, so small art stays at its stored size. A PDF cover is `object-contain object-bottom`
  on the white `pdf-page` ground. EPUB covers are `object-cover`.
- `CoverArt` is also used by the resume cards in [ContinueReading.tsx](../../../apps/web/src/library/ContinueReading.tsx).
- The record, `wiki/design-components.md` ("Tiles"), says "Book 2:3, music 1:1, video 4:3: the tile's box", stored
  video art letterboxed and never cropped (D40). The code gives music a 2:3 box, so the record is already behind the
  code on that point.

## Decisions

All settled. None of them is open.

- **Every card fills its grid cell's height.** The grid stretches its items, and the motion wrapper and the card are
  full height, so the cards of a row share their top and bottom edges. Columns, gaps and the six tiles at 1280 stay.
- **The media area takes the extra height.** It keeps today's aspect as its minimum and grows (`flex-1`); the caption
  keeps its natural height at the card's foot, with the ⋮ button where it is.
- **Artwork is never cropped, and it scales.** Every kind's art is drawn at the largest size that fits the media area
  (`object-contain` at full width and height), so small art scales up. EPUB covers, which fill a 2:3 box exactly,
  look as today until a row stretches them. This keeps D40's "never cropped" and extends it to every kind.
- **The gaps get a background: a blurred copy of the same art.** Behind the contained image sits a decorative copy
  (`alt=""`, `aria-hidden`, the same URL so no second download), `object-cover`, blurred, a little enlarged and dimmed,
  clipped by the cover's 8 px radius. Controller's call (owner may overrule): a blurred copy of the art, as music and
  video apps letterbox a cover. The alternatives were the plain kind tint (today's look, which is what the owner saw
  as a gap) or one colour sampled from the art (canvas work per cover).
- **PDF covers keep their white page ground**, which already is their background, bottom-anchored as today.
  **Coverless tiles** keep the tint and the title initial; their fallback simply grows.
- **The resume cards** get the same art treatment through `CoverArt`; their own layout does not change.
- **Updates an approved record.** The tiles line in `wiki/design-components.md` changes to: media area 2:3 (video 4:3)
  growing with its row, art contained and scaled, the gaps filled by a blurred copy, never cropped.

## Files you OWN

- `apps/web/src/library/LibraryHome.tsx` (`GRID` and the skeleton), `apps/web/src/library/CoverCard.tsx`,
  `apps/web/src/library/CoverFallback.tsx` if the fallback needs to grow
- `corpus/`: the outcome, `log.md`, the tiles line in `wiki/design-components.md`

## Files you must NOT touch

- The reader, Discover's result cards, the API and its cover extraction.

## Steps

1. Seed the dev library with a mix: an EPUB with a cover, a coverless EPUB, a PDF, two songs with square art (one with a
   long title), a song without art and a video. Before shots at 1280x800 light and 390x844 dark into
   `corpus/verify/<date>-full-height-cards/`.
2. The stretch, the growing media area and the backdrop.
3. After shots, the same seed and sizes, plus sepia at 1280 and the Continue row if the seed has a book in progress.
4. Update the tiles line in `wiki/design-components.md` as the last decision says.

## Acceptance

- [ ] In every row of the shots the cards share top and bottom edges.
- [ ] No artwork is cropped; music and video art fill the media area's width or height, with the blurred copy in
      the remaining space; PDF and coverless tiles look as before apart from their height.
- [ ] Nothing truncates a title or author; the tint test still passes (strip the badges, the grid reads by kind).
- [ ] `wiki/design-components.md`'s tiles line matches the build.
- [ ] Light, sepia and dark checked, including the backdrop's contrast with the caption (the caption sits on the tint,
      not on the backdrop).
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium deploy` from the vps-deploy checkout.

## Owner decisions

- Asked 2026-12-02 (owner): full-height cards in the library, gaps filled with a background, images allowed to scale.
  Letting the media area take the extra height, "never cropped" for every kind and the blurred-copy background are the
  controller's calls.

## Outcome (2026-12-02)

Built in 31e9a79. The grid uses `items-stretch`, the motion wrapper and `CoverCard` are full height, and the media box
keeps its 2:3 (video 4:3) aspect as a minimum and takes the row's extra height (`grow`). `CoverArt` draws every
non-PDF cover `object-contain` over a decorative blurred, dimmed, enlarged copy of the same URL (`alt=""`,
`aria-hidden`), clipped by the cover's radius; so music, video and EPUB art are never cropped and scale up. PDF covers
keep the white page ground, coverless tiles keep the tint and grow. `CoverArt` serves the resume cards too, so they get
the same treatment. The tiles line in `wiki/design-components.md` is updated.

Shots (`corpus/verify/2026-12-02-full-height-cards/`, scratch storage and account: seven items, a portrait EPUB, a
coverless EPUB, a PDF, three songs incl. a long title and one without art, a video): before light 1280 and dark 390;
after light 1280, sepia 1280 and dark 390. In every row the cards share top and bottom edges; no title or author
truncates; the caption sits on the tint, not on the backdrop. Not shot: the Continue row (it did not show for the
seeded book in progress), and no before shot in sepia.

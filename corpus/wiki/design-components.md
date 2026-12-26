---
summary: Reading Room's components (rail, bottom bar, band, buttons, chips, tiles, Notes list, the note tools' fold on a phone, dock, reader chrome, inputs) and the motion rules, as shipped by D63. Split from design.md.
updated: 2026-12-27
---

# Design — components and motion

Split from [design.md](design.md), which holds the premise, colours, type, structure and the conformance checklist.

## Components
- **Rail (1280) and bottom bar (phone):** `paper-raised` with a hairline and a soft shadow. The rail's icons
  are neutral; only the current place takes `place-current`. The bar is four places, an icon over a label,
  the current one on a pill, fixed to the foot with the inset; the shell pads for it.
- **Band and top bar:** a raised band at 1280 holds search at the left and the page's actions at the right
  (Add on the library; Notes keeps its own buttons in its header card), then the user button as its last item; the band shows on every shell
  page. The user button is a secondary button (person icon and the username) that opens Signed in as, Settings
  and Sign out. A phone gets a raised top bar (wordmark, profile, a theme button that
  opens the guarded group in a popover, then the user button as an icon alone) with search right under it; its actions become a matched 48 px pair
  under the page title.
- **Buttons — primary:** solid `ink-fill`, `on-ink-fill` text, 44 px, 12px radius (a plus and the word for Add).
- **Buttons — secondary:** 1px `outline` edge on `paper-raised`. **Quiet:** no edge, `ink-variant`.
- **Questions** before something is deleted: the way out is a button "Cancel", in a dialog and in a row alike
  (2026-12-26). In a row of a playlist the title keeps 160 px while the question is open.
- **Filter chips:** pill, `outline` edge on `paper-raised`; active chip inverts to `ink-fill`. The count
  is full strength (`ink-variant` on an idle chip), zeros included.
- **Tiles:** `tint-*` ground by kind, 1px `line`, 16px radius, artwork at 8px, the offline button and ⋮
  both visible at rest. The media area is 2:3 (video 4:3) at least and
  grows with its row, so every card in a row shares its top and bottom edges. Art is contained and scaled to the
  largest size that fits (`object-contain`), never cropped (D40, extended to every kind), and the gaps are filled by a
  blurred, dimmed copy of the same art; the caption stays on the tint. A PDF's cover is the file's real first page, set below the offline button's row. The
  grid fills the width: six 154 px tiles at 1280, two at 360 and 390, four at 768. Titles, authors and notes
  never truncate. **Coverless** tiles keep the flat kind ground and add the D42 title-initial watermark.
- **Notes header card:** the title "Notes" with New folder (secondary) and New note (primary) in one raised card, 720 px
  at most; on a phone the buttons wrap under the title as a 48 px pair.
- **Notes list:** one raised card, 720 px at most, 68 px rows with hairlines. A row is its name, its details and a ⋮
  (`DotsIcon`, 40 px, 44 px on a phone, "More actions for <name>"). A note's menu: Move to…, Delete (danger). A folder's:
  New folder inside, Rename, Move to…, Delete (danger, inline confirm). Move to… opens a Dialog with a RadioGroup: Root,
  then each folder indented by depth, a folder's own subtree left out. A note drags onto a folder row (accent outline)
  or onto "Move to Root", which shows at the top of the card while a note is dragged; a polite status line reports the
  move. Touch and keyboard use Move to….
- **Note tools on a phone** (2026-12-24, drawn in `design/85-the-note-tools-fold-away-on-a-phone/`): below 768 px the
  note editor's toolbar is one row, the tool group, the ink button and, at the right end, "More tools". Both buttons are
  44 px with the tool group's edge and ground. The ink button shows a dot in the ink's colour, 6, 12 or 18 px by the
  thickness, on a 32 px disc in the sheet's colour, so black ink shows in the dark theme too. "More tools" is three
  filled dots; open, it is named "Fewer tools" and looks pressed like the toolbar's pressed buttons (`paper-raised`,
  `accent`). The panel lies over the page, as wide as the screen, on `paper` with a hairline and the float shadow:
  "Color", "Thickness" beside "Pages", "Paper", then "Handwriting to text" as a 44 px button with its sign and its
  words. The four group words are 12 px `ink-variant`. Each of the five inks has a 1 px `outline` edge, here and in the
  wide toolbar, so black ink shows on the dark ground too (2026-12-26). A message of the toolbar shows under its group
  while the panel is open. While it is folded two lines of it fill the 32 px between the buttons and the page, which
  stays where it is, and "More tools" is `accent` with a dot while "Handwriting to text" is on (2026-12-26, drawn in
  `design/115-the-folded-tools-show-that-handwriting-to-text-is-on/`). Header and folded tools take 180 px at 360, 390
  and 767 (414, 366 and 248 before). Below 380 px the header's Save button has no check mark, and the words of a failed
  save take a short line under it, 200 px in all (2026-12-27). The panel is 312 px. From 768 px up the toolbar is one
  wrapping row, as it was.
- **Resume cards:** artwork + title + source + **time remaining** + a 3px bar.
- **Player dock:** `paper-raised`, 1px top `line`; artwork, title, transport, scrub track, tabular times.
  Survives navigation. It clears the rail (at 1280) and sits above the bottom bar (on a phone).
- **Reader chrome:** running header (title / chapter), footer `chapter · %`,
  and the scrubbable rail with chapter ticks. All fade on idle.
- **Aa panel:** theme swatches drawn as miniature pages, face toggle, A−/A+.
- **Inputs:** 1px `outline`, 12px radius, 44 px tall; a 2px `accent` outline on focus.
- **Icons:** line icons, unified **1.75 stroke**, inline SVG (no icon font). The three dots of "More tools" are filled.

## Motion
Paper moves like paper: things lift, settle and fade. Nothing bounces, springs
past its mark, or slides in from off-screen.

| Moment | Behaviour | Timing | Built with |
|---|---|---|---|
| Card hover | Lift 4px, shadow deepens | 300ms `(.2,.7,.3,1)` | CSS |
| Grid re-filter | Tiles settle, 20ms stagger | 340ms | Motion Primitives |
| Cover → reader | Cover expands into the page | 420ms | Motion Primitives (shared layout) |
| Chrome fade | Reader chrome fades on idle | 600ms out / 150ms in | CSS |
| Progress rail | Scrub preview tracks pointer, commits on release | continuous | anime.js timeline |
| Dock enter | Rises from the foot on playback start | 280ms | Motion Primitives |

**One idiom.** Motion Primitives is the base (copy-in components on Motion +
Tailwind — this exact stack). **anime.js** earns its place only on the progress
rail, where an imperative timeline beats React state. **SmoothUI is
deliberately out**: it overlaps Motion Primitives almost entirely, and two
motion idioms in one app read as two apps.

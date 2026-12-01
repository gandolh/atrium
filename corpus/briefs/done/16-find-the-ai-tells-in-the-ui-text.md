# Brief 16: Find the AI tells in Atrium's text and look

**Depends on:** nothing.

**Builder:** Sonnet. It sorts findings against fixed lists and a detector's output; the taste calls go to the owner.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

Filed 2026-12-01 and widened the same day to the look. Research only. It changes no code. It ends in a wiki page that
shows the owner what an unslop pass would change, and one todo that waits for the owner's go.

## Context

On 2026-12-01 the owner asked to "unslop the UIs", with one research brief per project that has an interface. Each brief
finds what an unslop pass would search and presents what it would change in that project. The first version covered the
words only, and the owner then asked for the look as well.

For the words, "unslop" is the owner's skill of that name in the personal-skills plugin. Its 31 numbered patterns are
the marks of machine-made writing: puffery, AI vocabulary, em dashes, colons used as connectors, title case, decorative
emoji, curly quotes, chatbot phrases, filler, hedging, passive voice, and lines that say how a thing feels instead of
what it does. The estate has applied it to docs and corpus pages so far. The text the apps show has never been through
it.

For the look, every app's design was judged and approved on the estate redesign board between 2026-11-13 and 2026-11-20,
and the impeccable detector was part of that review. So the look half searches for what that review didn't settle: parts
the board didn't draw, code that drifted from the approved design, and hits the review never ruled on.

Atrium is a household's private library and reading room: books, music and video, Notes and a LaTeX editor, with the
Jukebox. Its UI text lives in `apps/web/src/` and in API errors under `apps/api/src/` that reach the page. The PWA's
names are in `apps/web/vite.config.ts`.

## Decisions

All settled. None of them is open.

- **What counts as UI text.** Every string a person reads in the interface: headings, labels, buttons, menu items, tabs,
  placeholders, helper text, empty states, toasts, dialogs and confirmations, error messages (server errors that reach
  the screen too), `aria-label`, `alt` and `title` text, the page title and meta description, and the web manifest's
  names. Not UI text: code comments, log lines, test titles, docs, the corpus, seed and demo data, and anything a person
  types in.
- **Where to look for the words.** `apps/web/src/`, `apps/web/index.html`, `apps/web/vite.config.ts`, and
  `apps/api/src/` for errors that reach the page. Leave out `packages/typeset/`'s diagnostics that copy TeX's own
  messages, which are terms of art. Book, track and video metadata is data.
- **Which patterns apply where.** Every pattern applies to sentences: intros, help text, empty states, errors,
  confirmations, about pages. Labels and buttons are too short for most of them, so for those check only title case
  (17), decorative emoji (18), curly quotes (19), AI vocabulary and fancy verbs (7, 8, 31), chatbot phrases (20) and
  synonym cycling (11). The skill's "adding soul" section doesn't apply to labels. In longer text it means naming the
  specific fact, not adding personality.
- **The UI forms of those patterns.** Search for these too: exclamation marks in neutral messages; "Oops", "Whoops" and
  "Uh oh"; "Something went wrong" with no cause and no next step (25, 27); "Successfully" and "Please" as padding (23);
  "Welcome to ..." and taglines that describe a feeling, not what the app does (27); "Get started", "Let's ..." and
  other cheerful calls (20); "Click here"; an ellipsis on a button that opens nothing; capitals typed into a string for
  emphasis (an uppercase label the design sets in CSS is not a finding); and one message worded two ways in two places.
- **Language.** English. Apply the skill's lists as written.
- **What the approved design and the rulings settle.** `corpus/wiki/decisions.md` D63 (2026-11-13) made labels sentence
  case with the redesign. The approved design is in `design/estate-redesign/` (its `README.md`, the directions and the
  shots). A string that appears word for word in the approved design keeps its words. List it as Keep and flag only a
  mechanical tell inside it: an em dash, curly quotes, an emoji or title case.
- **What counts as a look tell.** The detector's rule families, of which the commonest are a thick coloured border on
  one side of a card, gradient text, the purple-to-blue "AI palette", glows and radial halos, an eyebrow chip or kicker
  above a heading, numbered section labels, icon tiles stacked over headings, cards nested in cards, a thin border with
  a wide soft shadow, bounce easing, pulsing dots, emoji used as icons, and all-caps body text. Then impeccable's
  product slop test: a person who knows this kind of app should trust it at once, with no "strangeness without purpose"
  (over-decorated buttons, mismatched form controls, gratuitous motion, display fonts where labels belong, invented
  affordances for standard tasks).
- **Where to look for the look.** `apps/web/src/` and `apps/web/index.html`.
- **The approved look wins.** A hit that the approved design shows, or that its critiques already ruled on, is Keep with
  that reason. A visual change to anything the approved design shows is an Owner call, never a Change, because the owner
  approved that look. Change is for what the design didn't draw and for code that drifted from it.
- **Source only.** Read the code. Don't start the app, a browser or a container. Read strings built at runtime (template
  literals, plurals, joined parts) from the code that builds them, and show the assembled text on the page. Rendered
  checks (contrast at real sizes, overflow, motion) need a running app and stay out.
- **Every finding gets one of three verdicts.** Change, with the proposed text or, for the look, the fix in one line.
  Keep, with the reason: the approved design, a ruling, a proper name, a quotation, a term of art, a string another
  program matches, or a detector hit that does something else (a quote's left border, a code block's frame). Owner, for
  a voice or taste call, with both choices and a recommendation. Proposed text keeps every fact, number and name that
  today's text has, and is no longer than today's unless today's leaves out what the reader needs.
- **Strings other code depends on.** Tests, e2e selectors, parsers and other apps may match a string. Such a string is
  still listed, and the page names what would move with it. Name the tests that assert on a string you would change.
- **The output.** A new wiki page, `corpus/wiki/ai-tells.md`, presents the result. A new todo,
  `corpus/todos/unslop-the-ui.md`, holds every Change finding for the owner's go. No brief is filed from it, and no file
  outside `corpus/` changes.

## What it searches

### The words

1. List every file that holds UI text, from the paths above.
2. Run a first pass with grep over those files:
   - punctuation: `—`, `–`, `…`, curly quotes `“ ” ‘ ’`, and `!` inside strings;
   - the AI vocabulary of patterns 7 and 31 (additionally, crucial, delve, enhance, seamless, robust, leverage, utilize,
     empower, elevate, unlock, journey, vibrant, effortless, powerful, and the rest of the skill's lists);
   - the UI phrases above:
     `Oops|Whoops|Uh oh|Successfully|Something went wrong|Please |Welcome to|Get started|Let's|Click here`;
   - emoji in strings;
   - title case: two or more capitalised words in a label that isn't a proper name.
3. Then read each file. Grep finds only the mechanical tells. Puffery, feelings in place of facts, hedging and passive
   errors need reading.
4. For each thing the interface names (an item, an action, a place), note every name it goes by. Two names for one thing
   is a finding (11).
5. Check each candidate against the approved design and the rulings before it becomes a finding.

### The look

1. Run the impeccable skill's `scripts/detect.mjs --json` (personal-skills plugin) once over the look paths. It reads
   TSX, JSX, CSS and HTML by pattern, with no browser. If it says it ran degraded, point `NODE_PATH` at a `node_modules`
   that has its parser packages, as the design-critic agent does, and run it again. Keep its JSON in the session
   scratchpad, not in the repo.
2. Read the component or stylesheet behind each hit. A rule that matched something doing another job is a false
   positive, listed as Keep with that reason.
3. Open the approved design's shots and its critiques in `design/estate-redesign/` (the critiques list the detector's
   earlier hits and how each was ruled).
4. Read the main screens' components against the product slop test, and add what the detector can't see: emoji used as
   icons, one control styled three ways, a decorative illustration that says nothing.

## What it presents

`corpus/wiki/ai-tells.md`, under the corpus's frontmatter rules and its page-size limit of about 200 body lines:

1. **Summary.** One table in two parts. The words: strings read, files read, findings by verdict and by pattern number.
   The look: files the detector read, hits by rule, judged findings, each by verdict. Then two or three sentences on how
   much slop there is and where it clusters.
2. **What was searched.** The paths, the greps, the detector's command and date, and what was left out and why.
3. **The words, before and after.** The ten to fifteen findings that show each pattern best: `file:line`, today's text,
   the proposed text and the pattern number.
4. **The look, before and after.** The five to ten findings that show each tell best: `file:line`, what is there today,
   the fix in one line, and the detector rule or slop-test point.
5. **Owner calls.** Each with its two choices and a recommendation.
6. **What the pass would do.** The files it touches, the tests and selectors that move with the strings, the deploy it
   needs (from the repo's `CLAUDE.md` and `corpus/wiki/status.md`), and its size: Sonnet or Opus, and how many commits.

`corpus/todos/unslop-the-ui.md` follows the corpus's todo frontmatter (`title`, `created: <date>`, `status: open`). One
line links the wiki page and says the todo waits for the owner's go on it. Below it go two full tables of Change
findings, one for the words and one for the look, each grouped by screen or feature. A words row has `file:line`,
today's text, the proposed text and the pattern number; a look row has `file:line`, what is there today, the fix and the
rule. The owner calls stay on the wiki page.

## Files you OWN

- `corpus/wiki/ai-tells.md` (new), `corpus/todos/unslop-the-ui.md` (new)
- `corpus/wiki/status.md` (one line), `corpus/index.md` (only where `bash corpus/lint.sh --index` regenerates it),
  `corpus/log.md`

## Files you must NOT touch

- Everything outside `corpus/`. `design/` is a copy of the approved board and stays as it is.

## Steps

1. Search the words.
2. Search the look.
3. Sort the findings, then check each against the approved design and the rulings.
4. Write the page and the todo.
5. Run the lint, make the end move, commit.

## Acceptance

- [ ] The page's summary table counts the words' strings, files and findings, by verdict and by pattern, and the look's
      files, detector hits by rule and judged findings, by verdict.
- [ ] Every Change finding in the todo has `file:line`, today's text or style, the proposed text or fix, and a pattern
      number or detector rule. Every Keep on the page names its reason.
- [ ] No proposed text drops a fact, number or name that today's text has.
- [ ] A finding in a string that the approved design shows word for word is a Keep, unless its tell is mechanical.
- [ ] The page names the detector's command, its date and the paths it read, and every hit has a verdict.
- [ ] No Change finding alters something the approved design shows; those are Owner calls.
- [ ] `git status` shows changes under `corpus/` only.
- [ ] `bash corpus/lint.sh` passes.

## Owner decisions

- Asked 2026-12-01 (owner): "unslop the ui's. Create one brief for each to research what it will search and present for
  each project what it will do." The controller made these calls: what counts as UI text, the source-only search, and a
  todo for the owner's go.
- Widened 2026-12-01 (owner, choosing "Add the look first"): the briefs cover the look too. The controller made these
  calls: impeccable's detector on the source, its product slop test as the judged half, and the rule that a change to
  the approved look is an Owner call.

## Outcome (2026-12-01)

Built as research only; nothing outside `corpus/` changed. The page is [wiki/ai-tells.md](../../wiki/ai-tells.md) and the
Change rows wait in [the todo](../../todos/unslop-the-ui.md) for the owner's go.

- **Words:** 63 findings, 41 Change, 5 Owner, 17 Keep. The dash is the one real tell (32 Change rows, 31 em-dash lines
  and one en dash); the rest are "Please" and "successfully" (4), one title case, three naming drifts and one vague
  fallback. No AI vocabulary, exclamation mark or emoji in a string.
- **Look:** the detector (2 hits on 155 files, the same with and without config) plus a hand read gave 15 findings: 8
  Change (12 todo rows), 0 Owner, 7 Keep. The Change rows are three side stripes in the undrawn LaTeX and Jukebox
  screens, characters used as icons, a dropzone tile the board drew bare, pulsing skeletons the board drew still, and the
  manifest colours still on the old beige.
- **Owner calls:** curly apostrophes (estate-wide), Remove or Delete, Discover or Browse catalogs, Warm or Sepia, and the
  developer instruction in the load-error text.
- **Deviations:** the brief says to create `corpus/todos/unslop-the-ui.md`, while `corpus/CLAUDE.md` says there is no
  `todos/`; the folder already held one file, so the brief's instruction was followed. The gray ruling is recorded in
  `wiki/design.md` and brief 15, not in `decisions.md`.

---
name: verify-notes
description: Model-checks saving a note from several tabs and devices, so that no typed text is lost, an older text never replaces a newer one unasked, and "Saved" is true. Use before and after a change to the note's autosave, the recovered copy in the browser, PATCH /notes/:id or updateNote, and when check-models.mjs says verify-notes failed.
---

# Verify saving a note

A small TLA+ model of the code, checked by TLC in every order the steps can happen, and a replay of each broken path on
the real code.

| Rule in `Notes.tla` | The harm when it breaks |
|---|---|
| `TypedTextIsKept`: what was typed is on the server or in this browser, or the editor says it isn't saved | You close the page and the text is gone |
| `NothingIsReplacedUnseen`: a save never replaces a text that whoever wrote it hadn't seen | What you wrote on the phone is gone after one letter on the laptop |
| `SavedMeansSaved`: "Saved" is only shown for the text that was saved | You believe it and leave |
| `NeverAsksAboutItsOwn`: the page doesn't ask about a text it sent itself | You have to choose between your text and your text |

## What it found

The code of 2026-12-22 broke the first three. Each path was replayed on the real code and has a brief. All of them are
fixed, and the code holds.

- **`NothingIsReplacedUnseen`, fixed.** Two devices had a note open, both saved, and the last one won
  (`last-save-wins`). The same happened in one tab: a note opened again within five minutes showed the text react-query
  kept. [Brief 78](../../../corpus/briefs/done/78-an-old-tab-does-not-replace-a-newer-note.md). Four half fixes break it
  again: naming the version the tab read last instead of the one on the screen (`from-query`), answering with a second
  `SELECT` (`reads-again`), comparing before the `UPDATE` instead of in it (`looks-first`), and one copy per note
  (`one-copy`, where "Load that text" loses yours).
- **`TypedTextIsKept`, fixed.** The browser kept one copy per note. While a recovered one was on offer, new text wasn't
  kept (`copy-held-back`), and a second tab's good save deleted the first tab's copy (`copy-cleared`).
  [Brief 77](../../../corpus/briefs/done/77-every-open-note-keeps-its-own-unsaved-copy.md).
- **`SavedMeansSaved`, fixed.** Changing the title, letting it save and typing the old title back said "Saved" while
  the server had the other title (`title-back-lost`).
  [Brief 76](../../../corpus/briefs/done/76-a-title-typed-back-is-saved.md).
- **`NeverAsksAboutItsOwn`** breaks when the page recognises none of its own saves (`asks-about-itself`), or only the
  last one that got no answer (`knows-the-last`).

`Notes.fixed.cfg` and `Notes.fixed-back.cfg` hold with all the fixes, which is the code today. Each `today` config looks
at one rule in the places where it broke.

Reading the code beside the model found one more, which the model has no step for: going back from one note straight to
another saved the second note's text over the first.
[Brief 75](../../../corpus/briefs/done/75-going-back-to-another-note-shows-that-note.md).

The replays found two more. A copy written while the page closes was thrown away with the page, because its transaction
was still open: the store commits it at once now. And a copy stayed behind when the note was saved by the retry.

## Run it

```sh
node vendor/house-style/bin/check-models.mjs run verify-notes
cd apps/api && node --import tsx --import ./test/setup.ts --test test/notes.replay.test.ts
cd apps/web && npx playwright test e2e/notes.replay.spec.ts
```

The first needs Java 11 or later and takes about a minute. The third needs the app running on a scratch database and the
variables that `apps/web/e2e/fixtures.ts` and `playwright.config.ts` read; `npm run check` doesn't run it.

A replay of a new finding, on the server: a plain test does the steps, and the rule is a test with `expectFailure`. In
the browser `test.fail()` stands right before the rule. Either one turns red once the bug is gone.

## When you change the code

1. Change the model in the same way. The comment over each action names its function. One action is the code between two
   `await`s, one SQL statement, or one request on its way.
2. Run the commands. Read a broken rule's path with `/statechart`, then find each of its steps in the code. If a step
   can't happen there, the model is wrong; if every step can, it is a bug, and a replay shows it.
3. `node vendor/house-style/bin/check-models.mjs sync verify-notes` records the files' contents, once every run gives
   its recorded result. Run it only after steps 1 and 2.

A change that touches a covered file and none of the steps needs only step 3, after you have looked.

## When a finding is fixed

1. Remove `expectFailure` or `test.fail()` from its replay.
2. Set the fixed value in every `today` config, because each of them describes the code as it is. In `model.json` the
   config of the fixed rule becomes `holds`.
3. Move "(the code today)" in the model's comment to the new value.
4. Keep one config with the old value that still breaks the rule: copy the `today` config first, under a name such as
   `Notes.last-save-wins.cfg`.
5. Move the finding's line above to the past tense, repoint its link to `done/`, and `sync`.

## What it covers, and what it doesn't

- One note in four places: two devices, two tabs of one browser, one tab that leaves the note and comes back, and a tab
  that comes back after another device wrote (`there and back`).
- The fixed model runs with three texts and one failed request. With four texts and two failures it was run to the end
  for one tab. For two devices and two tabs that size ran ten minutes each and wasn't finished; no rule broke.
- `Notes.copy-cleared.cfg` looks only at the time without a recovered copy on offer (`NoBannerIsOpen`), because the
  shorter path of `copy-held-back` hides the other one.
- With two openings of a note there is never more than one other copy to offer when it opens. Two of them, one offered
  after the other, are in `notes.replay.spec.ts` only.
- A save with nothing unsaved (Ctrl+S) is left out. When it is refused, the page takes the newer text.
- A request whose answer is lost has reached the server before the page hears of the failure, or never does. One that
  arrives after the next save is left out.
- One question about your own text remains in the fixed model, and it loses nothing: you restore a copy, and an earlier
  save with the same text turns out to have arrived.
- Another profile that takes over closes the note: the copy is written and nothing is sent. That is `Leave` with a save
  that gets lost, and has no step of its own.
- Left out: a note that is too large (it is refused and kept like any other failed save), deleting or moving a note that
  is open, a browser that refuses to keep a copy, and what is typed in the last 0.9 seconds before a crash.

# User flows

What people do most in Atrium, in the words on the screen. The charts were read from the code at `fb2d4d2` (2026-12-22)
and drawn with `/statechart`: TLC walked every order of steps in each. A red state is a mistake in the app, and the text
below the chart names the brief that fixes it. What happens when steps overlap is in the
[verify-notes](../.claude/skills/verify-notes/SKILL.md) and
[verify-conversions](../.claude/skills/verify-conversions/SKILL.md) skills.

- [Add a book and read it](#add-a-book-and-read-it)
- [Convert a book](#convert-a-book)
- [Write in a notebook](#write-in-a-notebook)
- [From LaTeX to a book in the library](#from-latex-to-a-book-in-the-library)
- [Switch the profile](#switch-the-profile)

## Add a book and read it

```mermaid
stateDiagram-v2
  s0: Your library
  s1: Unsupported file type
  s2: Uploading…
  s3: Upload failed
  s4: The book is in your library
  s5: Downloading…
  s6: Couldn't open the book
  s7: Reading
  s8: Continue shows the book
  s9: Downloaded for offline reading
  s10: You're offline, only downloaded books are shown
  [*] --> s0
  s0 --> s1: you add a file of another kind
  s0 --> s2: you add a PDF or an EPUB
  s1 --> s2: you add a PDF or an EPUB
  s2 --> s3: it is too large, or the server doesn't answer
  s2 --> s4: it is saved
  s3 --> s2: you add a PDF or an EPUB
  s4 --> s5: you open it
  s5 --> s6: the connection drops
  s5 --> s7: the file has arrived
  s6 --> s5: you press Try again
  s7 --> s8: you go back to the library
  s8 --> s9: you press Save for offline reading
  s8 --> s5: you open it, to go on where you stopped
  s9 --> s10: the network is gone
  s9 --> s7: you open it, to go on where you stopped
  s10 --> s9: the network is back
  s10 --> s7: you open it, to go on where you stopped
  s7 --> s9: you go back to the library
  s7 --> s10: you go back to the library
```

The page checks the kind of file before it sends anything. Several files go up one after the other, and the message at
the end names the ones that failed.

Your place is saved while you read, and each profile has its own. Without a network the place stays on the device and is
sent when you are back. If you read the same book somewhere else meanwhile, the place you read last stays (2026-12-23).
A downloaded book asks for it when you open it, for two seconds at most. A document that was saved from LaTeX again since
you downloaded it opens as the new version, and the download is replaced. The new version has a place of its own, so a
page you read in the old one doesn't carry over (2026-12-23).

Left out: music and videos, which you add the same way and play, a book from Discover, a file that is broken inside or
gone from the server, and deleting a book. You can also save a book for offline reading before you open it. Read from `fb2d4d2`.

## Convert a book

```mermaid
stateDiagram-v2
  s0: Convert to EPUB
  s1: Converting to EPUB…
  s2: Only one conversion runs at a time
  s3: The conversion failed
  s4: This looks scanned
  s5: Ready to read as EPUB
  s6: Reading the EPUB
  [*] --> s0
  s0 --> s1: you press Convert to EPUB
  s0 --> s2: you press Convert to EPUB while another book converts
  s1 --> s3: Calibre can't convert it, or the server restarts
  s1 --> s4: it is done, with little or no text in it
  s1 --> s5: it is done
  s1 --> s0: you press Cancel
  s2 --> s1: you press Convert to EPUB
  s3 --> s1: you press Try again
  s4 --> s6: you press Switch to EPUB
  s5 --> s6: you press Switch to EPUB
```

This is the chart for a PDF. An EPUB is converted to a PDF with the same steps. The original stays as it is, and the two
are one book in the library. Each keeps its own place, and the library opens the one you read last (2026-12-26).

A Cancel in the few milliseconds in which a conversion ends waits for that end, then takes the converted book away.

A server that stops in that moment has the whole converted book after its next start, or none of it.

Left out: closing the page, because the conversion goes on without it, and the time limit of a day. Read from `fb2d4d2`,
with briefs 79 and 80 since then.

## Write in a notebook

```mermaid
stateDiagram-v2
  s0: Notes
  s1: Saved, with the time
  s2: Not saved yet
  s3: An older text on the screen
  s4: Not saved, retrying
  s5: This note is too large to save
  s6: This note was changed somewhere else
  s7: Notes, with a copy kept in this browser
  s8: Recovered unsaved changes
  [*] --> s0
  s0 --> s1: you open the note
  s1 --> s0: you press ← Notes
  s1 --> s2: you write
  s1 --> s3: you write in it on another device
  s2 --> s1: it saves by itself, after a second
  s2 --> s4: the server doesn't answer
  s2 --> s5: it is over the limit
  s3 --> s1: you come back to the window, and the newer text comes
  s3 --> s6: you write before that
  s4 --> s1: it tries again every ten seconds
  s4 --> s7: you press ← Notes
  s5 --> s2: you remove some ink
  s5 --> s7: you press ← Notes
  s6 --> s8: you press Load that text
  s6 --> s2: you press Keep mine
  s6 --> s7: you press ← Notes
  s7 --> s8: you open the note
  s8 --> s1: you press Discard
  s8 --> s2: you press Restore them
  s8 --> s7: you write on, the server is still away, you leave
```

A note has no Save step. The button is there for when you want to be sure, and Ctrl+S does the same.

Every time you open a note it keeps a copy of its own, so there can be more than one. They are offered one after the
other, the newest first.

A save never replaces a text you haven't seen. "Load that text" shows the other one and offers yours as a recovered
copy. "Keep mine" saves yours over it.

Left out: closing the tab, which keeps a copy like "← Notes" does, two tabs in one browser, folders, export to PDF and
PNG, and a title that is typed back to what it was. Read from `fb2d4d2`, with briefs 75 to 78 since then.

## From LaTeX to a book in the library

```mermaid
stateDiagram-v2
  s0: LaTeX, the list of projects
  s1: Your text, saved but not compiled
  s2: Save to the gallery?
  s3: Compiling…
  s4: Errors and warnings
  s5: The PDF is in the preview
  s6: Saving…
  s7: Saved, version 1
  s8: This document doesn't compile
  s9: The book is open in the reader
  s10: Saved, a new version of the same book
  [*] --> s0
  s0 --> s1: you press New project and write
  s1 --> s2: you press Export, then Save to gallery
  s1 --> s3: you press Compile
  s2 --> s6: you press Save to gallery
  s3 --> s1: you press Cancel
  s3 --> s4: there is a mistake in it
  s3 --> s5: there is no mistake in it
  s4 --> s1: you click an error and fix the line
  s5 --> s1: you change the text
  s5 --> s2: you press Export, then Save to gallery
  s6 --> s7: it compiles, for the first time
  s6 --> s8: there is a mistake in it
  s7 --> s5: you press Done
  s7 --> s9: you press Open in the library
  s8 --> s1: you click an error and fix the line
  s6 --> s10: it compiles, and it was saved before
  s10 --> s5: you press Done
  s10 --> s9: you press Open in the library
```

The text saves by itself while you write. "Save to gallery" compiles again, so what lands in the library is the text you
have now, and you don't need to compile first. Saving again adds a version to the same book. A reader who was in the
middle of it keeps the version they were reading.

After a compile error the last good PDF stays in the preview.

Left out: Auto compile, uploading pictures and other files, renaming the project, a text that couldn't be saved (the
dialog says so and nothing reaches the library), a compile that already runs in another project of your account, and the
two downloads in the same Export menu. Read from `fb2d4d2`.

## Switch the profile

```mermaid
stateDiagram-v2
  s0: Who's reading?
  s1: Ana's places, notes and projects
  s2: Bogdan's places, notes and projects
  s3: Couldn't switch profiles
  s4: Switch profile, Ana is marked
  s5: Switch profile, Bogdan is marked
  s6: Switching… from Ana
  s7: Switching… from Bogdan
  s8: Couldn't switch, still Ana
  s9: Couldn't switch, still Bogdan
  [*] --> s0
  s0 --> s1: you pick Ana
  s0 --> s2: you pick Bogdan
  s0 --> s3: the server doesn't answer
  s1 --> s0: you come back after a day
  s1 --> s4: you press the profile's name
  s2 --> s0: you come back after a day
  s2 --> s5: you press the profile's name
  s3 --> s0: you pick again
  s4 --> s6: you pick Bogdan
  s5 --> s7: you pick Ana
  s6 --> s2: the server answers
  s6 --> s8: the server doesn't answer
  s7 --> s1: the server answers
  s7 --> s9: the server doesn't answer
  s8 --> s6: you pick Bogdan
  s9 --> s7: you pick Ana
```

Ana and Bogdan stand for any two profiles of one account.

| Changes with the profile | Stays the same |
|---|---|
| Your place in every book, and what "Continue" shows | The books, the music and the videos |
| Notes and their folders | The books saved for offline reading on this device |
| LaTeX projects | The Jukebox and its queue |
| The theme and the reading settings | The account you are signed in with |

A switch reaches the other tabs of the same browser (2026-12-23). An open note or LaTeX project goes back to its list
there, and what wasn't saved is offered when its owner opens it again. An open book, song or video stays, and its place
is kept for whoever opened it.

Without a network you can pick the profile that is marked in "Who's reading?", and read what is downloaded. Another one
needs the server.

Left out: Manage profiles, where you add, rename and delete them. The chart was read from `fb2d4d2`.

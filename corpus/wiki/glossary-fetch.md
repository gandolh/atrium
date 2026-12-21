---
summary: Naming authority for the music fetch and the inbox (D65), how songs arrive from the web without an upload. Defines inbox and fetch, and which words they replace.
updated: 2026-12-21
---

# Glossary: fetch and inbox

The fourth part of the project's naming authority, split from [glossary.md](glossary.md) because that page is at
the size limit. The rules are the same: one canonical term per concept, `_Avoid_` lists the synonyms it displaces,
definitions only. Settled on 2026-12-21 with [D65](decisions.md).

**Inbox**:
The storage root (`INBOX_DIR`) whose supported files Atrium imports into the library as if they were uploaded, then
deletes. A fetch writes into it; a file copied in by hand arrives the same way.
_Avoid_: watched folder, drop folder, import folder, downloads

**Fetch**:
Getting one song from the web into the inbox: by name (YouTube Music's songs search), by YouTube link, or later by
Spotify link. What the user starts; the import that follows is the inbox's job.
_Avoid_: download (reserve it for saving a library item to a device), rip, grab

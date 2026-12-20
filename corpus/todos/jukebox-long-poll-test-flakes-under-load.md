---
title: The jukebox long-poll test flakes under load
created: 2026-12-15
status: promoted
tags: [tests]
---

# The jukebox long-poll test flakes under load

Promoted 2026-12-20 to [brief 48](../briefs/todo/48-the-jukebox-long-poll-test-stops-timing-the-laptop.md): keep the wall clock, widen only the upper bound.

`apps/api/test/jukebox.test.ts`, "the long-poll answers within a second…", asks for an empty page with `wait=5` and
asserts `waited >= 4500 && waited < 7000`. On 2026-12-15 the full `npm run check` failed once on it with
`waited 7744 ms`, while two other builds shared the laptop (brief 47's gate). The file passed alone (29 of 29) and the
gate passed on the second run.

The upper bound measures the machine, not the server: the server's own timer decides when the empty page goes out.
Ways out, to choose when this is promoted: check the upper bound against the server's timer through a fake clock,
or keep the wall clock and drop or widen only the upper bound.

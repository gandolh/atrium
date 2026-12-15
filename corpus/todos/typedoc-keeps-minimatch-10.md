---
title: typedoc keeps minimatch 10
created: 2026-12-14
status: promoted
tags: [dependencies]
---

# typedoc keeps minimatch 10

Promoted 2026-12-15 to [brief 47](../briefs/done/47-the-docs-site-drops-typedoc.md): the owner chose to drop typedoc.

Brief 45 meant to lift `typedoc`'s `minimatch` to ^11.0.12 with an override, for GHSA-g3hv-75wg-m249 and
GHSA-c859-jr93-m5j4. The override broke `npm run docs` in `apps/docs`: typedoc 0.28.20, the newest, calls
`minimatch`'s `matchOne`, which minimatch 11 made private (`TypeError: mini.matchOne is not a function`). The
override is left out, typedoc keeps minimatch 10.2.6, and `npm audit` reports the two moderate findings. They are
accepted, with the reason, in [the dependency audit](../wiki/dependency-audit.md).

Close this when a typedoc release accepts minimatch 11: update typedoc in `apps/docs`, check `npm audit` reports 0,
and run the docs build. Delete the `audit-accepted` line then.

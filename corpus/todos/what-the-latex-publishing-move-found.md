---
title: What the LaTeX publishing move found
created: 2026-12-24
status: promoted
---

Promoted on 2026-12-25 to [brief
108](../briefs/done/108-the-version-routes-are-a-plugin-and-publish-takes-a-logger.md).

Left by brief 63 (saving to the gallery and deleting a version are in `features/latex/publish.service.ts`). Items 1 to
6 were about a save or a delete that fails halfway. They are closed by
[brief 91](../briefs/done/91-a-save-to-the-gallery-that-fails-leaves-nothing-half-done.md) (2026-12-25), and the rules
are on [the LaTeX page](../wiki/latex.md), "A save is whole or not there". Items 7 and 8 are
closed by brief 108 (2026-12-26).

7. **`routes.ts` has 609 lines, not the 560 brief 63 asked for.** The number was the file minus both whole blocks.
   The three version routes could become a plugin of their own.
8. **The publish service takes the Fastify request,** for the log, for the caller's ids and for `writeLibraryCover` in
   `latex/service.ts`. The layering page says a service doesn't know the request. It needs that function to take a
   logger instead.

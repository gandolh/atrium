import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { NoteToolbar } from "./NoteToolbar";
import { isRefused, LANDSCAPE_REFUSED, pickOrientation } from "./orientation-refusal";
import type { NoteKit } from "./use-note-kit";

test("picking landscape when it would not fit gives the reason and does not apply", () => {
  assert.deepEqual(pickOrientation("landscape", "portrait", false), { apply: false, reason: LANDSCAPE_REFUSED });
});

test("a pick that is allowed applies and clears the reason", () => {
  assert.deepEqual(pickOrientation("landscape", "portrait", true), { apply: true, reason: null });
  assert.deepEqual(pickOrientation("portrait", "landscape", false), { apply: true, reason: null });
  assert.equal(isRefused("landscape", "landscape", false), false);
});

test("the refused option is aria-disabled, not disabled, and a status region is in place", () => {
  const kit = {
    tool: "highlighter",
    nib: "pen",
    color: "#000",
    thicknessIndex: 0,
    page: { template: "blank", orientation: "portrait" },
    canTurnLandscape: false,
    pageIndex: 0,
    pageCount: 1,
  } as unknown as NoteKit;
  const html = renderToStaticMarkup(createElement(NoteToolbar, { kit }));
  const landscape = html.match(/<span[^>]*aria-label="Landscape page"[^>]*>/)?.[0] ?? "";
  assert.match(landscape, /aria-disabled="true"/);
  assert.doesNotMatch(landscape, /\sdata-disabled/);
  assert.match(html, /role="status"/);
});

import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import type { Extension } from "@codemirror/state";

const SELECTION = "color-mix(in srgb, var(--accent) 26%, transparent)";
const SELECTION_MATCH = "color-mix(in srgb, var(--accent) 14%, transparent)";
const ACTIVE_LINE = "color-mix(in srgb, var(--paper-container) 55%, transparent)";

function editorTheme(dark: boolean): Extension {
  return EditorView.theme(
    {
      "&": {
        color: "var(--ink)",
        backgroundColor: "var(--paper-raised)",
        fontSize: "var(--source-text-size, 13.5px)",
        height: "100%",
      },
      "&.cm-focused": { outline: "none" },
      ".cm-scroller": {
        fontFamily: "var(--font-code)",
        lineHeight: "1.65",
        overflow: "auto",
      },
      ".cm-content": {
        padding: "12px 0 40vh 0",
        caretColor: "var(--ink)",
      },
      ".cm-gutters": {
        backgroundColor: "var(--paper-raised)",
        color: "var(--ink-variant)",
        borderRight: "1px solid var(--line-soft)",
        fontVariantNumeric: "tabular-nums",
      },
      ".cm-lineNumbers .cm-gutterElement": { padding: "0 10px 0 12px" },
      ".cm-activeLineGutter": {
        backgroundColor: ACTIVE_LINE,
        color: "var(--ink)",
      },
      ".cm-activeLine": { backgroundColor: ACTIVE_LINE },
      ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--ink)" },
      "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
        backgroundColor: SELECTION,
      },
      ".cm-selectionMatch": { backgroundColor: SELECTION_MATCH },
      ".cm-matchingBracket, &.cm-focused .cm-matchingBracket": {
        backgroundColor: "var(--paper-container)",
        outline: "1px solid var(--line)",
      },
      ".cm-nonmatchingBracket, &.cm-focused .cm-nonmatchingBracket": {
        color: "var(--danger)",
      },
      ".cm-specialChar": { color: "var(--danger)" },
      ".cm-placeholder": { color: "var(--ink-variant)" },
    },
    { dark },
  );
}

const highlight = HighlightStyle.define([
  { tag: [t.tagName, t.keyword], color: "var(--code-command)", fontWeight: "500" },
  { tag: t.atom, color: "var(--code-arg)" },
  { tag: t.special(t.variableName), color: "var(--ink)", fontStyle: "italic" },
  { tag: t.number, color: "var(--ink)" },
  { tag: t.bracket, color: "var(--ink-variant)" },
  { tag: t.comment, color: "var(--ink-variant)", fontStyle: "italic" },
  { tag: t.invalid, color: "var(--danger)" },
]);

export function atriumSourceTheme(dark: boolean): Extension {
  return [editorTheme(dark), syntaxHighlighting(highlight)];
}

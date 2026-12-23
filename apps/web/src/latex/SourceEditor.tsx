import { useEffect, useEffectEvent, useRef } from "react";
import { Compartment, EditorState, StateEffect, StateField, type Extension } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
  type DecorationSet,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { StreamLanguage, bracketMatching, indentOnInput, indentUnit } from "@codemirror/language";
import { stex } from "@codemirror/legacy-modes/mode/stex";

import type { ResolvedTheme } from "../reader/chrome/use-apply-theme";
import { atriumSourceTheme } from "./source-theme";

export interface RevealTarget {
  file: string;
  line: number;
  column?: number;
  nonce: number;
}

interface SourceEditorProps {
  docKey: string;
  /** A new number for a text that didn't come from this editor. */
  opening: number;
  value: string;
  onChange: (next: string) => void;
  theme: ResolvedTheme;
  readOnly?: boolean;
  reveal?: RevealTarget | null;
  label: string;
}

const setRevealLine = StateEffect.define<number | null>();

const revealField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    let next = deco.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setRevealLine)) continue;
      next =
        effect.value === null
          ? Decoration.none
          : Decoration.set([Decoration.line({ class: "cm-atrium-reveal" }).range(effect.value)]);
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const themeCompartment = new Compartment();
const readOnlyCompartment = new Compartment();

const latexLanguage = StreamLanguage.define(stex);

function baseExtensions(theme: ResolvedTheme, readOnly: boolean, label: string): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLine(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    drawSelection(),
    rectangularSelection(),
    indentOnInput(),
    bracketMatching(),
    indentUnit.of("  "),
    latexLanguage,
    revealField,
    keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
    EditorView.lineWrapping,
    EditorState.allowMultipleSelections.of(true),
    EditorView.contentAttributes.of({ "aria-label": label, spellcheck: "false" }),
    themeCompartment.of(atriumSourceTheme(theme === "dark")),
    readOnlyCompartment.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
  ];
}

export function SourceEditor({
  docKey,
  opening,
  value,
  onChange,
  theme,
  readOnly = false,
  reveal = null,
  label,
}: SourceEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);

  const emitChange = useEffectEvent((next: string) => onChange(next));
  const createState = useEffectEvent(() =>
    EditorState.create({
      doc: value,
      extensions: [
        ...baseExtensions(theme, readOnly, label),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) emitChange(update.state.doc.toString());
        }),
      ],
    }),
  );

  useEffect(() => {
    if (!host.current) return;
    const instance = new EditorView({ parent: host.current, state: createState() });
    view.current = instance;
    return () => {
      instance.destroy();
      view.current = null;
    };
  }, []);

  // Undo starts again from a text that came from the server, or it would take that text off the page.
  const mountedDoc = useRef(docKey);
  const mountedOpening = useRef(opening);
  useEffect(() => {
    const instance = view.current;
    const isSameFile = mountedDoc.current === docKey;
    if (!instance || (isSameFile && mountedOpening.current === opening)) return;
    mountedDoc.current = docKey;
    mountedOpening.current = opening;
    const place = instance.scrollSnapshot();
    const { head } = instance.state.selection.main;
    instance.setState(createState());
    if (!isSameFile) return;
    instance.dispatch({ selection: { anchor: Math.min(head, instance.state.doc.length) }, effects: place });
  }, [docKey, opening]);

  useEffect(() => {
    const instance = view.current;
    if (!instance || mountedDoc.current !== docKey) return;
    const current = instance.state.doc.toString();
    if (current === value) return;
    instance.dispatch({ changes: { from: 0, to: current.length, insert: value } });
  }, [value, docKey]);

  useEffect(() => {
    view.current?.dispatch({
      effects: themeCompartment.reconfigure(atriumSourceTheme(theme === "dark")),
    });
  }, [theme]);

  useEffect(() => {
    view.current?.dispatch({
      effects: readOnlyCompartment.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
    });
  }, [readOnly]);

  useEffect(() => {
    const instance = view.current;
    if (!instance || !reveal) return;
    if (reveal.file !== docKey || reveal.line < 1) return;
    if (reveal.line > instance.state.doc.lines) return;

    const line = instance.state.doc.line(reveal.line);
    const column = Math.min(Math.max((reveal.column ?? 1) - 1, 0), line.length);
    const pos = line.from + column;
    instance.dispatch({
      selection: { anchor: pos },
      effects: [EditorView.scrollIntoView(pos, { y: "center" }), setRevealLine.of(line.from)],
    });
    instance.focus();
  }, [reveal, docKey]);

  return <div ref={host} className="min-h-0 w-full flex-1 overflow-hidden" />;
}

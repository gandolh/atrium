import { getRouteApi } from "@tanstack/react-router";

import { NotesList } from "../notes/NotesList";
import { NoteEditor } from "../notes/NoteEditor";

const routeApi = getRouteApi("/notes");

export function Notes() {
  const { note } = routeApi.useSearch();
  return note ? <NoteEditor key={note} id={note} /> : <NotesList />;
}

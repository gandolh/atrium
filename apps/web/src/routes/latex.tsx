import { getRouteApi } from "@tanstack/react-router";

import { LatexList } from "../latex/LatexList";
import { LatexEditor } from "../latex/LatexEditor";

const routeApi = getRouteApi("/latex");

export function LatexRoute() {
  const { project } = routeApi.useSearch();
  return project ? <LatexEditor id={project} /> : <LatexList />;
}

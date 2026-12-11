import { createRootRoute, createRoute, createRouter, lazyRouteComponent, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { fileTypeSchema, mediaKindSchema } from "@ebook-reader/shared";

import { RootLayout } from "./routes/root-layout";
import { LibraryHome } from "./library/LibraryHome";

const rootRoute = createRootRoute({
  component: RootLayout,
});

const homeSearchSchema = z.object({
  kind: mediaKindSchema.optional().catch(undefined),
  q: z.string().optional().catch(undefined),
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: homeSearchSchema,
  component: LibraryHome,
});

function areaRedirect<const Path extends string>(path: Path, kind: "book" | "audio" | "video") {
  return createRoute({
    getParentRoute: () => rootRoute,
    path,
    beforeLoad: () => {
      throw redirect({ to: "/", search: { kind } });
    },
  });
}

const booksRoute = areaRedirect("/books", "book");
const musicRoute = areaRedirect("/music", "audio");
const videosRoute = areaRedirect("/videos", "video");

const notesSearchSchema = z.object({
  note: z.string().optional(),
});

const notesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/notes",
  validateSearch: notesSearchSchema,
  component: lazyRouteComponent(() => import("./routes/notes"), "Notes"),
});

const latexSearchSchema = z.object({
  project: z.string().optional(),
});

const latexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/latex",
  validateSearch: latexSearchSchema,
  component: lazyRouteComponent(() => import("./routes/latex"), "LatexRoute"),
});

const jukeboxRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/jukebox",
  component: lazyRouteComponent(() => import("./jukebox/JukeboxPage"), "JukeboxPage"),
});

const readSearchSchema = z.object({
  format: fileTypeSchema.optional(),
  book: z.string().optional(),
  dev: z.coerce.boolean().optional(),
});

const readRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/read",
  validateSearch: readSearchSchema,
  component: lazyRouteComponent(() => import("./routes/read"), "Read"),
});

const discoverSearchSchema = z.object({
  q: z.string().optional(),
  topic: z.string().optional(),
  lang: z.string().optional(),
  page: z.coerce.number().int().positive().optional(),
});

const discoverRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/discover",
  validateSearch: discoverSearchSchema,
  component: lazyRouteComponent(() => import("./routes/discover"), "Discover"),
});

const profilesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profiles",
  component: lazyRouteComponent(() => import("./profiles/ManageProfiles"), "ManageProfiles"),
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  beforeLoad: () => {
    throw redirect({ to: "/" });
  },
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: lazyRouteComponent(() => import("./auth/AccountSettings"), "AccountSettings"),
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  booksRoute,
  musicRoute,
  videosRoute,
  notesRoute,
  latexRoute,
  jukeboxRoute,
  readRoute,
  discoverRoute,
  profilesRoute,
  loginRoute,
  settingsRoute,
]);

export const router = createRouter({
  routeTree,
  basepath: import.meta.env.BASE_URL,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

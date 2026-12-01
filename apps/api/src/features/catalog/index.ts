// The catalog feature's public surface: app.ts registers its routes from here, and server.ts starts and stops the
// refreshes of the catalog copy.
export { catalogRoutes } from "./routes.js";
export { startCatalogRefresh, stopCatalogRefresh } from "./refresh.service.js";

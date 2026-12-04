import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { defineConfig, loadEnv, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const VENDOR_CHUNKS: Record<string, readonly string[]> = {
  react: ["react", "react-dom", "scheduler"],
  "base-ui": ["@base-ui/react", "@base-ui/utils"],
  motion: ["motion", "motion-dom", "motion-utils", "framer-motion"],
  zod: ["zod"],
};

function vendorChunk(id: string): string | undefined {
  const marker = "node_modules/";
  const at = id.replaceAll("\\", "/").lastIndexOf(marker);
  if (at === -1) return undefined;
  const [scopeOrName, scoped] = id
    .replaceAll("\\", "/")
    .slice(at + marker.length)
    .split("/");
  const pkg = scopeOrName?.startsWith("@") ? `${scopeOrName}/${scoped}` : scopeOrName;
  return Object.entries(VENDOR_CHUNKS).find(([, pkgs]) => pkg !== undefined && pkgs.includes(pkg))?.[0];
}

function devProxy(env: Record<string, string>): Record<string, ProxyOptions> {
  return {
    "/atrium-api": {
      target: `http://localhost:${env.PORT}`,
      rewrite: (url) => url.replace(/^\/atrium-api/, ""),
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, REPO_ROOT, "");

  if (!env.VITE_API_URL) {
    throw new Error("Missing required env var VITE_API_URL. Copy .env.example to .env at the repo root and set it.");
  }

  const rawBase = env.BASE_PATH ?? "/";
  const base = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;

  const apiUrl = new URL(env.VITE_API_URL);
  const apiBase = (apiUrl.origin + apiUrl.pathname.replace(/\/+$/, "")).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const coverUrlPattern = new RegExp(`^${apiBase}/library/[^/]+/cover`);

  return {
    base,
    envDir: REPO_ROOT,
    server: { proxy: devProxy(env) },
    optimizeDeps: { exclude: ["onnxruntime-web"] },
    worker: { format: "es" },
    build: {
      rollupOptions: {
        output: { manualChunks: vendorChunk },
        onwarn(warning, defaultHandler) {
          if (
            warning.code === "INVALID_ANNOTATION" &&
            (warning.id ?? "").replaceAll("\\", "/").includes("/node_modules/zod/")
          )
            return;
          defaultHandler(warning);
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: "prompt",
        injectRegister: false,
        includeManifestIcons: false,
        manifest: {
          name: "Atrium",
          short_name: "Atrium",
          description: "Your personal library of books, music, and video — open and enjoy anywhere.",
          display: "standalone",
          scope: base,
          start_url: base,
          orientation: "portrait",
          theme_color: "#eceef1",
          background_color: "#eceef1",
          icons: [
            { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
            { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
            {
              src: "pwa-maskable-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },
        workbox: {
          // Precache the built shell. Extend the default globs: `mjs` catches
          // the pdf.js worker chunk (emitted as ESM) and `woff`/`woff2` the
          // self-hosted @fontsource files — otherwise both are silently left
          // out of the shell.
          // `woff` is deliberately absent: @fontsource ships a .woff fallback
          // beside every .woff2, and precaching both doubled the font payload
          // for a format no browser that can run this app (React 19, Base UI,
          // service workers) will ever request. The files are still built and
          // served — they're just not worth a precache slot.
          globPatterns: ["**/*.{js,mjs,css,html,ico,png,svg,woff2}"],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          navigateFallback: `${base}index.html`,
          runtimeCaching: [
            {
              urlPattern: coverUrlPattern,
              handler: "StaleWhileRevalidate",
              options: {
                cacheName: "cover-thumbnails",
                expiration: { maxEntries: 200 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /\/assets\/(?:latin-rec|ort-wasm-simd-threaded)-[\w-]+\.(?:onnx|wasm)$/,
              handler: "CacheFirst",
              options: {
                cacheName: "note-writing-assist",
                expiration: { maxEntries: 4 },
                cacheableResponse: { statuses: [200] },
              },
            },
          ],
        },
      }),
    ],
  };
});

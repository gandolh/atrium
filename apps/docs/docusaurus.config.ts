import type { Config } from "@docusaurus/types";
import type * as Preset from "@docusaurus/preset-classic";

const baseUrl = process.env.DOCS_BASE ?? "/atrium/docs/";

const GITHUB = "https://github.com/gandolh/atrium";

const config: Config = {
  title: "Atrium",
  tagline: "A gallery of books, records, film and notebooks.",
  url: "https://example.org",
  baseUrl,
  trailingSlash: true,
  future: { v4: true },
  onBrokenLinks: "throw",
  onBrokenAnchors: "warn",
  markdown: {
    format: "detect",
    hooks: { onBrokenMarkdownLinks: "throw" },
  },
  i18n: { defaultLocale: "en", locales: ["en"] },
  presets: [
    [
      "classic",
      {
        docs: {
          routeBasePath: "/",
          sidebarPath: "./sidebars.ts",
        },
        blog: false,
        theme: { customCss: "./src/css/custom.css" },
      } satisfies Preset.Options,
    ],
  ],
  themes: [
    [
      "@easyops-cn/docusaurus-search-local",
      { hashed: true, docsRouteBasePath: "/", indexBlog: false, indexPages: false },
    ],
  ],
  themeConfig: {
    colorMode: { defaultMode: "light", disableSwitch: false, respectPrefersColorScheme: true },
    navbar: {
      title: "Atrium",
      items: [{ href: GITHUB, label: "GitHub", position: "right" }],
    },
  } satisfies Preset.ThemeConfig,
};

export default config;

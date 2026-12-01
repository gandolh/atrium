import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  workers: 2,
  fullyParallel: false,
  reporter: "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5173/",
    ...devices["Desktop Chrome"],
    viewport: { width: 1280, height: 800 },
    serviceWorkers: "block",
    launchOptions: { executablePath: process.env.E2E_CHROMIUM || undefined },
  },
});

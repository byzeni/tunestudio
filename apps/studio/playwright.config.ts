import { defineConfig } from "@playwright/test";

/** End-to-end tests drive the built app in Electron (`pnpm build` first; the root script does that for `test:e2e`). */
export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.spec.ts",
  timeout: 60_000,
  workers: 1,
  reporter: [["list"]],
  outputDir: "test-results",
});

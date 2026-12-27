import { fileURLToPath } from "node:url";

import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

import { iconsPlugin } from "./scripts/icons-plugin.ts";
import { mouse } from "./tests/mouse-command.ts";

const alias = { "~": fileURLToPath(new URL("./src", import.meta.url)) };

/**
 * Projects are split by extension: `unit` is `src/**\/*.test.ts` (node), `ui` is
 * `src/**\/*.test.tsx` (jsdom, rendered with Solid's browser dev build), `browser` is `src/**\/*.browser.test.tsx`
 * (headless Chromium with the app's styles, for what needs real layout or a real mouse), `electron` is
 * `electron/**\/*.test.ts` (node), `scripts` is `scripts/**\/*.test.ts` (node, the build's license list). The Electron
 * e2e tests are Playwright (`test:e2e`).
 */
export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: { name: "unit", include: ["src/**/*.test.ts"], environment: "node" },
      },
      {
        resolve: { alias },
        // Solid's dev build (dev warnings, `development` condition); the plugin skips HMR wrappers under vitest.
        plugins: [solid(), iconsPlugin()],
        test: {
          name: "ui",
          include: ["src/**/*.test.tsx"],
          exclude: ["src/**/*.browser.test.tsx"],
          environment: "jsdom",
          setupFiles: ["./tests/setup.ui.ts"],
        },
      },
      {
        resolve: { alias },
        plugins: [solid(), tailwindcss(), iconsPlugin()],
        // As in vite.config.ts: a pre-bundled core would be a second copy.
        optimizeDeps: { exclude: ["@ui-sdk/core"] },
        test: {
          name: "browser",
          include: ["src/**/*.browser.test.tsx"],
          setupFiles: ["./tests/setup.browser.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
            viewport: { width: 1280, height: 720 },
            screenshotFailures: false,
            commands: { mouse },
          },
        },
      },
      {
        test: { name: "electron", include: ["electron/**/*.test.ts"], environment: "node" },
      },
      {
        test: { name: "scripts", include: ["scripts/**/*.test.ts"], environment: "node" },
      },
    ],
  },
});

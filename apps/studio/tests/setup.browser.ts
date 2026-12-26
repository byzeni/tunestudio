import "@testing-library/jest-dom/vitest";
import { cleanup } from "@solidjs/testing-library";
import { afterEach } from "vitest";
import { commands } from "vitest/browser";

import type { MouseStep } from "./mouse-command";

import "../src/styles.css";

declare module "vitest/browser" {
  interface BrowserCommands {
    mouse: (steps: Array<MouseStep>) => Promise<void>;
  }
}

afterEach(async () => {
  cleanup();
  // The next test's elements shouldn't start out under the pointer.
  await commands.mouse([{ move: [1279, 719] }]);
});

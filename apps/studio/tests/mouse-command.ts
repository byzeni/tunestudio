import type { BrowserCommand } from "vitest/node";

/** One thing the mouse does; `x` and `y` are in the test page's pixels. */
export type MouseStep = { move: [x: number, y: number] } | "down" | "up" | "doubleClick";

/** Moves and presses the browser's real mouse, so hit testing and pointer capture are the browser's own. */
export const mouse: BrowserCommand<[steps: Array<MouseStep>]> = async ({ page, iframe }, steps) => {
  // Playwright's mouse works in the outer page's pixels; the test page is a frame in it.
  const frame = await iframe.owner().boundingBox();
  if (!frame) {
    throw new Error("The test page isn't visible.");
  }
  for (const step of steps) {
    if (step === "down") {
      await page.mouse.down();
    } else if (step === "up") {
      await page.mouse.up();
    } else if (step === "doubleClick") {
      await page.mouse.down({ clickCount: 1 });
      await page.mouse.up({ clickCount: 1 });
      await page.mouse.down({ clickCount: 2 });
      await page.mouse.up({ clickCount: 2 });
    } else {
      await page.mouse.move(frame.x + step.move[0], frame.y + step.move[1]);
    }
  }
};

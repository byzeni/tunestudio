import { render, screen } from "@solidjs/testing-library";
import { expect, it, vi } from "vitest";
import { commands } from "vitest/browser";

import { GUTTER_PX } from "./piano-roll";
import { Playhead } from "./playhead";

it("scrubs while its head is dragged, also outside the ruler, saying when it is let go", async () => {
  const onScrub = vi.fn();
  const onScrubEnd = vi.fn();
  render(() => (
    <div class="relative" style={{ width: "900px", height: "300px" }} data-testid="lanes">
      <Playhead
        view={{ start: 10, pxPerSecond: 100 }}
        width={800}
        time={12}
        onScrub={onScrub}
        onScrubEnd={onScrubEnd}
      />
    </div>
  ));
  const lanes = screen.getByTestId("lanes").getBoundingClientRect();
  const at = (x: number, y: number) => ({ move: [lanes.left + GUTTER_PX + x, lanes.top + y] as [number, number] });
  await commands.mouse([at(200, 5), "down", at(350, 200)]);
  await expect.poll(() => onScrub.mock.lastCall).toEqual([expect.closeTo(13.5, 1)]);
  expect(onScrubEnd).not.toHaveBeenCalled();
  await commands.mouse(["up"]);
  await expect.poll(() => onScrubEnd.mock.calls.length).toBe(1);
});

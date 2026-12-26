import { render, screen } from "@solidjs/testing-library";
import { describe, expect, it } from "vitest";

import { GUTTER_PX } from "./piano-roll";
import { Playhead } from "./playhead";

const view = { start: 10, pxPerSecond: 100 };

describe("Playhead", () => {
  it("draws the line and head at the time, past the pitch labels", () => {
    render(() => <Playhead view={view} width={800} time={12} onScrub={() => {}} />);
    const line = screen.getByTestId("playhead");
    expect(line.style.left).toBe(`${GUTTER_PX}px`);
    expect(line.style.transform).toBe("translateX(200px)");
    expect(screen.getByTestId("playhead-head")).toHaveAttribute("title", "0:12.0");
  });

  it("isn't drawn when its time is off screen", () => {
    render(() => <Playhead view={view} width={800} time={2} onScrub={() => {}} />);
    expect(screen.queryByTestId("playhead")).not.toBeInTheDocument();
  });
});

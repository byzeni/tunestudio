import { render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { commands, userEvent } from "vitest/browser";

import type { DrawnNote } from "~/lib/editor/chart";
import type { Tool } from "~/lib/editor/tools";

import { GUTTER_PX, PianoRoll } from "./piano-roll";

const view = { start: 10, pxPerSecond: 100 };
/** 18 rows (G3 to C5) in 180 px: 10 px each, from 72 down. */
const range = { low: 55, high: 72 };

const som: DrawnNote = {
  id: 1,
  start: 11,
  duration: 0.5,
  pitch: 64,
  lyric: "Som",
  type: "normal",
  edited: false,
  singer: 1,
  lineId: 1,
};

/** A roll with the real mouse on it: `at` turns pixels in its drawing area into the page's. */
function roll(options: { notes?: Array<DrawnNote>; playhead?: number } = {}) {
  const [tool, setTool] = createSignal<Tool>("select");
  const props = {
    onNoteDown: vi.fn(),
    onEmptyClick: vi.fn(),
    onBox: vi.fn(),
    onDrawDown: vi.fn(),
    onEmptyDoubleClick: vi.fn(),
    onHover: vi.fn(),
    onSplit: vi.fn(),
    onNoteDoubleClick: vi.fn(),
    onLyricDone: vi.fn(),
    onPlayheadDrag: vi.fn(),
    onPlayheadDragEnd: vi.fn(),
  };
  render(() => (
    <div class="flex flex-col" style={{ width: `${GUTTER_PX + 800}px`, height: "180px" }}>
      <PianoRoll
        notes={options.notes ?? []}
        breaks={[]}
        range={range}
        view={view}
        width={800}
        height={180}
        selected={new Set()}
        overlapping={new Set()}
        {...props}
        tool={tool()}
        playhead={options.playhead}
      />
    </div>
  ));
  const area = screen.getByTestId("roll-area").getBoundingClientRect();
  return {
    props,
    setTool,
    at: (x: number, y: number) => ({ move: [area.left + x, area.top + y] as [number, number] }),
  };
}

describe("PianoRoll with a mouse", () => {
  it("reports a click on empty space with its time", async () => {
    const { props, at } = roll();
    await commands.mouse([at(250, 50), "down", at(251, 50), "up"]);
    await expect.poll(() => props.onEmptyClick.mock.calls).toEqual([[expect.closeTo(12.5, 1)]]);
    expect(props.onBox).not.toHaveBeenCalled();
  });

  it("draws a selection box on a drag and reports the times and pitches it covers", async () => {
    const { props, at } = roll();
    await commands.mouse([at(100, 15), "down", at(300, 85)]);
    const box = await screen.findByTestId("selection-box");
    expect(box.getBoundingClientRect().width).toBeCloseTo(200, 0);
    await commands.mouse(["up"]);
    // 15 px is in row 1 (71), 85 px in row 8 (64).
    await expect
      .poll(() => props.onBox.mock.calls)
      .toEqual([[{ from: expect.closeTo(11, 1), to: expect.closeTo(13, 1), low: 64, high: 71 }, false]]);
    expect(props.onEmptyClick).not.toHaveBeenCalled();
    expect(screen.queryByTestId("selection-box")).toBeNull();
  });

  it("keeps the box going when the pointer leaves the roll", async () => {
    const { props, at } = roll();
    await commands.mouse([at(100, 15), "down", at(300, 85), at(300, 400), "up"]);
    await expect.poll(() => props.onBox.mock.calls.length).toBe(1);
    const [box] = props.onBox.mock.lastCall!;
    expect(box.high).toBe(71);
    expect(box.low).toBeLessThanOrEqual(range.low);
  });

  it("drops the selection box on Esc, before anything else hears it", async () => {
    const { props, at } = roll();
    const later = vi.fn();
    window.addEventListener("keydown", later);
    await commands.mouse([at(100, 15), "down", at(300, 85)]);
    await screen.findByTestId("selection-box");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => screen.queryByTestId("selection-box")).toBeNull();
    expect(later).not.toHaveBeenCalled();
    await commands.mouse(["up"]);
    expect(props.onBox).not.toHaveBeenCalled();
    expect(props.onEmptyClick).not.toHaveBeenCalled();
    window.removeEventListener("keydown", later);
  });

  it("grabs a note by its body in the middle and by its edges at the ends", async () => {
    const { props } = roll({ notes: [som] });
    const box = screen.getByTestId("roll-note").getBoundingClientRect();
    const middle = box.top + box.height / 2;
    await commands.mouse([
      { move: [box.left + box.width / 2, middle] },
      "down",
      "up",
      { move: [box.right - 3, middle] },
      "down",
      "up",
      { move: [box.left + 3, middle] },
      "down",
      "up",
    ]);
    await expect.poll(() => props.onNoteDown.mock.calls.map((call) => call[2])).toEqual(["body", "end", "start"]);
    expect(props.onEmptyClick).not.toHaveBeenCalled();
  });

  it("lets the playhead's line be dragged with Select, a click on it being one on empty space", async () => {
    const { props, setTool, at } = roll({ playhead: 12 });
    await commands.mouse([at(200, 50), "down", at(350, 50), "up"]);
    await expect.poll(() => props.onPlayheadDragEnd.mock.calls.length).toBe(1);
    expect(props.onPlayheadDrag).toHaveBeenLastCalledWith(expect.closeTo(13.5, 1));
    // Not a selection box, nor a click.
    expect(props.onBox).not.toHaveBeenCalled();
    expect(props.onEmptyClick).not.toHaveBeenCalled();
    await commands.mouse([at(200, 15), "doubleClick"]);
    await expect
      .poll(() => props.onEmptyDoubleClick.mock.calls)
      .toEqual([[{ time: expect.closeTo(12, 1), pitch: 71 }]]);
    expect(props.onEmptyClick).toHaveBeenCalledWith(expect.closeTo(12, 1));
    // Other tools draw or cut there.
    setTool("draw");
    await expect.poll(() => screen.queryByTestId("playhead-grip")).toBeNull();
    await commands.mouse([at(200, 50), "down", "up"]);
    await expect.poll(() => props.onDrawDown.mock.calls.length).toBe(1);
  });
});

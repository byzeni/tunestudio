import { render, screen } from "@solidjs/testing-library";
import { For } from "solid-js";
import { expect, it } from "vitest";

import { ToggleGroup, ToggleGroupItem } from "./toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

it("rounds the outer corners of joined toggles that have tooltips", () => {
  render(() => (
    <ToggleGroup spacing={0} variant="outline" aria-label="Layout" value={["grid"]}>
      <For each={["Grid", "Lines", "List"]}>
        {(name) => (
          <Tooltip>
            <TooltipTrigger
              render={(triggerProps) => (
                <ToggleGroupItem value={name} aria-label={name} {...triggerProps}>
                  {name}
                </ToggleGroupItem>
              )}
            />
            <TooltipContent>{name}</TooltipContent>
          </Tooltip>
        )}
      </For>
    </ToggleGroup>
  ));
  const rounded = (name: string) => {
    const style = getComputedStyle(screen.getByRole("button", { name }));
    return [style.borderTopLeftRadius, style.borderTopRightRadius].map((radius) => radius !== "0px");
  };
  expect(rounded("Grid")).toEqual([true, false]);
  expect(rounded("Lines")).toEqual([false, false]);
  expect(rounded("List")).toEqual([false, true]);
});

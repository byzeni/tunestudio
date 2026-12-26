import { render, screen } from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { agent } from "~/lib/agent";
import { DEFAULT_SETTINGS } from "~/lib/settings";

import SettingsScreen from "./settings";

// The main process isn't there in jsdom. What the other sections ask it stays unanswered.
const native = vi.hoisted(() => {
  const waiting = () => new Promise<never>(() => {});
  return {
    settings: { set: vi.fn(), get: vi.fn() },
    games: { status: waiting },
    tools: { status: waiting },
    models: { status: waiting },
  };
});
vi.mock("~/lib/native/client", () => ({ native }));
vi.mock("@tanstack/solid-router", () => ({
  getRouteApi: () => ({ useLoaderData: () => () => ({ settings: DEFAULT_SETTINGS, tools: [], models: [] }) }),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ state: { location: { hash: "" } } }),
}));

const withCreator = (creator: string) => ({
  ...DEFAULT_SETTINGS,
  chart: { ...DEFAULT_SETTINGS.chart, creator },
});

beforeEach(() => {
  native.settings.set.mockReset().mockResolvedValue(undefined);
});

describe("the creator of new charts", () => {
  it("is saved, trimmed, when the field is left", async () => {
    render(() => <SettingsScreen />);
    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox", { name: "Creator" }), " Ada ");
    expect(native.settings.set).not.toHaveBeenCalled();
    await user.tab();
    expect(native.settings.set).toHaveBeenCalledExactlyOnceWith(withCreator("Ada"));
    expect(screen.getByRole("textbox", { name: "Creator" })).toHaveValue("Ada");
  });

  it("is saved when an agent sets it", async () => {
    render(() => <SettingsScreen />);
    const result = await agent.act({ steps: [{ ref: "Creator", action: "setValue", args: ["Ada"] }] });
    expect(result.ok, result.error?.message).toBe(true);
    await vi.waitFor(() => expect(native.settings.set).toHaveBeenCalledExactlyOnceWith(withCreator("Ada")));
  });
});

import {
  render,
  screen,
  fireEvent,
  cleanup,
  within,
} from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import PlayerRecordDetails from "../../../src/features/worlds/PlayerRecordDetails";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it("shows only recorded slots, dimensions, rounded health and copyable coordinates", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  try {
    render(
      <PlayerRecordDetails
        record={{
          supported: true,
          level: 5,
          progress: 0.5,
          health: 7.304,
          dimension: 1,
          position: [12.34, 64, -1.25],
          inventory: [
            { name: "minecraft:apple", count: 2, slot: 24 },
            { name: "minecraft:stone", count: 1, slot: 0 },
            { name: "minecraft:torch", count: 3 },
          ],
        }}
      />,
    );
    expect(screen.getByText("Nether (1)")).toBeVisible();
    expect(screen.getByText("7.3")).toBeVisible();
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Slot 0 · Hotbar");
    expect(items[1]).toHaveTextContent("Slot 24");
    expect(items[2]).toHaveTextContent("Slot unknown");
    fireEvent.click(screen.getByRole("button", { name: "Copy coordinates" }));
    await screen.findByText("Coordinates copied.");
    expect(writeText).toHaveBeenCalledWith("12.3, 64.0, -1.3");
  } finally {
    vi.unstubAllGlobals();
  }
});
it("does not show unsupported data or suggest a missing coordinate", () => {
  render(
    <PlayerRecordDetails
      record={{ supported: false, inventory: [{ name: "hidden", count: 1 }] }}
      recovery
    />,
  );
  expect(screen.getByText(/recovery unavailable/)).toBeVisible();
  expect(screen.queryByText("hidden")).not.toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

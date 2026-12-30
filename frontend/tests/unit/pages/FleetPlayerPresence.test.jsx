import {
  render,
  screen,
  fireEvent,
  within,
  cleanup,
} from "@testing-library/react";
import { beforeEach, afterEach, it, expect, vi } from "vitest";
import FleetPlayerPresence from "../../../src/features/players/FleetPlayerPresence";

const mocks = vi.hoisted(() => ({ fleet: {}, online: true }));
vi.mock("../../../src/contexts/ServerContext", () => ({
  useServer: () => mocks.fleet,
}));
vi.mock("../../../src/app/useOnline", () => ({
  useOnline: () => mocks.online,
}));
beforeEach(() => {
  mocks.online = true;
  mocks.fleet = {
    refreshServers: vi.fn().mockResolvedValue(true),
    servers: [
      {
        name: "One",
        display_name: "Survival",
        status: "RUNNING",
        players_available: true,
        players: [{ name: "Test Player", xuid: "123" }],
      },
      {
        name: "Two",
        status: "RUNNING",
        players_available: false,
        players: [{ name: "Stale Player" }],
      },
      {
        name: "Three",
        status: "STOPPED",
        players_available: true,
        players: [{ name: "Old Player" }],
      },
      { name: "Four", status: "RUNNING", players_available: true, players: [] },
    ],
  };
});
afterEach(cleanup);

it("distinguishes empty, unavailable and stopped presence and filters by evidence", () => {
  render(<FleetPlayerPresence />);
  expect(screen.getByText("Test Player")).toBeVisible();
  expect(screen.getByText("Presence unavailable")).toBeVisible();
  expect(screen.getByText("Not running")).toBeVisible();
  expect(screen.getByText("0 observed online")).toBeVisible();
  expect(screen.queryByText("Stale Player")).not.toBeInTheDocument();
  expect(screen.queryByText("Old Player")).not.toBeInTheDocument();
  const input = screen.getByLabelText("Filter online players or servers");
  fireEvent.change(input, { target: { value: "123" } });
  expect(
    within(screen.getByRole("table")).getByText("Test Player"),
  ).toBeVisible();
  expect(screen.queryByText("Three")).not.toBeInTheDocument();
  fireEvent.change(input, { target: { value: "no match" } });
  expect(screen.getByText(/No matching observed players/)).toBeVisible();
});
it("never shows cached player identities as current presence", () => {
  mocks.fleet.offlineSnapshot = { savedAt: 1 };
  render(<FleetPlayerPresence />);
  expect(
    screen.getByText(/Current player presence is unavailable/),
  ).toBeVisible();
  expect(screen.queryByText("Test Player")).not.toBeInTheDocument();
});
it("reports failed refresh rather than presenting stale presence", async () => {
  mocks.fleet.refreshServers.mockResolvedValue(false);
  render(<FleetPlayerPresence />);
  fireEvent.click(screen.getByRole("button", { name: "Refresh presence" }));
  await screen.findByText(/Current player presence is unavailable/);
  expect(screen.queryByText("Test Player")).not.toBeInTheDocument();
});

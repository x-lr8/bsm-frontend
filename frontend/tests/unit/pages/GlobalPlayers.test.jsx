import { render, screen, waitFor, fireEvent } from "../../support/utils";
import GlobalPlayers from "../../../src/pages/GlobalPlayers";
import { vi, describe, it, expect, beforeEach } from "vitest";
import * as api from "../../support/httpFixtures";

vi.mock("../../../src/api/transport", async (importOriginal) => {
  const { createHttpTransport } = await import("../../support/httpFixtures");
  return createHttpTransport(await importOriginal());
});

describe("GlobalPlayers", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    api.get.mockImplementation((url) => {
      if (url === "/api/players/get") {
        return Promise.resolve({
          status: "success",
          players: [
            { xuid: "111", name: "GlobalPlayer1", last_seen: "2023-01-01" },
          ],
        });
      }
      // Return success for auth/other checks
      if (url === "/api/account") return Promise.resolve({ role: "admin" });

      return Promise.resolve({});
    });
  });

  it("adds friends by gamertag without asking for XUID", async () => {
    api.post.mockResolvedValue({
      status: "success",
      completed_servers: [],
      failed_servers: [],
    });
    render(<GlobalPlayers />);
    await screen.findByText("GlobalPlayer1");
    fireEvent.change(screen.getByLabelText("Xbox gamertag"), {
      target: { value: "New Friend" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add Friend" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/api/players/friends/add", {
        name: "New Friend",
        server_names: [],
      }),
    );
  });

  it("requires confirmation to delete and passes the selected identity", async () => {
    render(<GlobalPlayers />);
    await screen.findByText("GlobalPlayer1");
    fireEvent.click(
      screen.getByRole("button", { name: "Delete GlobalPlayer1" }),
    );
    await screen.findByText(
      /Delete GlobalPlayer1 from the global player directory/,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      api.del.mock.calls.some(([url]) => url === "/api/players/friends/delete"),
    ).toBe(false);
    fireEvent.click(
      screen.getByRole("button", { name: "Delete GlobalPlayer1" }),
    );
    await screen.findByText(
      /Delete GlobalPlayer1 from the global player directory/,
    );
    api.del.mockResolvedValue({
      status: "success",
      completed_servers: [],
      failed_servers: [],
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() =>
      expect(api.del).toHaveBeenCalledWith(
        "/api/players/friends/delete",
        expect.objectContaining({
          body: { name: "GlobalPlayer1", xuid: "111", remove_access: true },
        }),
      ),
    );
  });

  it("filters the directory without changing player data", async () => {
    render(<GlobalPlayers />);
    await screen.findByText("GlobalPlayer1");
    const search = screen.getByLabelText("Search player directory");
    fireEvent.change(search, { target: { value: "missing" } });
    expect(screen.queryByText("GlobalPlayer1")).not.toBeInTheDocument();
    expect(screen.getByText("No matching players.")).toBeVisible();
    fireEvent.change(search, { target: { value: "111" } });
    expect(screen.getByText("GlobalPlayer1")).toBeVisible();
    expect(api.post).not.toHaveBeenCalled();
    expect(api.del).not.toHaveBeenCalled();
  });

  it("renders player list", async () => {
    render(<GlobalPlayers />);

    await waitFor(() => {
      expect(screen.getByText("Global Player Database")).toBeInTheDocument();
    });

    await waitFor(() =>
      expect(screen.getByText("GlobalPlayer1")).toBeInTheDocument(),
    );
  });
});

it("shows partial scan results and per-server failures", async () => {
  api.get.mockResolvedValue({ status: "success", players: [] });
  api.put.mockResolvedValue({
    status: "partial",
    message: "One server could not be scanned.",
    details: {
      scan_errors: [
        {
          server: "Survival",
          error: { code: "file_error", message: "Log unavailable" },
        },
      ],
    },
  });
  render(<GlobalPlayers />);
  await waitFor(() =>
    expect(api.get.mock.calls.some(([url]) => url === "/api/players/get")).toBe(
      true,
    ),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Scan server logs for players" }),
  );
  await waitFor(() =>
    expect(
      screen.getByText(/Operation partially completed/),
    ).toBeInTheDocument(),
  );
  expect(screen.getByText("Log unavailable")).toBeInTheDocument();
  expect(screen.getByText("Survival")).toBeInTheDocument();
});

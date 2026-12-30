import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { vi, it, expect, afterEach } from "vitest";
import WorldHealth from "../../../src/features/worlds/WorldHealth";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../src/api/operations", () => ({
  callOperation: mocks.request,
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const data = {
  active: "Original",
  running: false,
  worlds: [{ name: "Original" }, { name: "Imported world" }],
};
it("does not inspect running servers", () => {
  render(<WorldHealth server="Synthetic" data={{ ...data, running: true }} />);
  expect(
    screen.getByRole("button", { name: "Run read-only diagnostics" }),
  ).toBeDisabled();
  expect(mocks.request).not.toHaveBeenCalled();
});
it("previews an inactive world without a write and clears old reports on selection", async () => {
  mocks.request.mockResolvedValue({
    world: "Imported world",
    metadata: "readable",
    database: "player_records_readable",
    pack_references: 1,
    findings: [{ severity: "warning", message: "Missing manifest" }],
    omitted_findings: 0,
    records: [
      {
        key: "player_server_synthetic",
        kind: "server",
        accounts: [],
        supported: true,
        level: 4,
        inventory: [{ name: "minecraft:apple", count: 2 }],
      },
    ],
  });
  render(<WorldHealth server="Synthetic" data={data} />);
  fireEvent.change(screen.getByLabelText("Diagnostic world"), {
    target: { value: "Imported world" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Run read-only diagnostics" }),
  );
  await screen.findByText("Diagnostic report: Imported world");
  expect(screen.getByText(/Missing manifest/)).toBeVisible();
  expect(screen.getByText(/XP level: 4/)).toBeInTheDocument();
  expect(mocks.request).toHaveBeenCalledWith("inspect_world_health", {
    path: { server_name: "Synthetic" },
    query: { world: "Imported world" },
    timeout: 0,
  });
  fireEvent.change(screen.getByLabelText("Diagnostic world"), {
    target: { value: "Original" },
  });
  expect(
    screen.queryByText("Diagnostic report: Imported world"),
  ).not.toBeInTheDocument();
});

it("shows a visible error when the server returns an unexpected report", async () => {
  mocks.request.mockResolvedValue({
    world: "Other",
    records: [],
    findings: [],
  });
  render(<WorldHealth server="Synthetic" data={data} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Run read-only diagnostics" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "invalid diagnostic report",
  );
  expect(
    screen.getByRole("button", { name: "Run read-only diagnostics" }),
  ).toBeEnabled();
});

it("shows progress during a scan and a visible request error on failure", async () => {
  let reject;
  mocks.request.mockReturnValue(
    new Promise((_, fail) => {
      reject = fail;
    }),
  );
  render(<WorldHealth server="Synthetic" data={data} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Run read-only diagnostics" }),
  );
  expect(
    screen.getByRole("button", { name: "Inspecting world…" }),
  ).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent(
    "Preparing and inspecting",
  );
  reject(new Error("Stop the Minecraft server before diagnostics."));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Stop the Minecraft server",
  );
  expect(
    screen.getByRole("button", { name: "Run read-only diagnostics" }),
  ).toBeEnabled();
});

import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { vi, it, expect, afterEach } from "vitest";
import WorldHealth from "../../../src/features/worlds/WorldHealth";

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  confirm: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("../../../src/contexts/DialogContext", () => ({
  useDialog: () => ({ confirmAction: mocks.confirm }),
}));
vi.mock("../../../src/contexts/ToastContext", () => ({
  useToast: () => ({ addToast: mocks.toast }),
}));
vi.mock("../../../src/app/resourceQueries", () => ({
  useResourceMutation: (fn) => ({ mutateAsync: (body) => fn(body, {}) }),
}));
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
  fireEvent.click(screen.getByText("World health & player diagnostics"));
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
  fireEvent.click(screen.getByText("World health & player diagnostics"));
  fireEvent.change(screen.getByLabelText("Diagnostic world"), {
    target: { value: "Imported world" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Run read-only diagnostics" }),
  );
  await screen.findByText("Diagnostic report: Imported world");
  expect(screen.getByText(/Missing manifest/)).toBeVisible();
  expect(screen.getByText("4")).toBeInTheDocument();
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
  fireEvent.click(screen.getByText("World health & player diagnostics"));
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
  fireEvent.click(screen.getByText("World health & player diagnostics"));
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

it("creates only a confirmed inactive cleanup copy of the active world", async () => {
  const pack = {
    kind: "behavior",
    pack_id: "00000000-0000-4000-8000-000000000001",
    version: [1, 0, 0],
  };
  const report = {
    world: "Original",
    revision: "a".repeat(64),
    metadata: "readable",
    database: "player_records_readable",
    pack_references: 1,
    missing_packs: [pack],
    records: [],
    findings: [],
    omitted_findings: 0,
  };
  mocks.request
    .mockResolvedValueOnce(report)
    .mockResolvedValueOnce({ status: "success", message: "Copied" });
  mocks.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const copied = vi.fn();
  render(<WorldHealth server="Synthetic" data={data} onCopied={copied} />);
  fireEvent.click(screen.getByText("World health & player diagnostics"));
  fireEvent.click(
    screen.getByRole("button", { name: "Run read-only diagnostics" }),
  );
  await screen.findByText("Missing pack cleanup");
  const button = screen.getByRole("button", {
    name: "Create inactive copy without missing packs",
  });
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Pack cleanup world folder"), {
    target: { value: "Original" },
  });
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Pack cleanup world folder"), {
    target: { value: "Clean copy" },
  });
  fireEvent.click(button);
  await waitFor(() => expect(button).toBeEnabled());
  expect(mocks.request).toHaveBeenCalledTimes(1);
  fireEvent.click(button);
  await waitFor(() => expect(copied).toHaveBeenCalledOnce());
  expect(mocks.request).toHaveBeenCalledWith(
    "copy_without_missing_world_packs",
    expect.objectContaining({
      timeout: 0,
      body: {
        active: "Original",
        destination: "Clean copy",
        revision: report.revision,
        missing_packs: [pack],
        confirmed: true,
      },
    }),
  );
});

import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { vi, it, expect, beforeEach, afterEach } from "vitest";
import WorldSettings from "../../../src/features/worlds/WorldSettings";
const mocks = vi.hoisted(() => ({
  operation: vi.fn(),
  request: vi.fn(),
  trash: [],
  confirm: vi.fn(),
  toast: vi.fn(),
  running: false,
  role: "admin",
}));
vi.mock("../../../src/api/transport", async (importOriginal) => ({
  ...(await importOriginal()),
  request: mocks.request,
}));
vi.mock("../../../src/api/operations", () => ({
  callOperation: mocks.operation,
}));
vi.mock("../../../src/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { username: "admin", role: mocks.role, server_access: "all" },
    sessionGeneration: 1,
  }),
}));
vi.mock("../../../src/app/useAccess", () => ({
  useAccess: () => ({ can: () => true }),
}));
vi.mock("../../../src/contexts/DialogContext", () => ({
  useDialog: () => ({ confirmAction: mocks.confirm }),
}));
vi.mock("../../../src/contexts/ToastContext", () => ({
  useToast: () => ({ addToast: mocks.toast }),
}));
const renderPage = (blocked = false, expand = true) => {
  const result = render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <WorldSettings server="Synthetic" blocked={blocked} />
    </QueryClientProvider>,
  );
  if (expand) fireEvent.click(screen.getByText("World settings"));
  return result;
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.running = false;
  mocks.trash = [];
  mocks.request.mockResolvedValue({ status: "success", message: "Saved" });
  mocks.role = "admin";
  mocks.confirm.mockResolvedValue(true);
  mocks.operation.mockImplementation(async (id, options) =>
    ["change_world_trash", "purge_world_trash"].includes(id)
      ? mocks.request(id, options)
      : id === "get_world_settings"
        ? {
            active: "Original",
            running: mocks.running,
            trash: mocks.trash,
            worlds: [
              { name: "Original", size: 1024 },
              { name: "Second", size: 512 },
            ],
            experiments: {
              revision: "a".repeat(64),
              flags: { unknown: true },
              supported: { gametest: "Beta APIs" },
            },
          }
        : { status: "success", message: "Saved", backup: "synthetic" },
  );
});
afterEach(cleanup);
it("shows existing worlds and submits a confirmed switch", async () => {
  renderPage();
  const select = await screen.findByLabelText("Choose existing world");
  fireEvent.change(select, { target: { value: "Second" } });
  fireEvent.click(
    screen.getByRole("button", { name: "Select existing world" }),
  );
  await waitFor(() =>
    expect(mocks.operation).toHaveBeenCalledWith(
      "change_world_settings",
      expect.objectContaining({
        path: { server_name: "Synthetic" },
        body: {
          action: "select",
          active: "Original",
          world_name: "Second",
          confirmed: true,
        },
      }),
    ),
  );
});
it("requires confirmation for new worlds and rejects duplicate names", async () => {
  renderPage();
  const input = await screen.findByLabelText("New world folder name");
  fireEvent.change(input, { target: { value: "second" } });
  expect(
    screen.getByRole("button", { name: "Create new world" }),
  ).toBeDisabled();
  fireEvent.change(input, { target: { value: "New" } });
  mocks.confirm.mockResolvedValueOnce(false);
  fireEvent.click(screen.getByRole("button", { name: "Create new world" }));
  await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
  expect(
    mocks.operation.mock.calls.some(([id]) => id === "change_world_settings"),
  ).toBe(false);
});
it("writes only changed supported experiment flags and includes metadata revision", async () => {
  renderPage();
  fireEvent.click(await screen.findByText("World experiments"));
  const flag = await screen.findByRole("checkbox", { name: "Beta APIs" });
  expect(flag).not.toBeChecked();
  expect(screen.getByText("unknown: Enabled (read-only)")).toBeVisible();
  fireEvent.click(flag);
  fireEvent.click(screen.getByRole("button", { name: "Save experiments" }));
  await waitFor(() =>
    expect(mocks.operation).toHaveBeenCalledWith(
      "change_world_settings",
      expect.objectContaining({
        path: { server_name: "Synthetic" },
        body: {
          action: "experiments",
          active: "Original",
          world_name: "Original",
          confirmed: true,
          revision: "a".repeat(64),
          flags: { gametest: true },
        },
      }),
    ),
  );
});
it("disables changes while running or while another properties draft is dirty", async () => {
  mocks.running = true;
  renderPage();
  expect(await screen.findByLabelText("Choose existing world")).toBeDisabled();
  fireEvent.click(screen.getByText("World experiments"));
  expect(screen.getByRole("checkbox", { name: "Beta APIs" })).toBeDisabled();
  cleanup();
  mocks.running = false;
  renderPage(true);
  expect(await screen.findByLabelText("New world folder name")).toBeDisabled();
});

it("protects the active world and confirms moving an inactive world to trash", async () => {
  renderPage();
  expect(
    await screen.findByRole("button", { name: "Move Original to World Trash" }),
  ).toBeDisabled();
  const trash = screen.getByRole("button", {
    name: "Move Second to World Trash",
  });
  mocks.confirm.mockResolvedValueOnce(false);
  fireEvent.click(trash);
  await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
  expect(mocks.request).not.toHaveBeenCalled();
  await waitFor(() => expect(trash).toBeEnabled());
  fireEvent.click(trash);
  await waitFor(() =>
    expect(mocks.request).toHaveBeenCalledWith(
      "change_world_trash",
      expect.objectContaining({
        path: { server_name: "Synthetic" },
        body: {
          action: "archive",
          active: "Original",
          world_name: "Second",
          confirmed: true,
        },
      }),
    ),
  );
});
it("restores from World Trash without replacing worlds and blocks running servers", async () => {
  mocks.trash = [
    { archive_id: "a".repeat(32), name: "Archived" },
    { archive_id: "b".repeat(32), name: "SECOND" },
  ];
  renderPage();
  fireEvent.click(await screen.findByText("World Trash (2)"));
  expect(screen.getByRole("button", { name: "Restore SECOND" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Restore Archived" }));
  await waitFor(() =>
    expect(mocks.request).toHaveBeenCalledWith(
      "change_world_trash",
      expect.objectContaining({
        path: { server_name: "Synthetic" },
        body: {
          action: "restore",
          active: "Original",
          world_name: "Archived",
          archive_id: "a".repeat(32),
          confirmed: true,
        },
      }),
    ),
  );
  cleanup();
  mocks.running = true;
  renderPage();
  expect(
    await screen.findByRole("button", { name: "Move Second to World Trash" }),
  ).toBeDisabled();
});
it("confirms permanent deletion and sends only the chosen trash ID", async () => {
  mocks.trash = [
    {
      archive_id: "a".repeat(32),
      name: "Archived",
      size: 1048576,
      purgeable: true,
    },
    { archive_id: "b".repeat(32), name: "Original", size: 32, purgeable: true },
  ];
  renderPage();
  fireEvent.click(await screen.findByText("World Trash (2)"));
  expect(
    screen.getByRole("button", { name: "Permanently delete Original" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Empty World Trash" }),
  ).toBeDisabled();
  const button = screen.getByRole("button", {
    name: "Permanently delete Archived",
  });
  mocks.confirm.mockResolvedValueOnce(false);
  fireEvent.click(button);
  await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
  expect(mocks.request).not.toHaveBeenCalled();
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  await waitFor(() =>
    expect(mocks.request).toHaveBeenCalledWith(
      "purge_world_trash",
      expect.objectContaining({
        path: { server_name: "Synthetic" },
        body: {
          action: "delete",
          active: "Original",
          entries: [{ archive_id: "a".repeat(32), name: "Archived" }],
          confirmed: true,
        },
      }),
    ),
  );
});
it("sends the exact reviewed trash contents when emptying", async () => {
  mocks.trash = [
    {
      archive_id: "a".repeat(32),
      name: "Archived",
      size: 100,
      purgeable: true,
    },
    {
      archive_id: "b".repeat(32),
      name: "Other",
      size: 200,
      purgeable: true,
      restorable: false,
    },
  ];
  renderPage();
  fireEvent.click(await screen.findByText("World Trash (2)"));
  expect(screen.getByRole("button", { name: "Restore Other" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Empty World Trash" }));
  await waitFor(() =>
    expect(mocks.request).toHaveBeenCalledWith(
      "purge_world_trash",
      expect.objectContaining({
        path: { server_name: "Synthetic" },
        body: {
          action: "empty",
          active: "Original",
          entries: mocks.trash.map(({ archive_id, name }) => ({
            archive_id,
            name,
          })),
          confirmed: true,
        },
      }),
    ),
  );
});

it("keeps one diagnostics panel and one recovery panel through parent updates, then scans once", async () => {
  const original = mocks.operation.getMockImplementation();
  mocks.operation.mockImplementation(async (id, options) =>
    id === "inspect_world_health"
      ? {
          world: "Original",
          metadata: "readable",
          database: "player_records_readable",
          pack_references: 0,
          records: [],
          findings: [],
          omitted_findings: 0,
        }
      : original(id, options),
  );
  renderPage();
  const name = await screen.findByLabelText("New world folder name");
  for (const value of ["N", "Ne", "New"]) {
    fireEvent.change(name, { target: { value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Refresh worlds" }));
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Refresh worlds" }),
    ).toBeEnabled(),
  );
  expect(
    screen.getAllByRole("heading", {
      name: "World health & player diagnostics",
    }),
  ).toHaveLength(1);
  expect(
    screen.getAllByRole("heading", { name: "Player data recovery" }),
  ).toHaveLength(1);
  fireEvent.click(screen.getByText("World health & player diagnostics"));
  fireEvent.click(
    screen.getByRole("button", { name: "Run read-only diagnostics" }),
  );
  expect(await screen.findByText("Diagnostic report: Original")).toBeVisible();
  expect(
    mocks.operation.mock.calls.filter(([id]) => id === "inspect_world_health"),
  ).toHaveLength(1);
});

it("opens world tools on demand and preserves the experiment draft across collapses", async () => {
  renderPage(false, false);
  const heading = screen.getByText("World settings");
  const panel = heading.closest("details");
  expect(panel.open).toBe(false);
  fireEvent.click(heading);
  expect(panel.open).toBe(true);
  const experiments = await screen.findByText("World experiments");
  const experimentPanel = experiments.closest("details");
  expect(experimentPanel.open).toBe(false);
  fireEvent.click(experiments);
  const flag = screen.getByRole("checkbox", { name: "Beta APIs" });
  fireEvent.click(flag);
  expect(flag).toBeChecked();
  fireEvent.click(experiments);
  expect(experimentPanel.open).toBe(false);
  fireEvent.click(heading);
  expect(panel.open).toBe(false);
  fireEvent.click(heading);
  fireEvent.click(experiments);
  expect(screen.getByRole("checkbox", { name: "Beta APIs" })).toBeChecked();
  expect(
    mocks.operation.mock.calls.some(([id]) => id === "change_world_settings"),
  ).toBe(false);
});

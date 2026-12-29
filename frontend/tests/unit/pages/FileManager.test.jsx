import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { vi, it, expect, beforeEach } from "vitest";
import FileManager from "../../../src/pages/FileManager";

const mocks = vi.hoisted(() => ({
  operation: vi.fn(),
  confirm: vi.fn(),
  toast: vi.fn(),
  server: "Survival",
  allowed: true,
}));
vi.mock("../../../src/api/operations", () => ({
  callOperation: mocks.operation,
}));
vi.mock("../../../src/contexts/ServerContext", () => ({
  useServer: () => ({ selectedServer: mocks.server }),
}));
vi.mock("../../../src/contexts/AuthContext", () => ({
  useAuth: () => ({ sessionGeneration: 1 }),
}));
vi.mock("../../../src/app/useAccess", () => ({
  useAccess: () => ({ can: () => mocks.allowed }),
}));
vi.mock("../../../src/contexts/DialogContext", () => ({
  useDialog: () => ({ confirmAction: mocks.confirm }),
}));
vi.mock("../../../src/contexts/ToastContext", () => ({
  useToast: () => ({ addToast: mocks.toast }),
}));

const root = {
  running: false,
  entries: [
    {
      name: "Folder",
      directory: true,
      size: 0,
      modified: 1700000000,
      protected: false,
    },
    {
      name: "server.properties",
      directory: false,
      size: 20,
      modified: 1700000000,
      protected: false,
    },
    {
      name: "keys",
      directory: true,
      size: 0,
      modified: 1700000000,
      protected: true,
    },
  ],
};
const renderPage = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <FileManager />
    </QueryClientProvider>,
  );
beforeEach(() => {
  vi.clearAllMocks();
  mocks.allowed = true;
  mocks.server = "Survival";
  mocks.confirm.mockResolvedValue(true);
  mocks.operation.mockImplementation(async (id, options) => {
    if (id === "list_server_files")
      return options.query.path ? { running: false, entries: [] } : root;
    if (id === "read_server_file")
      return { content: "gamemode=survival", revision: "a".repeat(64) };
    if (id === "save_server_file")
      return { content: options.body.content, revision: "b".repeat(64) };
    return { status: "success" };
  });
});

it("navigates folders and prevents opening protected keys", async () => {
  renderPage();
  expect(await screen.findByRole("button", { name: "keys" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Folder" }));
  await waitFor(() =>
    expect(mocks.operation).toHaveBeenCalledWith(
      "list_server_files",
      expect.objectContaining({
        path: { server_name: "Survival" },
        query: { path: "Folder" },
      }),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Up" }));
  await screen.findByRole("button", { name: "server.properties" });
});

it("edits text and sends revision to prevent stale overwrites", async () => {
  renderPage();
  fireEvent.click(
    await screen.findByRole("button", { name: "Edit server.properties" }),
  );
  fireEvent.change(await screen.findByLabelText("File contents"), {
    target: { value: "gamemode=creative" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save file" }));
  await waitFor(() =>
    expect(mocks.operation).toHaveBeenCalledWith(
      "save_server_file",
      expect.objectContaining({
        body: {
          path: "server.properties",
          content: "gamemode=creative",
          revision: "a".repeat(64),
        },
      }),
    ),
  );
  await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
});

it("blocks writes for a running server and hides file manager for unauthorized users", async () => {
  mocks.operation.mockResolvedValue({ ...root, running: true });
  const view = renderPage();
  await screen.findByRole("button", { name: "Folder" });
  expect(screen.getByRole("button", { name: "Upload" })).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Delete server.properties" }),
  ).toBeDisabled();
  view.unmount();
  mocks.allowed = false;
  renderPage();
  expect(screen.getByText(/requires an administrator/)).toBeInTheDocument();
});

it("confirms delete and uploads directly into the current folder", async () => {
  renderPage();
  await screen.findByRole("button", { name: "Folder" });
  mocks.confirm.mockResolvedValueOnce(false);
  fireEvent.click(
    screen.getByRole("button", { name: "Delete server.properties" }),
  );
  await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
  expect(
    mocks.operation.mock.calls.some(([id]) => id === "delete_server_file"),
  ).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Folder" }));
  await screen.findByText("No matching files.");
  const file = new File(["hello"], "hello.txt", { type: "text/plain" });
  fireEvent.change(screen.getByLabelText("Choose files to upload"), {
    target: { files: [file] },
  });
  await waitFor(() =>
    expect(mocks.operation).toHaveBeenCalledWith(
      "upload_server_file",
      expect.objectContaining({ body: { path: "Folder/hello.txt", file } }),
    ),
  );
});

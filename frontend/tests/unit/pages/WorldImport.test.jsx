import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { vi, it, expect, beforeEach, afterEach } from "vitest";
import WorldImport from "../../../src/features/worlds/WorldImport";

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  confirm: vi.fn(),
  toast: vi.fn(),
  imported: vi.fn(),
}));
vi.mock("../../../src/api/operations", () => ({
  callOperation: async (id, options) =>
    id === "list_available_worlds"
      ? { files: ["example.zip"] }
      : mocks.request(id, options),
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
vi.mock("../../../src/app/useOnline", () => ({ useOnline: () => true }));
vi.mock("../../../src/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { username: "admin", role: "admin" },
    sessionGeneration: 1,
  }),
}));

const preview = {
  revision: "a".repeat(64),
  world_name: "Imported Example",
  game_mode: 0,
  difficulty: 0,
  seed: "9223372036854775807",
  expanded_size: 1048576,
  file_count: 5,
  behavior_packs: 0,
  resource_packs: 0,
  experiments: {},
  warnings: ["Player associations are not verified."],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.confirm.mockResolvedValue(true);
  mocks.request.mockImplementation(async (url) =>
    url === "preview_world_archive"
      ? preview
      : { status: "success", message: "Imported" },
  );
});
afterEach(cleanup);

async function open(running = false) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <WorldImport
        server="Synthetic"
        data={{ active: "Original", running, worlds: [{ name: "Original" }] }}
        disabled={false}
        onImported={mocks.imported}
      />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Open import wizard" }));
  await screen.findByRole("option", { name: "example.zip" });
  fireEvent.change(screen.getByLabelText("World archive"), {
    target: { value: "example.zip" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Preview archive" }));
  await screen.findByText("Imported Example");
}

it("previews without mutation, prevents collisions and imports only after confirmation", async () => {
  await open();
  expect(screen.getByText("9223372036854775807")).toBeVisible();
  expect(mocks.request).toHaveBeenCalledWith(
    "preview_world_archive",
    expect.objectContaining({ timeout: 0 }),
  );
  const name = screen.getByLabelText("Import as world folder");
  fireEvent.change(name, { target: { value: "original" } });
  const button = screen.getByRole("button", { name: "Import inactive world" });
  expect(button).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "A world folder with this name already exists",
  );
  fireEvent.change(name, { target: { value: "Imported" } });
  mocks.confirm.mockResolvedValueOnce(false);
  fireEvent.click(button);
  await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
  expect(mocks.request).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  await waitFor(() =>
    expect(mocks.request).toHaveBeenCalledWith(
      "import_inactive_world",
      expect.objectContaining({
        path: { server_name: "Synthetic" },
        timeout: 0,
        body: {
          filename: "example.zip",
          active: "Original",
          world_name: "Imported",
          revision: preview.revision,
          confirmed: true,
        },
      }),
    ),
  );
  await waitFor(() => expect(mocks.imported).toHaveBeenCalled());
});

it("allows preview but blocks importing while running", async () => {
  await open(true);
  fireEvent.change(screen.getByLabelText("Import as world folder"), {
    target: { value: "Other" },
  });
  expect(
    screen.getByRole("button", { name: "Import inactive world" }),
  ).toBeDisabled();
});

it("refreshes and requires a new preview after an unconfirmed timeout", async () => {
  await open();
  mocks.request.mockRejectedValueOnce(
    new DOMException("Signal timed out", "TimeoutError"),
  );
  fireEvent.change(screen.getByLabelText("Import as world folder"), {
    target: { value: "Imported" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Import inactive world" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("before retrying");
  expect(mocks.imported).toHaveBeenCalledTimes(1);
  expect(
    screen.queryByRole("button", { name: "Import inactive world" }),
  ).not.toBeInTheDocument();
});

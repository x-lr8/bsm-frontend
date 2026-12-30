import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { vi, it, expect, beforeEach, afterEach } from "vitest";
import PlayerRecovery from "../../../src/features/worlds/PlayerRecovery";

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  confirm: vi.fn(),
  toast: vi.fn(),
  recovered: vi.fn(),
}));
vi.mock("../../../src/api/operations", () => ({
  callOperation: mocks.request,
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
const preview = {
  active: "Original",
  revision: "a".repeat(64),
  records: [
    {
      key: "~local_player",
      kind: "local",
      supported: true,
      accounts: [],
      level: 10,
      inventory: [{ name: "minecraft:diamond", count: 2 }],
    },
    {
      key: "player_server_valid",
      kind: "server",
      supported: true,
      accounts: ["player_valid"],
      level: 0,
      inventory: [],
    },
    {
      key: "player_server_unlinked",
      kind: "server",
      supported: true,
      accounts: [],
      level: 0,
      inventory: [],
    },
  ],
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.confirm.mockResolvedValue(true);
  mocks.request.mockImplementation(async (id) =>
    id === "recover_player_copy"
      ? { status: "success", message: "Recovered" }
      : preview,
  );
});
afterEach(cleanup);
function open(running = false) {
  render(
    <PlayerRecovery
      server="Synthetic"
      data={{ active: "Original", running, worlds: [{ name: "Original" }] }}
      disabled={false}
      onRecovered={mocks.recovered}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Player data recovery" }));
}
it("blocks inspection while running", () => {
  open(true);
  expect(
    screen.getByRole("button", { name: "Inspect active world players" }),
  ).toBeDisabled();
  expect(mocks.request).not.toHaveBeenCalled();
});
it("previews records, prevents ambiguous targets and collisions, confirms a non-overwriting copy", async () => {
  open();
  fireEvent.click(
    screen.getByRole("button", { name: "Inspect active world players" }),
  );
  await screen.findByText("minecraft:diamond × 2");
  expect(mocks.request).toHaveBeenCalledWith(
    "preview_player_recovery",
    expect.objectContaining({ timeout: 0 }),
  );
  expect(
    screen.getByRole("option", { name: /player_server_unlinked/ }),
  ).toBeDisabled();
  const button = screen.getByRole("button", {
    name: "Create inactive recovery copy",
  });
  expect(button).toBeDisabled();
  fireEvent.change(
    screen.getByLabelText("Existing multiplayer destination record"),
    { target: { value: "player_server_valid" } },
  );
  const name = screen.getByLabelText("Recovery world folder");
  fireEvent.change(name, { target: { value: "original" } });
  expect(screen.getByRole("alert")).toHaveTextContent("already exists");
  expect(button).toBeDisabled();
  fireEvent.change(name, { target: { value: "Recovered" } });
  mocks.confirm.mockResolvedValueOnce(false);
  fireEvent.click(button);
  await waitFor(() => expect(button).toBeEnabled());
  expect(mocks.request).toHaveBeenCalledTimes(1);
  fireEvent.click(button);
  await waitFor(() => expect(mocks.recovered).toHaveBeenCalled());
  expect(mocks.request).toHaveBeenCalledWith(
    "recover_player_copy",
    expect.objectContaining({
      path: { server_name: "Synthetic" },
      timeout: 0,
      body: {
        active: "Original",
        revision: preview.revision,
        target: "player_server_valid",
        destination: "Recovered",
        confirmed: true,
      },
    }),
  );
});

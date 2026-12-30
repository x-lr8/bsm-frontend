import {
  render,
  act,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { vi, it, expect, beforeEach, afterEach } from "vitest";
import NetworkPorts from "../../../src/pages/NetworkPorts";
import {
  configuredPorts,
  portConflicts,
  suggestPair,
  composeMapping,
  changedNetworkProperties,
  networkProperties,
  validatePlan,
  poolSlots,
  poolCompose,
  slotOccupants,
  suggestSlot,
  applySlot,
  simpleUdpMapping,
  deploymentIssues,
} from "../../../src/features/network/networkPorts";

const mocks = vi.hoisted(() => ({
  operation: vi.fn(),
  confirm: vi.fn(),
  toast: vi.fn(),
  role: "admin",
  write: true,
  status: "stopped",
  failRead: false,
  changeOnRead: false,
  plan: null,
  planWrite: true,
  failPlanRead: false,
  selectedServer: "Alpha",
  setSelectedServer: vi.fn(),
}));
vi.mock("../../../src/api/operations", () => ({
  callOperation: mocks.operation,
}));
vi.mock("../../../src/contexts/ServerContext", () => ({
  useServer: () => ({
    selectedServer: mocks.selectedServer,
    setSelectedServer: mocks.setSelectedServer,
  }),
}));
vi.mock("../../../src/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { username: "admin", role: mocks.role, server_access: "all" },
    sessionGeneration: 1,
  }),
}));
vi.mock("../../../src/app/useAccess", () => ({
  useAccess: () => ({
    can: (id) =>
      id === "set_setting"
        ? mocks.planWrite
        : id !== "set_properties" || mocks.write,
  }),
}));
vi.mock("../../../src/contexts/DialogContext", () => ({
  useDialog: () => ({ confirmAction: mocks.confirm }),
}));
vi.mock("../../../src/contexts/ToastContext", () => ({
  useToast: () => ({ addToast: mocks.toast }),
}));

const defaults = {
  "server-port": "19132",
  "server-portv6": "19133",
  "enable-lan-visibility": "false",
  transport: "nethernet",
  "server-udp-ports": "19132:19132",
};
const other = {
  "server-port": "19132",
  "server-portv6": "19133",
  "enable-lan-visibility": "false",
};
const renderPage = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NetworkPorts />
    </QueryClientProvider>,
  );
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(mocks, {
    role: "admin",
    write: true,
    status: "stopped",
    failRead: false,
    changeOnRead: false,
    plan: null,
    planWrite: true,
    failPlanRead: false,
    selectedServer: "Alpha",
  });
  mocks.confirm.mockResolvedValue(true);
  let saved = { ...defaults };
  mocks.operation.mockImplementation(async (id, options) => {
    if (id === "get_settings") {
      if (mocks.failPlanRead) throw Error("Plan unavailable");
      return {
        status: "success",
        settings: { custom: { network_port_plan: mocks.plan } },
      };
    }
    if (id === "set_setting") {
      mocks.plan = options.body.value;
      return { status: "success" };
    }
    if (id === "list_servers")
      return {
        status: "success",
        servers: [
          { name: "Alpha", display_name: "Example One", status: mocks.status },
          { name: "Beta", display_name: "Example Two", status: "running" },
        ],
      };
    if (id === "get_properties") {
      if (options.path.server_name === "Beta" && mocks.failRead)
        throw Error("Unavailable");
      return {
        status: "success",
        properties:
          options.path.server_name === "Alpha"
            ? {
                ...saved,
                ...(mocks.changeOnRead ? { transport: "raknet" } : {}),
                gamemode: "creative",
              }
            : other,
      };
    }
    if (id === "set_properties") {
      saved = { ...saved, ...options.body.properties };
      return { status: "success" };
    }
    throw Error("Unexpected operation");
  });
});
afterEach(cleanup);

it("finds configured overlaps including default LAN reservations and validates ports", () => {
  expect(configuredPorts({})).toEqual([19132, 19133]);
  expect(configuredPorts({ "server-port": "65536" })).toBeNull();
  const rows = [
    {
      name: "Beta",
      properties: {
        "server-port": "19136",
        "server-portv6": "19137",
        "enable-lan-visibility": "true",
      },
    },
  ];
  expect(portConflicts(rows, "Alpha", defaults)[0]).toContain("19132, 19133");
  expect(suggestPair(rows, "Alpha")).toEqual([19134, 19135]);
  expect(suggestPair([{ name: "Beta", properties: null }], "Alpha")).toBeNull();
  expect(
    portConflicts([], "Alpha", { "server-port": "20", "server-portv6": "20" }),
  ).toHaveLength(1);
});
it("generates explicit host/container mappings and only returns changed network fields", () => {
  expect(composeMapping(defaults, "19232", "19233")).toBe(
    'ports:\n  - "19232:19132/tcp"\n  - "19232:19132/udp"\n  - "19233:19133/udp"',
  );
  expect(composeMapping(defaults, "19232", "19232")).toBeNull();
  expect(networkProperties({ ...defaults, gamemode: "creative" })).toEqual(
    defaults,
  );
  expect(
    changedNetworkProperties(defaults, {
      ...defaults,
      "server-port": "19134",
      gamemode: "survival",
    }),
  ).toEqual({ "server-port": "19134" });
});
it("lists display names, suggests nonoverlapping ports, and saves only changed properties to the original ID", async () => {
  renderPage();
  const suggest = await screen.findByRole("button", {
    name: "Suggest 19134 / 19135 (LAN off)",
  });
  expect(
    screen.getByRole("button", { name: "Example Two" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Save network settings" }),
  ).toBeDisabled();
  fireEvent.click(suggest);
  expect(screen.getByLabelText("IPv4 server port")).toHaveValue("19134");
  expect(screen.getByLabelText("UDP mapping (server-udp-ports)")).toHaveValue(
    "19132:19132",
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Save network settings" }),
  );
  await waitFor(() =>
    expect(mocks.operation).toHaveBeenCalledWith(
      "set_properties",
      expect.objectContaining({
        path: { server_name: "Alpha" },
        body: {
          properties: { "server-port": "19134", "server-portv6": "19135" },
        },
      }),
    ),
  );
  await waitFor(() =>
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.stringContaining("saved"),
      "success",
    ),
  );
});
it("refuses to save a running server", async () => {
  mocks.status = "running";
  renderPage();
  expect(
    await screen.findByRole("button", {
      name: "Suggest 19134 / 19135 (LAN off)",
    }),
  ).toBeDisabled();
  expect(screen.getByLabelText("IPv4 server port")).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Save network settings" }),
  ).toBeDisabled();
});
it("blocks save when another server cannot be inspected", async () => {
  mocks.failRead = true;
  renderPage();
  expect(
    await screen.findByRole("button", { name: "No verified free pair" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Save network settings" }),
  ).toBeDisabled();
});
it("rereads settings before saving and refuses a stale draft", async () => {
  renderPage();
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Suggest 19134 / 19135 (LAN off)",
    }),
  );
  mocks.changeOnRead = true;
  fireEvent.click(
    screen.getByRole("button", { name: "Save network settings" }),
  );
  await screen.findByText(
    "Network settings changed since loading. Refresh and reapply your changes.",
  );
  expect(
    mocks.operation.mock.calls.some(([id]) => id === "set_properties"),
  ).toBe(false);
});
it("rejects non-admin direct navigation without loading data", () => {
  mocks.role = "user";
  renderPage();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "administrator access is required",
  );
  expect(mocks.operation).not.toHaveBeenCalled();
});

it("allows only read-only viewing when property write permission is missing", async () => {
  mocks.write = false;
  renderPage();
  await screen.findByText("Read-only access.");
  expect(screen.getByLabelText("IPv4 server port")).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Save network settings" }),
  ).toBeDisabled();
});
it("does not write if the server starts after the initial read", async () => {
  renderPage();
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Suggest 19134 / 19135 (LAN off)",
    }),
  );
  mocks.status = "running";
  fireEvent.click(
    screen.getByRole("button", { name: "Save network settings" }),
  );
  await screen.findByText(
    "The server must be stopped before saving network settings.",
  );
  expect(
    mocks.operation.mock.calls.some(([id]) => id === "set_properties"),
  ).toBe(false);
});

const declared = {
  hostname: "play.example.net",
  pools: [{ containerStart: "19132", hostStart: "25100", count: "3" }],
};

it("validates independent ranges, boundaries, duplicate host ports and hostname", () => {
  expect(validatePlan(declared).plan).toEqual(declared);
  expect(
    validatePlan({ ...declared, hostname: "https://play.example.net:1234" })
      .error,
  ).toBeTruthy();
  expect(
    validatePlan({
      hostname: "",
      pools: [{ containerStart: "65535", hostStart: "20000", count: "1" }],
    }).error,
  ).toBeTruthy();
  expect(
    validatePlan({
      hostname: "",
      pools: [{ containerStart: "20000", hostStart: "30000", count: "129" }],
    }).error,
  ).toBeTruthy();
  expect(
    validatePlan({
      ...declared,
      pools: [
        ...declared.pools,
        { containerStart: "20000", hostStart: "25104", count: "1" },
      ],
    }).error,
  ).toContain("overlap");
  expect(
    validatePlan({
      ...declared,
      pools: [
        ...declared.pools,
        { containerStart: "19134", hostStart: "26000", count: "1" },
      ],
    }).error,
  ).toContain("overlap");
  expect(
    validatePlan({
      ...declared,
      pools: [
        ...declared.pools,
        { containerStart: "20000", hostStart: "26000", count: "1" },
      ],
    }).plan,
  ).toBeTruthy();
});
it("generates only declared pairs including unused slots and handles reservations", () => {
  const slots = poolSlots(declared);
  expect(slots).toHaveLength(3);
  expect(slots[2]).toEqual({
    ipv4: 19136,
    ipv6: 19137,
    host4: 25104,
    host6: 25105,
  });
  expect(poolCompose(slots)).toContain('"25104:19136/udp"');
  expect(poolCompose(slots).split("\n")).toHaveLength(10);
  const rows = [{ name: "Beta", properties: other }];
  expect(slotOccupants(slots[0], rows)).toHaveLength(1);
  expect(suggestSlot(slots, rows, "Alpha")).toEqual(slots[1]);
  expect(
    suggestSlot(
      slots,
      [...rows, { name: "Unknown", properties: null }],
      "Alpha",
    ),
  ).toBeNull();
  expect(
    deploymentIssues(slots, {
      "server-port": "30000",
      "server-portv6": "30001",
      "enable-lan-visibility": "false",
    })[0],
  ).toContain("outside");
  expect(
    deploymentIssues(slots, {
      "server-port": "19136",
      "server-portv6": "19137",
      "enable-lan-visibility": "true",
    })[0],
  ).toContain("LAN");
});
it("auto-configures only recognized numeric or empty NetherNet mappings", () => {
  const slot = poolSlots(declared)[1];
  expect(simpleUdpMapping("1:65535")).toEqual({ host: 1, internal: 65535 });
  expect(simpleUdpMapping("203.0.113.1:25100:19132")).toBeNull();
  expect(applySlot(defaults, slot)["server-udp-ports"]).toBe("25102:19134");
  expect(
    applySlot({ ...defaults, "server-udp-ports": "" }, slot)[
      "server-udp-ports"
    ],
  ).toBe("25102:19134");
  expect(
    applySlot(
      { ...defaults, "server-udp-ports": "203.0.113.1:25100:19132" },
      slot,
    )["server-udp-ports"],
  ).toBe("203.0.113.1:25100:19132");
  expect(
    applySlot({ ...defaults, transport: "raknet" }, slot)["server-udp-ports"],
  ).toBe(defaults["server-udp-ports"]);
  expect(deploymentIssues(poolSlots(declared), defaults)[0]).toContain(
    "UDP mapping",
  );
});
it("persists a configurable plan through the global settings API without writing server properties", async () => {
  renderPage();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Add port pool" })).toBeEnabled(),
  );
  fireEvent.change(screen.getByLabelText("Deployment hostname (optional)"), {
    target: { value: declared.hostname },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add port pool" }));
  fireEvent.change(screen.getByLabelText("First container port"), {
    target: { value: "19132" },
  });
  fireEvent.change(screen.getByLabelText("First external host port"), {
    target: { value: "25100" },
  });
  fireEvent.change(screen.getByLabelText("Number of port pairs"), {
    target: { value: "3" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save deployment plan" }));
  await waitFor(() =>
    expect(mocks.operation).toHaveBeenCalledWith(
      "set_setting",
      expect.objectContaining({
        body: { key: "custom.network_port_plan", value: declared },
      }),
    ),
  );
  await screen.findByRole("heading", { name: "Saved port allocations" });
  expect(
    screen.getByLabelText("Deployment Docker Compose mappings").value,
  ).toContain('"25104:19136/udp"');
  expect(
    mocks.operation.mock.calls.some(([id]) => id === "set_properties"),
  ).toBe(false);
  expect(mocks.plan).toEqual(declared);
});
it("assigns a declared slot and uses saved hostname and host mappings", async () => {
  mocks.plan = declared;
  renderPage();
  await waitFor(() =>
    expect(screen.getByLabelText("Choose declared port slot")).toBeEnabled(),
  );
  expect(screen.getByRole("option", { name: /Slot 1:/ })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Choose declared port slot"), {
    target: { value: "19136" },
  });
  expect(screen.getByLabelText("IPv4 server port")).toHaveValue("19136");
  expect(screen.getByLabelText("UDP mapping (server-udp-ports)")).toHaveValue(
    "25104:19136",
  );
  expect(screen.getByLabelText("Host IPv4 port")).toHaveValue("25104");
  expect(screen.getByLabelText("Connection hostname (optional)")).toHaveValue(
    "play.example.net",
  );
  expect(
    screen.getByLabelText("Shareable connection details (preview)").value,
  ).toContain("Port: 25104");
  fireEvent.click(
    screen.getByRole("button", { name: "Save network settings" }),
  );
  await waitFor(() =>
    expect(mocks.operation).toHaveBeenCalledWith(
      "set_properties",
      expect.objectContaining({
        body: {
          properties: {
            "server-port": "19136",
            "server-portv6": "19137",
            "server-udp-ports": "25104:19136",
          },
        },
      }),
    ),
  );
});
it("blocks out-of-pool edits and rechecks the plan before committing", async () => {
  mocks.plan = declared;
  renderPage();
  await waitFor(() =>
    expect(screen.getByLabelText("Choose declared port slot")).toBeEnabled(),
  );
  fireEvent.change(screen.getByLabelText("Choose declared port slot"), {
    target: { value: "19136" },
  });
  fireEvent.change(screen.getByLabelText("IPv4 server port"), {
    target: { value: "32000" },
  });
  expect(
    screen.getByRole("button", { name: "Save network settings" }),
  ).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Choose declared port slot"), {
    target: { value: "19136" },
  });
  mocks.plan = { ...declared, hostname: "changed.example.net" };
  fireEvent.click(
    screen.getByRole("button", { name: "Save network settings" }),
  );
  await screen.findByText(
    "Deployment plan changed since loading. Refresh and review the slot before saving.",
  );
  expect(
    mocks.operation.mock.calls.some(([id]) => id === "set_properties"),
  ).toBe(false);
});
it("fails closed when deployment plan cannot be read", async () => {
  mocks.failPlanRead = true;
  renderPage();
  await screen.findByText("Plan unavailable");
  expect(
    screen.getByRole("button", { name: "Save network settings" }),
  ).toBeDisabled();
  expect(screen.getByRole("button", { name: "Add port pool" })).toBeDisabled();
});
it("does not let a read-only settings user modify the pool", async () => {
  mocks.plan = declared;
  mocks.planWrite = false;
  renderPage();
  await screen.findByRole("heading", { name: "Saved port allocations" });
  expect(screen.getByRole("button", { name: "Add port pool" })).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Save deployment plan" }),
  ).toBeDisabled();
});

it("uses the workspace server identity and never falls back to another server", async () => {
  mocks.selectedServer = "Beta";
  const page = renderPage();
  await screen.findByRole("heading", { name: "Configure Example Two" });
  expect(
    screen.queryByRole("heading", { name: "Configure Example One" }),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Example One" }));
  expect(mocks.setSelectedServer).toHaveBeenCalledWith("Alpha");
  // A cancelled switch leaves the current editor intact.
  expect(
    screen.getByRole("heading", { name: "Configure Example Two" }),
  ).toBeInTheDocument();
  act(() => {
    mocks.selectedServer = "Alpha";
    page.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <NetworkPorts />
      </QueryClientProvider>,
    );
  });
  await screen.findByRole("heading", { name: "Configure Example One" });
  act(() => {
    mocks.selectedServer = "Missing";
    page.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <NetworkPorts />
      </QueryClientProvider>,
    );
  });
  await screen.findByText(/Choose a server in the workspace/);
  expect(
    screen.queryByRole("heading", { name: /Configure Example/ }),
  ).toBeNull();
});

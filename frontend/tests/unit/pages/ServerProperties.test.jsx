vi.mock("../../../src/contexts/DialogContext", () => ({
  useDialog: () => ({ confirmAction: vi.fn().mockResolvedValue(true) }),
}));
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "../../../src/app/queryClient";
vi.mock("../../../src/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { username: "admin" } }),
}));
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import ServerProperties from "../../../src/pages/ServerProperties";
vi.mock("../../../src/features/worlds/WorldSettings", () => ({
  default: () => (
    <details>
      <summary>World settings</summary>
    </details>
  ),
}));
import * as api from "../../support/httpFixtures";
import { BrowserRouter } from "react-router-dom";
import { ToastProvider } from "../../../src/contexts/ToastContext";
import { ServerContext } from "../../../src/contexts/ServerContext";

// Mock the useServer hook
vi.mock("../../../src/contexts/ServerContext", () => ({
  useServer: vi.fn(),
  ServerProvider: ({ children }) => <div>{children}</div>,
}));

import { useServer } from "../../../src/contexts/ServerContext";

// Mock API
vi.mock("../../../src/api/transport", async (importOriginal) => {
  const { createHttpTransport, configureHttpFixtures } =
    await import("../../support/httpFixtures");
  const fixtures = {
    get: vi.fn(),
    post: vi.fn(),
    request: vi.fn(),
  };
  configureHttpFixtures(fixtures);
  return createHttpTransport(await importOriginal());
});

const renderWithProviders = (ui) => {
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>{ui}</ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>,
  );
};

describe("ServerProperties", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();

    // Mock useServer return value
    useServer.mockReturnValue({
      selectedServer: "TestServer",
      servers: [{ name: "TestServer", status: "stopped" }],
    });

    // Mock API responses
    api.get.mockImplementation((url) => {
      if (url.includes("/properties/get")) {
        return Promise.resolve({
          status: "success",
          properties: {
            "server-name": "My Server",
            "max-players": "10",
            "allow-cheats": "false",
          },
        });
      }
      return Promise.resolve({});
    });

    api.post.mockResolvedValue({ status: "success" });
  });

  afterEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
  });

  it("places the world panel after all property fields and save actions, outside the form", async () => {
    renderWithProviders(<ServerProperties />);
    await screen.findByDisplayValue("My Server");
    const form = document.getElementById("server-properties-form");
    const worlds = screen.getByText("World settings").closest("details");
    expect(form.contains(worlds)).toBe(false);
    expect(
      form.compareDocumentPosition(worlds) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("loads raw properties only when the read-only viewer opens", async () => {
    const user = userEvent.setup();
    api.get.mockImplementation((url) => {
      if (url.endsWith("/properties/raw"))
        return Promise.resolve({
          raw_content: "# Raw document\nserver-name=Raw server\n",
        });
      return Promise.resolve({
        properties: { "server-name": "My Server" },
        raw_content: "Do not use the structured response",
      });
    });
    renderWithProviders(<ServerProperties />);
    await screen.findByDisplayValue("My Server");
    expect(
      api.get.mock.calls.some(([url]) => url.endsWith("/properties/raw")),
    ).toBe(false);
    await user.click(screen.getAllByTitle("View Properties File")[0]);
    await screen.findByText("# Raw document");
    expect(api.get).toHaveBeenCalledWith(
      "/api/server/TestServer/properties/raw",
      expect.anything(),
    );
    expect(
      screen.queryByText("Do not use the structured response"),
    ).not.toBeInTheDocument();
  });

  it("shows all known and commented fields without adding them to the save", async () => {
    const user = userEvent.setup();
    api.get.mockResolvedValue({
      status: "success",
      properties: { "server-name": "My Server", "allow-cheats": "false" },
      raw_content:
        "# future-option=example\n# server-udp-ports=19132\n# explanatory text",
    });
    renderWithProviders(<ServerProperties />);
    await screen.findByDisplayValue("My Server");
    expect(
      screen.queryByRole("button", { name: "Configure transport" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show All Fields" }));
    expect(
      screen.getByRole("button", { name: "Configure transport" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Configure server-portv6" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Configure future-option" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();

    await user.click(screen.getAllByText("Save Changes")[0]);
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        expect.stringContaining("/properties/set"),
        { properties: { "server-name": "My Server", "allow-cheats": "false" } },
      ),
    );
  });

  it("configures missing fields, filters them, and retains edits when hiding unset fields", async () => {
    const user = userEvent.setup();
    api.get.mockResolvedValue({
      status: "success",
      properties: { "server-name": "My Server", "allow-cheats": "false" },
      raw_content: "# server-udp-ports=19132\n# future-option=example",
    });
    renderWithProviders(<ServerProperties />);
    await screen.findByDisplayValue("My Server");
    await user.click(screen.getByRole("button", { name: "Show All Fields" }));
    const filter = screen.getByRole("textbox", {
      name: "Filter server properties",
    });
    await user.type(filter, "transport");
    expect(
      screen.queryByRole("button", { name: "Configure server-portv6" }),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Configure transport" }),
    );
    await user.selectOptions(screen.getByLabelText("transport"), "nethernet");
    await user.clear(filter);
    await user.click(
      screen.getByRole("button", { name: "Configure server-udp-ports" }),
    );
    const udpPorts = screen.getByLabelText("server udp ports");
    expect(udpPorts).toHaveValue("19132");
    await user.clear(udpPorts);
    await user.type(udpPorts, "19134:19132");
    await user.click(
      screen.getByRole("button", { name: "Show Configured Only" }),
    );
    expect(screen.getByLabelText("transport")).toHaveValue("nethernet");
    expect(
      screen.queryByRole("button", { name: "Configure future-option" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getAllByText("Save Changes")[0]);
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        expect.stringContaining("/properties/set"),
        {
          properties: {
            "server-name": "My Server",
            "allow-cheats": "false",
            transport: "nethernet",
            "server-udp-ports": "19134:19132",
          },
        },
      ),
    );
  });

  it("renders properties form and saves changes", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ServerProperties />);

    // Wait for data to load
    await waitFor(() => {
      expect(screen.getByDisplayValue("My Server")).toBeInTheDocument();
    });

    const nameInput = screen.getByDisplayValue("My Server");

    // Clear and type new name
    await user.clear(nameInput);
    await user.type(nameInput, "New Name");

    expect(nameInput).toHaveValue("New Name");

    // Find Save Changes button
    const saveButtons = screen.getAllByText("Save Changes");
    const saveButton = saveButtons[0];

    expect(saveButton).toBeEnabled();

    await user.click(saveButton);

    // Verify API call
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        expect.stringContaining("/properties/set"),
        expect.objectContaining({
          properties: expect.objectContaining({
            "server-name": "New Name",
          }),
        }),
      );
    });
  });
});

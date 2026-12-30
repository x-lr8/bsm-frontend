import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import ServerOperationHealth from "../../../src/components/diagnostics/ServerOperationHealth";
import {
  lifecycleErrorMessage,
  serverOperationEvidence,
} from "../../../src/components/diagnostics/serverOperationEvidence";
import { useResourceQuery } from "../../../src/app/resourceQueries";

vi.mock("../../../src/app/resourceQueries", () => ({
  useResourceQuery: vi.fn(),
}));
vi.mock("../../../src/app/useOnline", () => ({ useOnline: () => true }));

const operation = (name, extra = {}) => ({
  operation_id: name,
  sequence_id: "sequence",
  root_operation_id: "root",
  correlation_id: "correlation",
  name,
  server_name: "Example",
  started_at: 100,
  status: "running",
  ...extra,
});
const activity = {
  active: [
    operation("server.start"),
    operation("backup.create", { purpose: "pre_start", stage: "backing_up" }),
    operation("backup.restore", { server_name: "Other" }),
  ],
  recent: [
    operation("backup.create", {
      purpose: "pre_start",
      status: "failed",
      finished_at: 139.2,
    }),
    operation("server.start", { status: "finished", finished_at: 140 }),
  ],
};

describe("Server operation health", () => {
  it("prioritizes an observed backup and excludes other servers", () => {
    const evidence = serverOperationEvidence(activity, "Example");
    expect(evidence.summary).toBe("Pre-start backup · Capturing backup");
    expect(evidence.active).toHaveLength(2);
    expect(evidence.lastBackup).toBe("failed · 39.2 s");
  });

  it("does not confuse absent evidence with a healthy server", () => {
    expect(serverOperationEvidence({}, "Example").summary).toBe(
      "No recent activity observed",
    );
  });

  it("suggests waiting for conflict evidence without automatically retrying", () => {
    expect(
      lifecycleErrorMessage({ status: 409, message: "Conflict" }, ""),
    ).toContain("Check server activity and status before retrying");
    expect(
      lifecycleErrorMessage({ status: 403, message: "Forbidden" }, ""),
    ).toBe("Forbidden");
  });

  it("shows observed results and separate backup outcome", () => {
    useResourceQuery.mockReturnValue({
      data: { operations: activity },
      refetch: vi.fn(),
    });
    render(<ServerOperationHealth serverName="Example" enabled />);
    expect(
      screen.getByText("Last observed pre-start backup: failed · 39.2 s"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Restoring backup/)).not.toBeInTheDocument();
  });

  it("hides the panel without permission and disables the query", () => {
    useResourceQuery.mockReturnValue({ data: { operations: activity } });
    render(<ServerOperationHealth serverName="Example" enabled={false} />);
    expect(
      screen.queryByLabelText("Server operation health"),
    ).not.toBeInTheDocument();
    expect(useResourceQuery).toHaveBeenLastCalledWith(
      "diagnosticActivity",
      { limit: 100, server_name: "Example" },
      expect.objectContaining({ enabled: false }),
    );
  });

  it("never presents cached activity as current on a fetch error", () => {
    useResourceQuery.mockReturnValue({
      data: { operations: activity },
      isError: true,
    });
    render(<ServerOperationHealth serverName="Example" enabled />);
    expect(
      screen.getByText("Operation activity unavailable."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Last observed pre-start backup/),
    ).not.toBeInTheDocument();
  });
});

import { useResourceQuery } from "../../app/resourceQueries";
import { useOnline } from "../../app/useOnline";

/** @typedef {import("@bedrock-server-manager/api-client/contract").components["schemas"]["OperationSnapshot"]} Operation */
/** @typedef {import("@bedrock-server-manager/api-client/contract").components["schemas"]["OperationActivity"]} Activity */

const labels = {
  "server.start": "Starting server",
  "server.stop": "Stopping server",
  "server.restart": "Restarting server",
  "server.update": "Updating server",
  "backup.request": "Backup request",
  "backup.create": "Creating backup",
  "backup.restore": "Restoring backup",
};
export const stages = {
  backing_up: "Capturing backup",
  starting: "Launching Minecraft process",
};

/** @param {Operation} operation */
export function describe(operation) {
  return operation.name === "backup.create" && operation.purpose === "pre_start"
    ? "Pre-start backup"
    : (labels[operation.name] ?? operation.name);
}

/** @param {Operation} operation */
export function duration(operation) {
  if (operation.finished_at == null) return "";
  const seconds = operation.finished_at - operation.started_at;
  return Number.isFinite(seconds) && seconds >= 0
    ? ` · ${seconds.toFixed(1)} s`
    : "";
}

/** Derive evidence only, not Minecraft readiness or a full health verdict.
 * @param {Activity | null | undefined} activity
 * @param {string} name
 */
export function serverOperationEvidence(activity, name) {
  const active = (activity?.active ?? []).filter(
    (op) => op.server_name === name,
  );
  const recent = (activity?.recent ?? [])
    .filter((op) => op.server_name === name)
    .sort(
      (a, b) =>
        (b.finished_at ?? b.started_at) - (a.finished_at ?? a.started_at),
    );
  const current = active.find((op) => op.name === "backup.create") ?? active[0];
  const latest = recent[0];
  const lastBackup = recent.find(
    (op) => op.name === "backup.create" && op.purpose === "pre_start",
  );
  return {
    active,
    recent,
    lastBackup: lastBackup
      ? `${lastBackup.outcome || lastBackup.status || "unknown"}${duration(lastBackup)}`
      : null,
    summary: current
      ? describe(current) +
        (current.stage ? ` · ${stages[current.stage] ?? current.stage}` : "")
      : latest
        ? `${describe(latest)} · ${latest.status ?? "unknown"}${duration(latest)}`
        : "No recent activity observed",
  };
}

/** @param {unknown} error @param {string} fallback */
export function lifecycleErrorMessage(error, fallback) {
  const value =
    /** @type {{status?: number, code?: string, message?: string}} */ (error);
  const message = value?.message || fallback;
  return value?.status === 409 || value?.code === "operation_conflict"
    ? `${message} Check server activity and status before retrying; a backup or another operation may still be running.`
    : message;
}

export function useServerOperationActivity(enabled, serverName = "") {
  const online = useOnline();
  return useResourceQuery(
    "diagnosticActivity",
    { limit: 100, ...(serverName ? { server_name: serverName } : {}) },
    {
      enabled: enabled && online,
      retry: false,
      refetchInterval: enabled && online ? 5000 : false,
      refetchIntervalInBackground: false,
    },
  );
}

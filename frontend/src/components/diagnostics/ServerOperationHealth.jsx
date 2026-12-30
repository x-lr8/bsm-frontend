import { useOnline } from "../../app/useOnline";
import {
  describe,
  duration,
  stages,
  serverOperationEvidence,
  useServerOperationActivity,
} from "./serverOperationEvidence";

/** @param {{serverName: string, enabled: boolean}} props */
export default function ServerOperationHealth({ serverName, enabled }) {
  const online = useOnline();
  const query = useServerOperationActivity(enabled, serverName);
  if (!enabled) return null;
  const activity = online && !query.isError ? query.data?.operations : null;
  const evidence = serverOperationEvidence(activity, serverName);
  return (
    <section className="monitor-status" aria-label="Server operation health">
      <h2>Server operation health</h2>
      <p className="monitor-hint">
        Read-only activity from this BSM instance. Process launch does not prove
        Minecraft is ready for connections. History is bounded and resets on
        restart.
      </p>
      <button
        type="button"
        className="action-button secondary"
        disabled={!online || query.isFetching}
        onClick={() => query.refetch()}
      >
        Refresh operation activity
      </button>
      {!activity ? (
        <p role="status">
          {online && query.isPending
            ? "Loading operation activity…"
            : "Operation activity unavailable."}
        </p>
      ) : (
        <>
          <p role="status">{evidence.summary}</p>
          {activity.active_truncated || activity.recent_truncated ? (
            <p>Activity is partial.</p>
          ) : null}
          {evidence.active.length > 0 && (
            <ul>
              {evidence.active.map((op) => (
                <li key={op.operation_id}>
                  {describe(op)}
                  {op.stage ? ` — ${stages[op.stage] ?? op.stage}` : ""}
                </li>
              ))}
            </ul>
          )}
          {evidence.lastBackup && (
            <p>Last observed pre-start backup: {evidence.lastBackup}</p>
          )}
          {evidence.recent.length > 0 && (
            <details>
              <summary>Recent operation results</summary>
              <ul>
                {evidence.recent.slice(0, 10).map((op) => (
                  <li key={op.operation_id}>
                    {describe(op)} — {op.status ?? "unknown"}
                    {duration(op)}
                    {op.outcome ? ` (${op.outcome})` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {evidence.active.length > 0 && (
            <p>
              Wait for active work to finish before retrying conflicting
              actions.
            </p>
          )}
          {evidence.recent[0]?.status === "failed" && (
            <p>
              Review the server console and application diagnostics for the
              failure. Verify the configured world, ports and add-ons before
              retrying.
            </p>
          )}
        </>
      )}
    </section>
  );
}

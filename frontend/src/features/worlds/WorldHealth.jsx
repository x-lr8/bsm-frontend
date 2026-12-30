import { useState } from "react";
import { callOperation } from "../../api/operations";
import PlayerRecordDetails from "./PlayerRecordDetails";
import { useResourceMutation } from "../../app/resourceQueries";
import { queryKeys } from "../../app/queryKeys";
import { useDialog } from "../../contexts/DialogContext";
import { useToast } from "../../contexts/ToastContext";

function PlayerDetails({ record }) {
  return (
    <details>
      <summary>
        {record.key} —{" "}
        {record.kind === "local" ? "Local player" : "Server player"}
      </summary>
      <p>
        Identity references: {record.accounts.join(", ") || "None recognized"}
      </p>
      <PlayerRecordDetails record={record} />
    </details>
  );
}

function MissingPackCopy({ server, data, report, disabled, onCopied }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { confirmAction } = useDialog();
  const { addToast } = useToast();
  const mutation = useResourceMutation(
    (body, { session, signal }) =>
      callOperation("copy_without_missing_world_packs", {
        path: { server_name: server },
        session,
        signal,
        timeout: 0,
        body,
      }),
    [["world-settings"], queryKeys.serverProperties(server)],
  );
  const duplicate =
    data.active.toLowerCase() === name.toLowerCase() ||
    data.worlds.some(
      (entry) => entry.name.toLowerCase() === name.toLowerCase(),
    );
  const valid =
    /^[A-Za-z0-9_ -]{1,80}$/.test(name) && name.trim() === name && !duplicate;
  async function copy() {
    if (
      !valid ||
      disabled ||
      busy ||
      data.running ||
      report.world !== data.active
    )
      return;
    setBusy(true);
    setError("");
    try {
      if (
        !(await confirmAction(
          "Create a NEW inactive copy with only the listed missing pack references removed? Custom items, blocks and entities may be lost when Minecraft loads this copy. The original world, its database and backups will remain intact.",
        ))
      )
        return;
      const result = await mutation.mutateAsync({
        active: data.active,
        destination: name,
        revision: report.revision,
        missing_packs: report.missing_packs,
        confirmed: true,
      });
      if (result.status !== "success")
        throw new Error("Copy was not confirmed.");
      addToast(result.message, "success");
      await onCopied?.();
    } catch (cause) {
      setError(
        cause.name === "AbortError" || cause.name === "TimeoutError"
          ? "Completion was not confirmed. Refresh worlds before retrying."
          : cause.message || "Pack cleanup copy failed.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="network-panel">
      <h4>Missing pack cleanup</h4>
      <p>
        No matching inspected manifest was found for these exact references.
        Install compatible packs if available. If you intentionally want to play
        without them, create an inactive copy first. Marketplace content may be
        unsupported on dedicated servers; missing manifests do not prove its
        origin.
      </p>
      <ul>
        {report.missing_packs.map((pack) => (
          <li
            key={pack.kind + ":" + pack.pack_id + ":" + pack.version.join(".")}
          >
            {pack.kind}: {pack.pack_id} — {pack.version.join(".")}
          </li>
        ))}
      </ul>
      {report.world !== data.active ? (
        <p>
          Only the active stopped world can be copied; select it separately
          first.
        </p>
      ) : (
        <>
          <div className="network-fields">
            <label className="form-group">
              <span className="form-label">Pack cleanup world folder</span>
              <input
                className="form-input"
                value={name}
                maxLength={80}
                disabled={disabled || busy}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="action-button secondary"
              disabled={disabled || busy || !valid || data.running}
              onClick={copy}
            >
              Create inactive copy without missing packs
            </button>
          </div>
          {name && duplicate && <p role="alert">Choose a new world folder.</p>}
          {busy && <p role="status">Backing up and copying the world…</p>}
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}

export default function WorldHealth({ server, data, disabled, onCopied }) {
  const [world, setWorld] = useState(data.active);
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const valid = data.worlds.some((entry) => entry.name === world);
  const blocked = disabled || data.running || busy;
  async function scan() {
    if (blocked || !valid) return;
    setBusy(true);
    setError("");
    setReport(null);
    try {
      const result = await callOperation("inspect_world_health", {
        path: { server_name: server },
        query: { world },
        timeout: 0,
      });
      if (
        result?.world !== world ||
        !Array.isArray(result.records) ||
        !Array.isArray(result.findings)
      ) {
        throw new Error(
          "The server returned an invalid diagnostic report. Refresh worlds and try again.",
        );
      }
      setReport(result);
    } catch (cause) {
      setError(cause.message || "Diagnostics failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="world-subpanel">
      <summary>
        <h3>World health &amp; player diagnostics</h3>
      </summary>
      <div className="world-section-body">
        <p className="form-help-text">
          Inspect an active or inactive world while the server is stopped. This
          reads a temporary copy, never repairs or changes a world, and may take
          time or temporary disk space. Results are a point-in-time inspection,
          not a full integrity or achievement check.
        </p>
        <div className="network-fields">
          <label className="form-group">
            <span className="form-label">Diagnostic world</span>
            <select
              className="form-input"
              value={world}
              disabled={blocked}
              onChange={(event) => {
                setWorld(event.target.value);
                setReport(null);
                setError("");
              }}
            >
              {!valid && <option value={world}>{world} (unavailable)</option>}
              {data.worlds.map((entry) => (
                <option key={entry.name} value={entry.name}>
                  {entry.name}
                  {entry.name === data.active ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="action-button secondary"
            disabled={blocked || !valid}
            onClick={scan}
          >
            {busy ? "Inspecting world…" : "Run read-only diagnostics"}
          </button>
        </div>
        {data.running && <p>Stop the Minecraft server to run diagnostics.</p>}
        {busy && (
          <p role="status">Preparing and inspecting a private world copy…</p>
        )}
        {error && (
          <p role="alert" className="message error">
            {error}
          </p>
        )}
        {report && !data.running && valid && report.world === world && (
          <>
            <h4>Diagnostic report: {report.world}</h4>
            <dl>
              <dt>World metadata</dt>
              <dd>
                {report.metadata === "readable" ? "Readable" : "Unavailable"}
              </dd>
              <dt>Database</dt>
              <dd>
                {report.database === "player_records_readable"
                  ? "Player records readable"
                  : "Not verified"}
              </dd>
              <dt>Pack references inspected</dt>
              <dd>{report.pack_references ?? "Unknown"}</dd>
              <dt>Recognized player records</dt>
              <dd>{report.records.length}</dd>
            </dl>
            <h4>Findings</h4>
            {report.findings.length === 0 ? (
              <p>No issues reported by these limited checks.</p>
            ) : (
              <ul>
                {report.findings.map((finding, index) => (
                  <li key={index}>
                    <strong>
                      {finding.severity === "warning" ? "Review" : "Info"}:
                    </strong>{" "}
                    {finding.message}
                  </li>
                ))}
              </ul>
            )}
            {report.omitted_findings > 0 && (
              <p>
                {report.omitted_findings} additional findings omitted by the
                report limit.
              </p>
            )}
            {report.missing_packs?.length > 0 && (
              <MissingPackCopy
                key={report.revision}
                server={server}
                data={data}
                report={report}
                disabled={blocked}
                onCopied={onCopied}
              />
            )}
            <p className="form-help-text">
              Record references are not verified Gamertags. Empty inventories
              and zero XP can be normal. Use Player Recovery separately only
              after confirming identity.
            </p>
            {report.records.map((record) => (
              <PlayerDetails key={record.key} record={record} />
            ))}
          </>
        )}
      </div>
    </details>
  );
}

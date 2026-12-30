import { useState } from "react";
import { callOperation } from "../../api/operations";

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
      {record.supported ? (
        <>
          <p>
            XP level: {record.level ?? "Unknown"} · Progress:{" "}
            {record.progress == null
              ? "Unknown"
              : Math.round(record.progress * 100) + "%"}
          </p>
          <p>
            Position:{" "}
            {record.position?.map((value) => value.toFixed(1)).join(", ") ??
              "Unknown"}{" "}
            · Dimension: {record.dimension ?? "Unknown"} · Health:{" "}
            {record.health ?? "Unknown"}
          </p>
          {[
            ["Inventory", record.inventory],
            ["Armor", record.armor],
            ["Ender chest", record.ender_chest],
          ].map(([title, items]) => (
            <div key={title}>
              <strong>{title}</strong>
              {items?.length ? (
                <ul>
                  {items.map((item, index) => (
                    <li key={index}>
                      {item.name} × {item.count}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No supported items recorded</p>
              )}
            </div>
          ))}
        </>
      ) : (
        <p>Unsupported or incomplete record.</p>
      )}
    </details>
  );
}

export default function WorldHealth({ server, data, disabled }) {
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
    <section className="network-panel">
      <h3>World health &amp; player diagnostics</h3>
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
          <p className="form-help-text">
            Record references are not verified Gamertags. Empty inventories and
            zero XP can be normal. Use Player Recovery separately only after
            confirming identity.
          </p>
          {report.records.map((record) => (
            <PlayerDetails key={record.key} record={record} />
          ))}
        </>
      )}
    </section>
  );
}

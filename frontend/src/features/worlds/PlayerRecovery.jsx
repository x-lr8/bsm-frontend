import { useState } from "react";
import { callOperation } from "../../api/operations";
import { useResourceMutation } from "../../app/resourceQueries";
import { useDialog } from "../../contexts/DialogContext";
import { useToast } from "../../contexts/ToastContext";
import { useOnline } from "../../app/useOnline";
import { queryKeys } from "../../app/queryKeys";

function ItemList({ title, items = [] }) {
  return (
    <div>
      <strong>{title}</strong>
      <ul>
        {items.length ? (
          items.map((item, index) => (
            <li key={index}>
              {item.name} × {item.count}
            </li>
          ))
        ) : (
          <li>None recorded</li>
        )}
      </ul>
    </div>
  );
}

function Record({ record, title }) {
  if (!record) return null;
  return (
    <section className="network-panel">
      <h4>{title}</h4>
      <p>
        <strong>Record:</strong> {record.key}
      </p>
      {!record.supported ? (
        <p>Unsupported player record; recovery unavailable.</p>
      ) : (
        <>
          <dl>
            <dt>XP level</dt>
            <dd>{record.level ?? "Unknown"}</dd>
            <dt>XP progress</dt>
            <dd>
              {record.progress == null
                ? "Unknown"
                : `${Math.round(record.progress * 100)}%`}
            </dd>
            <dt>Position</dt>
            <dd>
              {record.position?.map((value) => value.toFixed(1)).join(", ") ??
                "Unknown"}
            </dd>
            <dt>Dimension</dt>
            <dd>{record.dimension ?? "Unknown"}</dd>
            <dt>Health (inspection only)</dt>
            <dd>{record.health ?? "Unknown"}</dd>
          </dl>
          <div className="network-fields">
            <ItemList title="Inventory" items={record.inventory} />
            <ItemList title="Armor" items={record.armor} />
            <ItemList title="Ender chest" items={record.ender_chest} />
          </div>
        </>
      )}
      {record.kind === "server" && (
        <p>
          Linked identity references:{" "}
          {record.accounts.join(", ") || "None verified"}
        </p>
      )}
    </section>
  );
}

export default function PlayerRecovery({
  server,
  data,
  disabled,
  onRecovered,
}) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(null);
  const [target, setTarget] = useState("");
  const [destination, setDestination] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { confirmAction } = useDialog();
  const { addToast } = useToast();
  const online = useOnline();
  const mutation = useResourceMutation(
    (body, { session, signal }) =>
      callOperation("recover_player_copy", {
        path: { server_name: server },
        body,
        session,
        signal,
      }),
    [["world-settings"], queryKeys.serverProperties(server)],
  );
  const local = preview?.records.find((record) => record.kind === "local");
  const candidates =
    preview?.records.filter((record) => record.kind === "server") ?? [];
  const selected = candidates.find((record) => record.key === target);
  const duplicate =
    Boolean(destination) &&
    (destination.toLowerCase() === data.active.toLowerCase() ||
      data.worlds.some(
        (world) => world.name.toLowerCase() === destination.toLowerCase(),
      ));
  const validName =
    /^[A-Za-z0-9_ -]{1,80}$/.test(destination) &&
    destination.trim() === destination &&
    !duplicate;
  const blocked = disabled || data.running || busy || !online;
  const ready =
    !blocked &&
    preview?.active === data.active &&
    local?.supported &&
    selected?.supported &&
    selected.accounts.length > 0 &&
    validName;

  async function inspect() {
    setBusy(true);
    setError("");
    setPreview(null);
    setTarget("");
    try {
      setPreview(
        await callOperation("preview_player_recovery", {
          path: { server_name: server },
        }),
      );
    } catch (cause) {
      setError(cause.message || "Player inspection failed.");
    } finally {
      setBusy(false);
    }
  }

  async function recover() {
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      if (
        !(await confirmAction(
          `Copy supported gameplay data from the local player to ${selected.key} in a NEW inactive world named ${destination}? Verify this is the intended account. The existing active world, all original player records, and account permissions will remain unchanged. A verified safety backup is required.`,
        ))
      )
        return;
      const result = await mutation.mutateAsync({
        active: preview.active,
        revision: preview.revision,
        target,
        destination,
        confirmed: true,
      });
      if (result.status !== "success")
        throw new Error("Recovery was not confirmed.");
      setPreview(null);
      setTarget("");
      setDestination("");
      addToast(result.message, "success");
      await onRecovered();
    } catch (cause) {
      setError(cause.message || "Player recovery failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h3>Player data recovery</h3>
      <p className="form-help-text">
        Recover a local-world player's inventory, equipment, XP and position
        into an existing linked multiplayer player in a new inactive copy of the
        active world. No automatic account matching or changes to the original
        world.
      </p>
      <button
        type="button"
        className="action-button secondary"
        disabled={busy || !online}
        onClick={() => setOpen(!open)}
      >
        {open ? "Close player recovery" : "Open player recovery"}
      </button>
      {open && (
        <>
          {data.running && (
            <p>
              Stop the Minecraft server before inspecting or recovering players.
            </p>
          )}
          <p>
            Have the intended account join the imported world first, then stop
            the server. Record IDs are not verified Gamertags or XUIDs. If
            several targets look similar, do not guess; identify the correct
            record before continuing.
          </p>
          <button
            type="button"
            className="action-button secondary"
            disabled={blocked}
            onClick={inspect}
          >
            Inspect active world players
          </button>
          {preview && (
            <>
              <p>
                Inspected world: <strong>{preview.active}</strong>
              </p>
              {local ? (
                <Record record={local} title="Local player — recovery source" />
              ) : (
                <p role="alert">No local player record was found.</p>
              )}
              <label className="form-group">
                <span className="form-label">
                  Existing multiplayer destination record
                </span>
                <select
                  className="form-input"
                  value={target}
                  disabled={blocked}
                  onChange={(event) => setTarget(event.target.value)}
                >
                  <option value="">Select a destination record</option>
                  {candidates.map((record) => (
                    <option
                      key={record.key}
                      value={record.key}
                      disabled={!record.supported || !record.accounts.length}
                    >
                      {record.key} — XP {record.level ?? "unknown"},{" "}
                      {record.inventory?.length ?? 0} inventory stacks
                      {!record.accounts.length
                        ? " (no verified identity link)"
                        : ""}
                    </option>
                  ))}
                </select>
              </label>
              {selected && (
                <Record
                  record={selected}
                  title="Destination player — current data"
                />
              )}
              {!candidates.some(
                (record) => record.supported && record.accounts.length,
              ) && (
                <p role="alert">
                  No supported linked server player was found. Have the intended
                  player join first.
                </p>
              )}
              <p>
                Recovery copies supported gameplay fields only. Account
                identity, permissions, game mode, health, unknown metadata and
                world achievement flags are not edited. Other database entries
                are checked before publishing the copy.
              </p>
              <div className="network-fields">
                <label className="form-group">
                  <span className="form-label">Recovery world folder</span>
                  <input
                    className="form-input"
                    value={destination}
                    maxLength={80}
                    disabled={blocked}
                    onChange={(event) => setDestination(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="action-button primary"
                  disabled={!ready}
                  onClick={recover}
                >
                  Create inactive recovery copy
                </button>
              </div>
              {duplicate && (
                <p role="alert" className="message error">
                  A world folder with this name already exists. Choose a
                  different name.
                </p>
              )}
            </>
          )}
          {busy && (
            <p role="status">
              Inspecting, backing up or recovering player data…
            </p>
          )}
          {error && (
            <p role="alert" className="message error">
              {error}
            </p>
          )}
        </>
      )}
    </>
  );
}

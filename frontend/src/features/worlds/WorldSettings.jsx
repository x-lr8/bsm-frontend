import { useState } from "react";
import { Trash2, RotateCcw } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../contexts/AuthContext";
import { useDialog } from "../../contexts/DialogContext";
import { useToast } from "../../contexts/ToastContext";
import { useAccess } from "../../app/useAccess";
import { useOnline } from "../../app/useOnline";
import { getPreferenceIdentity } from "../../app/backendIdentity";
import { useResourceMutation } from "../../app/resourceQueries";
import { queryKeys } from "../../app/queryKeys";
import { callOperation } from "../../api/operations";
import "./WorldSettings.css";
import WorldImport from "./WorldImport";
import PlayerRecovery from "./PlayerRecovery";
import WorldHealth from "./WorldHealth";

function WorldEditor({
  server,
  data,
  query,
  blocked,
  canWrite,
  canTrash,
  canPurge,
  canHealth,
}) {
  const [selection, setSelection] = useState("");
  const [name, setName] = useState("");
  const [flags, setFlags] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { confirmAction } = useDialog();
  const { addToast } = useToast();
  const online = useOnline();
  const disabled =
    blocked ||
    !online ||
    !canWrite ||
    busy ||
    query.isFetching ||
    query.isError ||
    data.running;
  const validActive = data.worlds.some((world) => world.name === data.active);
  const validName =
    /^[a-zA-Z0-9_ -]{1,80}$/.test(name) &&
    name.trim() === name &&
    !data.worlds.some(
      (world) => world.name.toLowerCase() === name.toLowerCase(),
    ) &&
    name.toLowerCase() !== data.active.toLowerCase();
  const changes = Object.fromEntries(
    Object.entries(flags).filter(
      ([key, value]) => value !== (data.experiments?.flags[key] ?? false),
    ),
  );
  const mutation = useResourceMutation(
    (body, { session, signal }) =>
      callOperation("change_world_settings", {
        path: { server_name: server },
        body,
        session,
        signal,
      }),
    [queryKeys.serverProperties(server), ["world-settings"]],
  );
  const trashMutation = useResourceMutation(
    (body, { session, signal }) =>
      callOperation("change_world_trash", {
        path: { server_name: server },
        body,
        session,
        signal,
      }),
    [["world-settings"]],
  );
  const purgeMutation = useResourceMutation(
    (body, { session, signal }) =>
      callOperation("purge_world_trash", {
        path: { server_name: server },
        body,
        session,
        signal,
        timeout: 0,
      }),
    [["world-settings"]],
  );
  const trash = data.trash ?? [];
  const protectedTrash = (world) =>
    world.purgeable === false ||
    world.name.toLowerCase() === data.active.toLowerCase();
  const trashSize = (worlds) =>
    worlds.every((world) => world.size != null)
      ? `${(worlds.reduce((sum, world) => sum + world.size, 0) / 1048576).toFixed(2)} MiB`
      : "Unknown size";
  async function purge(action, worlds) {
    if (disabled || !canPurge || !worlds.length || worlds.some(protectedTrash))
      return;
    setBusy(true);
    setError("");
    try {
      const names = worlds.map((world) => `"${world.name}"`).join(", ");
      const message = `Permanently delete ${names} from World Trash (${trashSize(worlds)} of files)? This cannot be undone. Existing backups will remain untouched. Actual freed space depends on storage snapshots and compression. Continue?`;
      if (!(await confirmAction(message))) return;
      const result = await purgeMutation.mutateAsync({
        action,
        active: data.active,
        entries: worlds.map(({ archive_id, name }) => ({ archive_id, name })),
        confirmed: true,
      });
      if (result.status !== "success")
        throw new Error("Permanent deletion was not confirmed.");
      addToast(result.message, "success");
      await query.refetch();
    } catch (cause) {
      setError(
        cause.message ||
          "Permanent deletion failed. Refresh World Trash before retrying.",
      );
      await query.refetch();
    } finally {
      setBusy(false);
    }
  }
  async function moveTrash(action, world) {
    if (disabled || !canTrash) return;
    setBusy(true);
    setError("");
    try {
      const message =
        action === "archive"
          ? `Move "${world.name}" to World Trash? All world and player files will be retained, and you can restore it later. No disk space is freed.`
          : `Restore "${world.name}" as an inactive world? Existing worlds will not be replaced.`;
      if (!(await confirmAction(message))) return;
      const result = await trashMutation.mutateAsync({
        action,
        active: data.active,
        world_name: world.name,
        confirmed: true,
        ...(action === "restore" ? { archive_id: world.archive_id } : {}),
      });
      if (result.status !== "success")
        throw new Error("World move was not confirmed.");
      setSelection("");
      addToast(result.message, "success");
      await query.refetch();
    } catch (cause) {
      setError(cause.message || "World trash operation failed.");
      await query.refetch();
    } finally {
      setBusy(false);
    }
  }
  async function change(action, worldName, message) {
    if (disabled) return;
    setBusy(true);
    setError("");
    try {
      if (
        !(await confirmAction(
          message +
            " BSM will first create a backup. The server will stay stopped.",
        ))
      )
        return;
      const result = await mutation.mutateAsync({
        action,
        active: data.active,
        world_name: worldName,
        confirmed: true,
        ...(action === "experiments"
          ? { revision: data.experiments.revision, flags: changes }
          : {}),
      });
      if (result.status !== "success")
        throw new Error("World change was not confirmed.");
      setFlags({});
      setSelection("");
      setName("");
      addToast(result.message, "success");
      await query.refetch();
    } catch (cause) {
      setError(cause.message || "World settings change failed.");
      await query.refetch();
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p>
        Active world: <strong>{data.active}</strong>
        {!validActive &&
          " (no valid world directory found; Minecraft may generate a world on next start)"}
      </p>
      {data.running && (
        <p role="status">
          Stop the Minecraft server to change worlds or experiments.
        </p>
      )}
      {blocked && (
        <p role="status">
          Save or discard other property edits before changing worlds.
        </p>
      )}
      <details className="world-subpanel" open>
        <summary>
          <h3>Manage worlds ({data.worlds.length})</h3>
        </summary>
        <div className="world-section-body">
          <div className="table-responsive-wrapper">
            <table className="server-table network-table">
              <thead>
                <tr>
                  <th>World directory</th>
                  <th>Size</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.worlds.map((world) => (
                  <tr key={world.name}>
                    <td>{world.name}</td>
                    <td>{(world.size / 1048576).toFixed(2)} MiB</td>
                    <td>
                      {world.name === data.active ? "Active" : "Inactive"}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Move ${world.name} to World Trash`}
                        title={
                          world.name.toLowerCase() === data.active.toLowerCase()
                            ? "Active world is protected"
                            : "Move to World Trash"
                        }
                        disabled={
                          disabled ||
                          !canTrash ||
                          world.name.toLowerCase() === data.active.toLowerCase()
                        }
                        onClick={() => moveTrash("archive", world)}
                      >
                        <Trash2 size={17} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="network-fields">
            <label className="form-group">
              <span className="form-label">Choose existing world</span>
              <select
                className="form-input"
                value={selection}
                disabled={disabled}
                onChange={(event) => setSelection(event.target.value)}
              >
                <option value="">Select a world</option>
                {data.worlds
                  .filter((world) => world.name !== data.active)
                  .map((world) => (
                    <option key={world.name} value={world.name}>
                      {world.name}
                    </option>
                  ))}
              </select>
            </label>
            <button
              type="button"
              className="action-button secondary"
              disabled={disabled || !selection}
              onClick={() =>
                change(
                  "select",
                  selection,
                  "Switch to the selected existing world? Your current world folder will remain intact.",
                )
              }
            >
              Select existing world
            </button>
          </div>
          <div className="network-fields">
            <label className="form-group">
              <span className="form-label">New world folder name</span>
              <input
                className="form-input"
                value={name}
                disabled={disabled}
                maxLength={80}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="action-button secondary"
              disabled={disabled || !validName}
              onClick={() =>
                change(
                  "create",
                  name,
                  "Create a NEW empty world at next startup? This does not rename or move your current world.",
                )
              }
            >
              Create new world
            </button>
            <button
              type="button"
              className="action-button secondary"
              disabled={disabled || !validName || !validActive}
              onClick={() =>
                change(
                  "rename",
                  name,
                  "Copy the active world to the new folder and select it? This retains the original folder as a recovery copy and requires additional disk space.",
                )
              }
            >
              Safe rename (copy &amp; switch)
            </button>
          </div>
        </div>
      </details>
      {(data.trash ?? []).length > 0 && (
        <details className="world-subpanel">
          <summary>
            <h3>World Trash ({data.trash.length})</h3>
          </summary>
          <div className="world-section-body">
            <p className="form-help-text">
              Removed worlds retain their files and disk space. Restore to the
              world list when needed. This is not a separate backup. Permanent
              deletion cannot be undone. File sizes are logical; snapshots may
              retain storage.
            </p>
            <div className="network-actions">
              <button
                type="button"
                className="action-button danger-button"
                disabled={
                  disabled ||
                  !canPurge ||
                  trash.some(protectedTrash) ||
                  trash.length > 1000
                }
                onClick={() => purge("empty", trash)}
              >
                <Trash2 size={17} /> Empty World Trash
              </button>
              <span>{trashSize(trash)} of files</span>
            </div>
            <div className="table-responsive-wrapper">
              <table className="server-table network-table">
                <thead>
                  <tr>
                    <th>World directory</th>
                    <th>Size</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.trash.map((world) => {
                    const collision =
                      world.name.toLowerCase() === data.active.toLowerCase() ||
                      data.worlds.some(
                        (item) =>
                          item.name.toLowerCase() === world.name.toLowerCase(),
                      );
                    return (
                      <tr key={world.archive_id}>
                        <td>
                          {world.name}
                          {world.restorable === false && (
                            <p>Incomplete world; restore unavailable.</p>
                          )}
                          {protectedTrash(world) && (
                            <p>Protected from permanent deletion.</p>
                          )}
                          {collision && (
                            <p>A world with this name already exists.</p>
                          )}
                        </td>
                        <td>{trashSize([world])}</td>
                        <td>
                          <div className="world-row-actions">
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={`Restore ${world.name}`}
                              title="Restore as inactive"
                              disabled={
                                disabled ||
                                !canTrash ||
                                collision ||
                                world.restorable === false
                              }
                              onClick={() => moveTrash("restore", world)}
                            >
                              <RotateCcw size={17} />
                            </button>
                            <button
                              type="button"
                              className="icon-button danger-button"
                              aria-label={`Permanently delete ${world.name}`}
                              title="Permanently delete"
                              disabled={
                                disabled || !canPurge || protectedTrash(world)
                              }
                              onClick={() => purge("delete", [world])}
                            >
                              <Trash2 size={17} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </details>
      )}
      <WorldImport
        server={server}
        data={data}
        disabled={disabled}
        onImported={() => query.refetch()}
      />
      {canHealth && (
        <WorldHealth
          key={"health:" + data.active + ":" + data.running}
          server={server}
          data={data}
          onCopied={() => query.refetch()}
          disabled={
            blocked || !online || busy || query.isFetching || query.isError
          }
        />
      )}
      <PlayerRecovery
        key={"recovery:" + data.active + ":" + data.running}
        server={server}
        data={data}
        disabled={disabled || !validActive}
        onRecovered={() => query.refetch()}
      />
      <details className="world-subpanel">
        <summary>
          <h3>World experiments</h3>
          {Object.keys(changes).length > 0 && (
            <span className="world-draft-indicator">Unsaved changes</span>
          )}
        </summary>
        <div className="world-section-body">
          <p className="form-help-text">
            Experiments can permanently change world compatibility and
            achievement eligibility. Turning a feature off may not undo its
            effects. Only the selected world is edited; unsupported flags are
            preserved.
          </p>
          {data.experiment_error && <p role="alert">{data.experiment_error}</p>}
          {data.experiments ? (
            <>
              <div className="world-experiment-grid">
                {Object.entries(data.experiments.supported).map(
                  ([key, label]) => (
                    <label className="form-group" key={key}>
                      <span className="form-label">{label}</span>
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={
                          flags[key] ?? data.experiments.flags[key] ?? false
                        }
                        onChange={(event) =>
                          setFlags((prev) => ({
                            ...prev,
                            [key]: event.target.checked,
                          }))
                        }
                      />
                    </label>
                  ),
                )}
              </div>
              <p>
                Experiment history:{" "}
                {data.experiments.flags.experiments_ever_used
                  ? "Previously enabled"
                  : "No recorded experimental use"}
              </p>
              {Object.entries(data.experiments.flags)
                .filter(
                  ([key]) =>
                    !(key in data.experiments.supported) &&
                    ![
                      "experiments_ever_used",
                      "saved_with_toggled_experiments",
                    ].includes(key),
                )
                .map(([key, value]) => (
                  <p key={key}>
                    {key}: {value ? "Enabled" : "Disabled"} (read-only)
                  </p>
                ))}
              <button
                type="button"
                className="action-button primary"
                disabled={disabled || !Object.keys(changes).length}
                onClick={() =>
                  change(
                    "experiments",
                    data.active,
                    "Apply the experimental feature changes to this world? Compatibility and achievements may be affected.",
                  )
                }
              >
                Save experiments
              </button>
            </>
          ) : (
            <p>
              Experiment settings are available when a valid world is selected
              and its server is stopped.
            </p>
          )}
        </div>
      </details>
      {busy && <p role="status">Applying world settings…</p>}
      {error && (
        <p role="alert" className="message error">
          {error}
        </p>
      )}
    </>
  );
}

export default function WorldSettings({ server, blocked }) {
  const { user, sessionGeneration } = useAuth();
  const { can } = useAccess();
  const identity = getPreferenceIdentity(user);
  const enabled = Boolean(
    server &&
    identity &&
    user?.role === "admin" &&
    user.server_access !== "assigned" &&
    can("get_world_settings", server),
  );
  const query = useQuery({
    queryKey: ["world-settings", identity, sessionGeneration, server],
    enabled,
    queryFn: ({ signal }) =>
      callOperation("get_world_settings", {
        path: { server_name: server },
        signal,
      }),
    retry: false,
  });
  if (!enabled) return null;
  const validData =
    query.data &&
    typeof query.data.active === "string" &&
    Array.isArray(query.data.worlds);
  return (
    <details className="world-settings" key={server}>
      <summary>
        <h2>World settings</h2>
        {validData && (
          <span className="world-summary-active">
            Active: {query.data.active}
          </span>
        )}
      </summary>
      <div className="world-section-body">
        <div className="world-toolbar">
          <button
            type="button"
            className="action-button secondary"
            disabled={query.isFetching}
            onClick={() => query.refetch()}
          >
            Refresh worlds
          </button>
        </div>
        <p className="form-help-text">
          Server name is just the advertised name. Level name selects a world
          folder. Use these controls instead of editing level-name directly.
        </p>
        {(query.isError || (query.data && !validData)) && (
          <p role="alert">Could not read world settings. Refresh to retry.</p>
        )}
        {query.isPending && <p role="status">Loading worlds…</p>}
        {validData && (
          <WorldEditor
            key={
              server +
              ":" +
              query.data.active +
              ":" +
              query.data.experiments?.revision
            }
            server={server}
            data={query.data}
            query={query}
            blocked={blocked}
            canWrite={can("change_world_settings", server)}
            canTrash={can("change_world_trash", server)}
            canPurge={can("purge_world_trash", server)}
            canHealth={can("inspect_world_health", server)}
          />
        )}
      </div>
    </details>
  );
}

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { callOperation } from "../../api/operations";
import { useResourceMutation } from "../../app/resourceQueries";
import { useDialog } from "../../contexts/DialogContext";
import { useToast } from "../../contexts/ToastContext";
import { useOnline } from "../../app/useOnline";
import { useAuth } from "../../contexts/AuthContext";
import { getPreferenceIdentity } from "../../app/backendIdentity";
import { queryKeys } from "../../app/queryKeys";

const gameModes = [
  "Survival",
  "Creative",
  "Adventure",
  "Survival spectator",
  "Creative spectator",
  "Default",
  "Spectator",
];
const difficulties = ["Peaceful", "Easy", "Normal", "Hard"];

export default function WorldImport({ server, data, disabled, onImported }) {
  const [open, setOpen] = useState(false);
  const [filename, setFilename] = useState("");
  const [name, setName] = useState("");
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { addToast } = useToast();
  const { confirmAction } = useDialog();
  const online = useOnline();
  const { user, sessionGeneration } = useAuth() ?? {};
  const identity = getPreferenceIdentity(user);
  const library = useQuery({
    queryKey: ["world-import-library", identity, sessionGeneration, server],
    enabled: open && online && Boolean(identity),
    queryFn: ({ signal }) => callOperation("list_available_worlds", { signal }),
    retry: false,
  });
  const mutation = useResourceMutation(
    (body, { session, signal }) =>
      callOperation("import_inactive_world", {
        path: { server_name: server },
        body,
        session,
        signal,
        timeout: 0,
      }),
    [["world-settings"], queryKeys.serverProperties(server)],
  );
  const duplicateName =
    Boolean(name) &&
    (name.toLowerCase() === data.active.toLowerCase() ||
      data.worlds.some(
        (world) => world.name.toLowerCase() === name.toLowerCase(),
      ));
  const validName =
    /^[A-Za-z0-9_ -]{1,80}$/.test(name) &&
    name.trim() === name &&
    !duplicateName;

  async function inspect() {
    setBusy(true);
    setError("");
    setPreview(null);
    try {
      const result = await callOperation("preview_world_archive", {
        path: { server_name: server },
        query: { filename },
        timeout: 0,
      });
      setPreview(result);
    } catch (cause) {
      setError(cause.message || "Archive preview failed.");
    } finally {
      setBusy(false);
    }
  }

  async function install() {
    if (disabled || data.running || !online || !preview || !validName || busy)
      return;
    setBusy(true);
    setError("");
    try {
      if (
        !(await confirmAction(
          "Import this archive into a new INACTIVE world folder? BSM will back up the current world first. No existing world will be replaced or selected.",
        ))
      )
        return;
      const result = await mutation.mutateAsync({
        filename,
        world_name: name,
        active: data.active,
        revision: preview.revision,
        confirmed: true,
      });
      if (result.status !== "success")
        throw new Error("Import was not confirmed.");
      setFilename("");
      setName("");
      setPreview(null);
      addToast(result.message, "success");
      await onImported();
    } catch (cause) {
      if (cause.name === "AbortError" || cause.name === "TimeoutError") {
        setPreview(null);
        setError(
          "The request ended before completion was confirmed. Refresh the world list and check server activity before retrying; the import may have completed.",
        );
        await onImported();
      } else {
        setError(cause.message || "World import failed.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="world-subpanel">
      <h3 className="world-disclosure-heading">
        <button
          type="button"
          className="world-disclosure-toggle"
          aria-expanded={open}
          disabled={!online || busy}
          onClick={() => setOpen(!open)}
        >
          <span>World import</span>
          <span className="world-chevron" aria-hidden="true" />
        </button>
      </h3>
      {open && (
        <div className="world-section-body">
          <p className="form-help-text">
            Upload a .mcworld or Bedrock .zip archive in Content Management,
            then preview it here. Imports create a separate inactive world;
            player data is copied unchanged.
          </p>

          <div className="network-fields">
            <label className="form-group">
              <span className="form-label">World archive</span>
              <select
                className="form-input"
                value={filename}
                disabled={busy || library.isFetching}
                onChange={(event) => {
                  setFilename(event.target.value);
                  setPreview(null);
                  setError("");
                }}
              >
                <option value="">Select archive</option>
                {(library.data?.files ?? []).map((file) => (
                  <option key={file} value={file}>
                    {file}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="action-button secondary"
              disabled={!filename || busy || !online}
              onClick={inspect}
            >
              Preview archive
            </button>
            <button
              type="button"
              className="action-button secondary"
              disabled={busy || !online}
              onClick={() => library.refetch()}
            >
              Refresh archives
            </button>
          </div>
          {library.isError && (
            <p role="alert">Could not read content library.</p>
          )}
          {preview && (
            <>
              <dl>
                <dt>World name</dt>
                <dd>{preview.world_name || "Unknown"}</dd>
                <dt>Game mode</dt>
                <dd>{gameModes[preview.game_mode] ?? "Unknown"}</dd>
                <dt>Difficulty</dt>
                <dd>{difficulties[preview.difficulty] ?? "Unknown"}</dd>
                <dt>Seed</dt>
                <dd>{preview.seed ?? "Unknown"}</dd>
                <dt>Expanded size</dt>
                <dd>
                  {(preview.expanded_size / 1048576).toFixed(2)} MiB (
                  {preview.file_count} files)
                </dd>
                <dt>Pack manifests</dt>
                <dd>
                  {preview.behavior_packs} behavior, {preview.resource_packs}{" "}
                  resource
                </dd>
                <dt>Cheats recorded</dt>
                <dd>
                  {preview.cheats == null
                    ? "Unknown"
                    : preview.cheats
                      ? "Yes"
                      : "No"}
                </dd>
                <dt>Experiment flags</dt>
                <dd>
                  {Object.entries(preview.experiments)
                    .filter(([, enabled]) => enabled)
                    .map(([key]) => key)
                    .join(", ") || "None recorded"}
                </dd>
              </dl>
              <ul>
                {preview.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
              <p>
                Achievement eligibility cannot be guaranteed from archive
                metadata.
              </p>
              <div className="network-fields">
                <label className="form-group">
                  <span className="form-label">Import as world folder</span>
                  <input
                    className="form-input"
                    value={name}
                    maxLength={80}
                    disabled={busy}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="action-button primary"
                  disabled={
                    disabled || data.running || !online || busy || !validName
                  }
                  onClick={install}
                >
                  Import inactive world
                </button>
              </div>
              {duplicateName && (
                <p role="alert" className="message error">
                  A world folder with this name already exists. Choose a
                  different name.
                </p>
              )}
              {data.running && (
                <p>Stop the Minecraft server before importing.</p>
              )}
            </>
          )}
          {busy && (
            <p role="status">
              Processing world archive. Validation, safety backup and extraction
              may take several minutes. Keep this page open.
            </p>
          )}
          {error && (
            <p role="alert" className="message error">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

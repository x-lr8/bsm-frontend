import React, { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUp,
  Download,
  FileText,
  Folder,
  FolderPlus,
  RefreshCw,
  Upload,
  Pencil,
  Trash2,
  FilePlus,
  Move,
  Lock,
} from "lucide-react";
import { Light as SyntaxHighlighter } from "react-syntax-highlighter";
import json from "react-syntax-highlighter/dist/esm/languages/hljs/json";
import properties from "react-syntax-highlighter/dist/esm/languages/hljs/properties";
import atomOneDark from "react-syntax-highlighter/dist/esm/styles/hljs/atom-one-dark";
import { useServer } from "../contexts/ServerContext";
import { useAuth } from "../contexts/AuthContext";
import { useAccess } from "../app/useAccess";
import { useDialog } from "../contexts/DialogContext";
import { useToast } from "../contexts/ToastContext";
import { callOperation } from "../api/operations";
import { triggerBlobDownload } from "../utils/download";
import Modal from "../components/Modal";
import "../styles/file-manager.css";

SyntaxHighlighter.registerLanguage("json", json);
SyntaxHighlighter.registerLanguage("properties", properties);
const join = (folder, name) => (folder ? folder + "/" + name : name);
const parent = (path) => path.split("/").slice(0, -1).join("/");
const sizeLabel = (bytes) =>
  bytes < 1024
    ? bytes + " B"
    : bytes < 1048576
      ? (bytes / 1024).toFixed(1) + " KiB"
      : (bytes / 1048576).toFixed(1) + " MiB";

export default function FileManager() {
  const { selectedServer, selectedServerDisplayName } = useServer();
  const { sessionGeneration } = useAuth();
  return (
    <ServerFiles
      key={`${sessionGeneration}:${selectedServer}`}
      server={selectedServer}
      displayName={selectedServerDisplayName || selectedServer}
    />
  );
}

function ServerFiles({ server, displayName }) {
  const { can, loading: accessLoading } = useAccess();
  const { sessionGeneration } = useAuth();
  const { confirmAction } = useDialog();
  const { addToast } = useToast();
  const [folder, setFolder] = useState("");
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null);
  const [name, setName] = useState("");
  const [editor, setEditor] = useState(null);
  const [preview, setPreview] = useState(false);
  const inputRef = useRef(null);
  const activeRef = useRef(null);
  const mountedRef = useRef(false);
  const allowed = Boolean(server) && can("list_server_files", server);
  const path = { server_name: server };
  const query = useQuery({
    queryKey: ["fork-server-files", sessionGeneration, server, folder],
    queryFn: ({ signal }) =>
      callOperation("list_server_files", {
        path,
        query: { path: folder },
        signal,
      }),
    enabled: allowed,
    refetchInterval: 10000,
    gcTime: 0,
    retry: false,
  });
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeRef.current?.abort();
    };
  }, []);
  const running = query.data?.running !== false;
  const disabled = running || busy || query.isError;
  const entries = (query.data?.entries ?? []).filter((entry) =>
    entry.name.toLowerCase().includes(filter.toLowerCase()),
  );
  const navigate = (next) => {
    setFolder(next);
    setFilter("");
    setError("");
  };

  /** @param {"upload_server_file" | "read_server_file" | "save_server_file" | "download_server_file" | "delete_server_file" | "move_server_file" | "create_server_file"} operation */
  const perform = async (
    operation,
    options = {},
    success = null,
    reload = true,
  ) => {
    if (!mountedRef.current || activeRef.current) return null;
    const controller = new AbortController();
    activeRef.current = controller;
    setBusy(true);
    setError("");
    setProgress("");
    try {
      const result = await callOperation(operation, {
        path,
        timeout: 0,
        signal: controller.signal,
        ...options,
      });
      if (controller.signal.aborted) return null;
      if (success) addToast(success, "success");
      if (reload) await query.refetch();
      return result;
    } catch (err) {
      if (!controller.signal.aborted)
        setError(err.message || "File operation failed.");
      return null;
    } finally {
      if (activeRef.current === controller) {
        activeRef.current = null;
        if (!controller.signal.aborted) {
          setBusy(false);
          setProgress("");
        }
      }
    }
  };
  const uploadFiles = async (files) => {
    if (disabled || !files.length) return;
    for (const file of files) {
      const result = await perform(
        "upload_server_file",
        {
          body: { path: join(folder, file.name), file },
          onUploadProgress: (event) =>
            setProgress(
              event.total
                ? `Uploading ${file.name}: ${Math.round((event.loaded / event.total) * 100)}%`
                : `Uploading ${file.name}`,
            ),
        },
        `Uploaded ${file.name}`,
      );
      if (!result) break;
    }
    if (inputRef.current) inputRef.current.value = "";
  };
  const openEditor = async (entry) => {
    const filePath = join(folder, entry.name);
    const result = await perform(
      "read_server_file",
      { query: { path: filePath } },
      null,
      false,
    );
    if (result) {
      setPreview(false);
      setEditor({ path: filePath, ...result, original: result.content });
    }
  };
  const closeEditor = async () => {
    if (
      editor.content !== editor.original &&
      !(await confirmAction("Discard unsaved changes?"))
    )
      return;
    setEditor(null);
  };
  const saveEditor = async () => {
    const result = await perform(
      "save_server_file",
      {
        body: {
          path: editor.path,
          content: editor.content,
          revision: editor.revision,
        },
      },
      "File saved.",
    );
    if (result) setEditor({ ...editor, ...result, original: result.content });
  };
  const download = async (entry) => {
    const blob = await perform(
      "download_server_file",
      {
        query: { path: join(folder, entry.name) },
        responseType: "blob",
        onDownloadProgress: (event) =>
          setProgress(
            event.total
              ? `Downloading: ${Math.round((event.loaded / event.total) * 100)}%`
              : "Downloading",
          ),
      },
      null,
      false,
    );
    if (blob) triggerBlobDownload(blob, entry.name);
  };
  const remove = async (entry) => {
    if (
      !(await confirmAction(
        `Delete "${entry.name}" permanently? Folders must be empty. Use Backups first if you need a recovery point.`,
      ))
    )
      return;
    await perform(
      "delete_server_file",
      { query: { path: join(folder, entry.name) } },
      "Deleted.",
    );
  };
  const showDialog = (kind, entry = null) => {
    setName(entry ? join(folder, entry.name) : "");
    setDialog({ kind, entry });
  };
  const submit = async (event) => {
    event.preventDefault();
    const result =
      dialog.kind === "move"
        ? await perform(
            "move_server_file",
            {
              body: {
                path: join(folder, dialog.entry.name),
                destination: name,
              },
            },
            "Moved.",
          )
        : await perform(
            "create_server_file",
            {
              body: {
                path: join(folder, name),
                directory: dialog.kind === "folder",
              },
            },
            "Created.",
          );
    if (result) setDialog(null);
  };
  if (!server) return <p>Select a server to manage its files.</p>;
  if (!allowed)
    return (
      <p>
        {accessLoading
          ? "Loading access…"
          : "File Manager requires an administrator account."}
      </p>
    );
  return (
    <section className="file-manager">
      <header className="fm-header">
        <div>
          <h1>File Manager: {displayName}</h1>
          <p>
            Browse server files. Stop the selected server before making changes
            or downloading.
          </p>
        </div>
        <button
          className="action-button"
          disabled={busy}
          onClick={() => query.refetch()}
        >
          <RefreshCw size={17} /> Refresh
        </button>
      </header>
      <div className="fm-bar">
        <nav aria-label="Folder breadcrumb" className="fm-breadcrumb">
          <button
            className="action-button"
            disabled={busy}
            onClick={() => navigate("")}
          >
            Server root
          </button>
          {folder &&
            folder.split("/").map((part, index, all) => (
              <React.Fragment key={all.slice(0, index + 1).join("/")}>
                <span>/</span>
                <button
                  className="action-button"
                  disabled={busy}
                  onClick={() => navigate(all.slice(0, index + 1).join("/"))}
                >
                  {part}
                </button>
              </React.Fragment>
            ))}
        </nav>
        <span className={"fm-status " + (running ? "fm-running" : "")}>
          {running
            ? "Read only / running or unavailable"
            : "Stopped · file changes enabled"}
        </span>
      </div>
      <div className="fm-bar">
        <div className="fm-actions">
          <button
            className="action-button"
            disabled={!folder || busy}
            onClick={() => navigate(parent(folder))}
          >
            <ArrowUp size={16} /> Up
          </button>
          <button
            className="action-button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            <Upload size={16} /> Upload
          </button>
          <input
            aria-label="Choose files to upload"
            ref={inputRef}
            type="file"
            multiple
            hidden
            onChange={(event) =>
              uploadFiles(Array.from(event.target.files || []))
            }
          />
          <button
            className="action-button"
            disabled={disabled}
            onClick={() => showDialog("folder")}
          >
            <FolderPlus size={16} /> New folder
          </button>
          <button
            className="action-button"
            disabled={disabled}
            onClick={() => showDialog("file")}
          >
            <FilePlus size={16} /> New file
          </button>
        </div>
        <input
          className="form-input fm-filter"
          aria-label="Filter current folder"
          placeholder="Filter current folder…"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="fm-error">
          {error}
        </p>
      )}
      {query.isError && (
        <p role="alert" className="fm-error">
          {query.error.message}
        </p>
      )}
      {(busy || progress) && <p role="status">{progress || "Working…"}</p>}
      <div
        className="fm-drop"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          uploadFiles(Array.from(event.dataTransfer.files));
        }}
      >
        <div className="table-responsive-wrapper">
          <table className="server-table fm-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Size</th>
                <th>Modified</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.name}>
                  <td>
                    <button
                      className="fm-name"
                      disabled={busy || entry.protected}
                      onClick={() =>
                        entry.directory
                          ? navigate(join(folder, entry.name))
                          : openEditor(entry)
                      }
                    >
                      {entry.protected ? (
                        <Lock size={16} />
                      ) : entry.directory ? (
                        <Folder size={18} />
                      ) : (
                        <FileText size={17} />
                      )}{" "}
                      {entry.name}
                    </button>
                  </td>
                  <td>{entry.directory ? "—" : sizeLabel(entry.size)}</td>
                  <td>{new Date(entry.modified * 1000).toLocaleString()}</td>
                  <td>
                    {entry.protected ? (
                      <small>Protected</small>
                    ) : (
                      <div className="fm-actions">
                        {!entry.directory && (
                          <>
                            <button
                              aria-label={`Edit ${entry.name}`}
                              title="Open text editor"
                              className="icon-button"
                              disabled={busy || entry.size > 1048576}
                              onClick={() => openEditor(entry)}
                            >
                              <Pencil size={17} />
                            </button>
                            <button
                              aria-label={`Download ${entry.name}`}
                              title="Download"
                              className="icon-button"
                              disabled={disabled}
                              onClick={() => download(entry)}
                            >
                              <Download size={17} />
                            </button>
                          </>
                        )}
                        <button
                          aria-label={`Move ${entry.name}`}
                          title="Rename or move"
                          className="icon-button"
                          disabled={disabled}
                          onClick={() => showDialog("move", entry)}
                        >
                          <Move size={17} />
                        </button>
                        <button
                          aria-label={`Delete ${entry.name}`}
                          title="Delete"
                          className="icon-button"
                          disabled={disabled}
                          onClick={() => remove(entry)}
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {query.isPending ? (
            <p>Loading files…</p>
          ) : (
            !entries.length && <p>No matching files.</p>
          )}
        </div>
        <p className="fm-hint">
          {disabled
            ? "Stop the server to upload files."
            : "Drop files here to upload to this folder (512 MiB per file). Existing files will not be overwritten."}
        </p>
      </div>
      <p className="fm-hint">
        Private keys, executable files, links and world databases are protected.
        Use the existing Backups page for world recovery.
      </p>
      {dialog && (
        <Modal
          title={
            dialog.kind === "move"
              ? "Rename or move"
              : dialog.kind === "folder"
                ? "New folder"
                : "New file"
          }
          onClose={() => setDialog(null)}
          closeDisabled={busy}
        >
          <form onSubmit={submit}>
            <label>
              {dialog.kind === "move"
                ? "Destination path (relative to server root)"
                : "Name"}
              <input
                required
                className="form-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                data-autofocus
              />
            </label>
            {error && (
              <p role="alert" className="fm-error">
                {error}
              </p>
            )}
            <div className="form-actions">
              <button
                type="button"
                className="action-button"
                disabled={busy}
                onClick={() => setDialog(null)}
              >
                Cancel
              </button>
              <button
                className="action-button primary-button"
                disabled={disabled || !name.trim()}
              >
                {dialog.kind === "move" ? "Move" : "Create"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {editor && (
        <Modal
          title={editor.path}
          onClose={closeEditor}
          closeDisabled={busy}
          className="fm-editor"
        >
          <div className="fm-bar">
            <div className="fm-actions">
              <button
                className="action-button"
                aria-pressed={!preview}
                onClick={() => setPreview(false)}
              >
                Edit
              </button>
              <button
                className="action-button"
                aria-pressed={preview}
                onClick={() => setPreview(true)}
              >
                Highlighted preview
              </button>
            </div>
            <span>
              {editor.content !== editor.original
                ? "Unsaved changes"
                : running
                  ? "Read only"
                  : "Saved"}
            </span>
          </div>
          {preview ? (
            <SyntaxHighlighter
              language={
                editor.path.endsWith(".json")
                  ? "json"
                  : editor.path.endsWith(".properties")
                    ? "properties"
                    : "text"
              }
              style={atomOneDark}
              showLineNumbers
            >
              {editor.content}
            </SyntaxHighlighter>
          ) : (
            <textarea
              aria-label="File contents"
              className="form-input fm-text"
              spellCheck={false}
              value={editor.content}
              readOnly={disabled}
              onChange={(event) =>
                setEditor({ ...editor, content: event.target.value })
              }
            />
          )}
          {error && (
            <p role="alert" className="fm-error">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button
              className="action-button"
              disabled={busy}
              onClick={closeEditor}
            >
              Close
            </button>
            <button
              className="action-button primary-button"
              disabled={disabled || editor.content === editor.original}
              onClick={saveEditor}
            >
              Save file
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

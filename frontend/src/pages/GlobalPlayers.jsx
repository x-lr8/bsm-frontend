import { callOperation } from "../api/operations";
import { queryKeys } from "../app/queryKeys";
import QueryStatus from "../components/QueryStatus";
import TaskOutcome from "../components/TaskOutcome";
import { useResourceQuery, useResourceMutation } from "../app/resourceQueries";
import React, { useState } from "react";

import { useToast } from "../contexts/ToastContext";
import { useServer } from "../contexts/ServerContext";
import { useDialog } from "../contexts/DialogContext";
import { RefreshCw, Plus, Scan, Trash2 } from "lucide-react";
import FleetPlayerPresence from "../features/players/FleetPlayerPresence";
const GlobalPlayers = () => {
  const resourceQuery = useResourceQuery("globalPlayers");
  const players = resourceQuery.data ?? [];
  const loading = resourceQuery.isFetching;
  const { servers = [] } = useServer() ?? {};
  const { confirmAction } = useDialog();
  const [friendName, setFriendName] = useState("");
  const [friendServers, setFriendServers] = useState([]);
  const [removeAccess, setRemoveAccess] = useState(true);
  const [directoryFilter, setDirectoryFilter] = useState("");
  const filter = directoryFilter.trim().toLowerCase();
  const filteredPlayers = players.filter((player) =>
    `${player.name} ${player.xuid || "pending"}`.toLowerCase().includes(filter),
  );

  // Add form state
  const [newPlayerString, setNewPlayerString] = useState(""); // Format: Name:XUID

  const { addToast } = useToast();
  const write = useResourceMutation(
    ({ id, options }, { session }) =>
      callOperation(id, { ...options, session }),
    [
      queryKeys.globalPlayers(),
      ...servers.flatMap((server) => [
        queryKeys.access([server.name, "allowlist"]),
        queryKeys.access([server.name, "permissions"]),
      ]),
    ],
  );
  /** @type {typeof callOperation} */
  const writeOperation = (id, ...args) =>
    write.mutateAsync({ id, options: args[0] });
  const scanLoading = write.pendingVariables.some(
    (variables) => variables?.id === "scan_players",
  );
  const addLoading = write.pendingVariables.some(
    (variables) => variables?.id === "add_players",
  );

  const fetchPlayers = async () => {
    const result = await resourceQuery.refetch();
    if (result.error) addToast(result.error.message, "error");
    return result.isSuccess;
  };
  const handleRefresh = async () => {
    const success = await fetchPlayers();
    if (success) {
      addToast("Players list refreshed.", "success");
    }
  };
  const handleScan = async () => {
    try {
      const response = await writeOperation("scan_players");
      if (response && response.status === "success") {
        addToast(response.message || "Scan started.", "success");
      } else if (["partial", "skipped"].includes(response?.status)) {
        addToast(response.message || "Scan incomplete.", "warning");
      } else {
        addToast(response?.message || "Scan failed.", "error");
      }
    } catch (error) {
      addToast(error.message || "Error triggering scan.", "error");
    }
  };
  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newPlayerString) return;

    // Split by comma if multiple
    const inputs = newPlayerString
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s);
    if (inputs.length === 0) return;
    try {
      // payload expects { players: ["Name:XUID", ...] }
      const response = await writeOperation("add_players", {
        body: {
          players: inputs,
        },
      });
      if (response && response.status === "success") {
        addToast(response.message || "Players added/updated.", "success");
        setNewPlayerString("");
      } else if (["partial", "skipped"].includes(response?.status)) {
        addToast(response.message || "Adding players incomplete.", "warning");
      } else {
        addToast(response?.message || "Failed to add players.", "error");
      }
    } catch (error) {
      addToast(error.message || "Error adding players.", "error");
    }
  };
  const handleAddFriend = async (event) => {
    event.preventDefault();
    if (!friendName.trim() || write.isPending) return;
    try {
      const result = await writeOperation("add_friend", {
        body: { name: friendName.trim(), server_names: friendServers },
      });
      if (result.status === "partial") {
        addToast(
          `${result.message} Failed: ${result.failed_servers.join(", ")}`,
          "warning",
        );
      } else {
        addToast(result.message || "Friend added.", "success");
        setFriendName("");
        setFriendServers([]);
      }
    } catch (error) {
      addToast(error.message || "Could not add friend.", "error");
    }
  };

  const handleDeleteFriend = async (player) => {
    const scope = removeAccess
      ? "Remove their allowlist and explicit permission entries from all installed servers as well?"
      : "Their existing server access will remain.";
    if (
      !(await confirmAction(
        `Delete ${player.name} from the global player directory? ${scope} Bans and world data are preserved. Historical log scans will not restore a known XUID; a new connection can register them again.`,
      ))
    )
      return;
    try {
      const result = await writeOperation("delete_friend", {
        body: {
          name: player.name,
          xuid: player.xuid,
          remove_access: removeAccess,
        },
      });
      if (result.status === "partial") {
        addToast(
          `${result.message} Failed: ${result.failed_servers.join(", ")}`,
          "warning",
        );
      } else {
        addToast(result.message || "Player deleted.", "success");
      }
    } catch (error) {
      addToast(error.message || "Could not delete player.", "error");
    }
  };

  return (
    <div className="container">
      <QueryStatus query={resourceQuery} />
      <TaskOutcome result={write.data} error={write.error?.data?.error} />
      <div className="header">
        <h1>Global Player Database</h1>
        <div
          style={{
            display: "flex",
            gap: "calc(10px * var(--bsm-spacing-scale))",
          }}
        >
          <button
            className="action-button secondary"
            onClick={handleScan}
            disabled={scanLoading}
            title="Scan server logs for players"
            type="button"
            aria-label="Scan server logs for players"
          >
            <Scan
              size={16}
              style={{
                marginRight: "calc(5px * var(--bsm-spacing-scale))",
              }}
              className={scanLoading ? "spin" : ""}
            />
            {scanLoading ? "Scanning..." : "Scan Logs"}
          </button>
          <button
            className="action-button secondary"
            onClick={handleRefresh}
            disabled={loading}
            type="button"
          >
            <RefreshCw
              size={16}
              style={{
                marginRight: "calc(5px * var(--bsm-spacing-scale))",
              }}
              className={loading ? "spin" : ""}
            />{" "}
            Refresh
          </button>
        </div>
      </div>

      <div
        style={{
          background: "var(--input-background-color)",
          padding: "calc(20px * var(--bsm-spacing-scale))",
          borderRadius: "5px",
          border: "1px solid var(--border-color)",
        }}
      >
        <p
          style={{
            marginBottom: "calc(20px * var(--bsm-spacing-scale))",
            color: "var(--text-color-secondary)",
          }}
        >
          Player records shared across servers. Add players here for access
          management.
        </p>

        <form className="form-group" onSubmit={handleAddFriend}>
          <h2>Add Friend</h2>
          <label className="form-label" htmlFor="friend-gamertag">
            Xbox gamertag
          </label>
          <input
            id="friend-gamertag"
            className="form-input"
            value={friendName}
            onChange={(event) => setFriendName(event.target.value)}
            placeholder="Enter your friend's gamertag"
            maxLength={80}
            required
          />
          <fieldset>
            <legend>Allow access to these servers (optional)</legend>
            {servers.map((server) => (
              <label key={server.name} style={{ display: "block" }}>
                <input
                  type="checkbox"
                  checked={friendServers.includes(server.name)}
                  onChange={(event) =>
                    setFriendServers((previous) =>
                      event.target.checked
                        ? [...previous, server.name]
                        : previous.filter((name) => name !== server.name),
                    )
                  }
                />{" "}
                {server.display_name || server.name}
              </label>
            ))}
          </fieldset>
          <p>
            The XUID is learned automatically when your friend first connects.
            No online lookup service is used.
          </p>
          <button
            type="submit"
            className="action-button"
            disabled={write.isPending || !friendName.trim()}
          >
            <Plus size={16} /> Add Friend
          </button>
        </form>
        <details>
          <summary>Advanced: manually enter an XUID</summary>
          {/* Add Form */}
          <form
            onSubmit={handleAdd}
            className="form-group"
            style={{
              display: "flex",
              gap: "calc(10px * var(--bsm-spacing-scale))",
              alignItems: "flex-end",
              marginBottom: "calc(20px * var(--bsm-spacing-scale))",
              background: "var(--bsm-surface-raised)",
              padding: "calc(15px * var(--bsm-spacing-scale))",
              borderRadius: "5px",
            }}
          >
            <div
              style={{
                flexGrow: 1,
              }}
            >
              <label
                className="form-label"
                style={{
                  display: "block",
                  marginBottom: "calc(5px * var(--bsm-spacing-scale))",
                }}
                htmlFor="globalplayers-field-1"
              >
                Add Players (Format: <code>Gamertag:XUID</code>)
              </label>
              <input
                type="text"
                className="form-input"
                value={newPlayerString}
                onChange={(e) => setNewPlayerString(e.target.value)}
                placeholder="e.g. Steve:123456789, Alex:987654321"
                style={{
                  width: "100%",
                }}
                id="globalplayers-field-1"
              />
            </div>
            <button
              type="submit"
              className="action-button"
              disabled={addLoading || !newPlayerString}
            >
              <Plus
                size={16}
                style={{
                  marginRight: "calc(5px * var(--bsm-spacing-scale))",
                }}
              />{" "}
              Add / Update
            </button>
          </form>
        </details>

        <label style={{ display: "block", marginBottom: "10px" }}>
          <input
            type="checkbox"
            checked={removeAccess}
            onChange={(event) => setRemoveAccess(event.target.checked)}
          />{" "}
          Also remove deleted friends from all installed server allowlists and
          permissions
        </label>
        <p>
          Restart running servers after revoking access. Existing bans and world
          data are not deleted.
        </p>
        <label className="form-group">
          <span className="form-label">Search player directory</span>
          <input
            className="form-input"
            value={directoryFilter}
            onChange={(e) => setDirectoryFilter(e.target.value)}
            placeholder="Gamertag, XUID or pending"
          />
        </label>
        {/* List */}
        {loading ? (
          <div
            className="loader-container"
            style={{
              textAlign: "center",
              padding: "calc(40px * var(--bsm-spacing-scale))",
            }}
          >
            <div className="spinner"></div>
            <p role="status">Loading players…</p>
          </div>
        ) : (
          <div className="table-responsive-wrapper">
            <table
              className="server-table"
              style={{
                width: "100%",
              }}
            >
              <thead>
                <tr>
                  <th>Gamertag</th>
                  <th>XUID</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPlayers.length > 0 ? (
                  filteredPlayers.map((p) => (
                    <tr key={p.xuid || p.name}>
                      <td
                        style={{
                          fontWeight: "bold",
                        }}
                      >
                        {p.name}
                      </td>
                      <td className="mono-text">
                        {p.xuid || "Pending first connection"}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="action-button secondary"
                          aria-label={`Delete ${p.name}`}
                          disabled={write.isPending}
                          onClick={() => handleDeleteFriend(p)}
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr className="no-servers-row">
                    <td
                      colSpan={3}
                      className="no-servers"
                      style={{
                        textAlign: "center",
                        padding: "calc(30px * var(--bsm-spacing-scale))",
                        fontStyle: "italic",
                        color: "var(--text-color-secondary)",
                      }}
                    >
                      {filter
                        ? "No matching players."
                        : "No players found in database. Scan logs or add manually."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <FleetPlayerPresence />
    </div>
  );
};
export default GlobalPlayers;

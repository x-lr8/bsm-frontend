import { useState } from "react";
import { useServer } from "../../contexts/ServerContext";
import { useOnline } from "../../app/useOnline";
import "../../pages/NetworkPorts.css";

export default function FleetPlayerPresence() {
  const fleet = useServer() ?? {};
  const {
    servers = [],
    loading,
    error,
    offlineSnapshot,
    refreshServers,
  } = fleet;
  const online = useOnline();
  const [filter, setFilter] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState(false);
  const available =
    online &&
    !offlineSnapshot &&
    !loading &&
    !refreshing &&
    !error &&
    !refreshError;
  const needle = filter.trim().toLowerCase();
  const rows = servers.flatMap((server) => {
    const label = server.display_name || server.name;
    const running = server.status === "RUNNING";
    const known =
      running &&
      server.players_available === true &&
      Array.isArray(server.players);
    const players = known ? server.players : [];
    const serverMatches = `${label} ${server.name}`
      .toLowerCase()
      .includes(needle);
    const matches = serverMatches
      ? players
      : players.filter((player) =>
          `${player.name ?? ""} ${player.xuid ?? ""}`
            .toLowerCase()
            .includes(needle),
        );
    if (needle && !serverMatches && matches.length === 0) return [];
    const state = !running
      ? server.status === "STOPPED" || server.status === "INSTALLED"
        ? "Not running"
        : "Presence unavailable"
      : known
        ? `${players.length} observed online`
        : "Presence unavailable";
    return [{ server, label, known, matches, state }];
  });
  async function refresh() {
    setRefreshing(true);
    setRefreshError(false);
    try {
      if (!(await refreshServers())) setRefreshError(true);
    } catch {
      setRefreshError(true);
    } finally {
      setRefreshing(false);
    }
  }
  return (
    <section className="network-panel">
      <h2>Fleet player presence</h2>
      <p className="form-help-text">
        Current observed presence from the shared server fleet, not a session
        history or proof of account ownership. Only servers visible to your
        account are included.
      </p>
      <div className="network-actions">
        <label className="form-group">
          <span className="form-label">Filter online players or servers</span>
          <input
            className="form-input"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Gamertag, XUID or server"
          />
        </label>
        <button
          type="button"
          className="action-button secondary"
          disabled={!online || refreshing || !refreshServers}
          onClick={refresh}
        >
          {refreshing ? "Refreshing presence…" : "Refresh presence"}
        </button>
      </div>
      {!available ? (
        <p role="status">
          {loading || refreshing
            ? "Loading fleet presence…"
            : "Current player presence is unavailable. Refresh when connected."}
        </p>
      ) : servers.length === 0 ? (
        <p>No servers visible.</p>
      ) : rows.length === 0 ? (
        <p>
          No matching observed players or servers. Unavailable presence may be
          incomplete.
        </p>
      ) : (
        <div className="table-responsive-wrapper">
          <table className="server-table">
            <thead>
              <tr>
                <th>Server</th>
                <th>Presence</th>
                <th>Players</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ server, label, known, matches, state }) => {
                return (
                  <tr key={server.name}>
                    <td>
                      {label}
                      {label !== server.name && (
                        <div className="form-help-text">{server.name}</div>
                      )}
                    </td>
                    <td>{state}</td>
                    <td>
                      {matches.length ? (
                        <ul>
                          {matches.map((player, index) => (
                            <li key={index}>
                              {player.name}
                              {player.xuid && (
                                <span className="form-help-text">
                                  {" "}
                                  · XUID {player.xuid}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : known ? (
                        "None observed"
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

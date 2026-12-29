import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { callOperation } from "../api/operations";
import { useAccess } from "../app/useAccess";
import { getPreferenceIdentity } from "../app/backendIdentity";
import { useResourceMutation } from "../app/resourceQueries";
import { queryKeys } from "../app/queryKeys";
import { useEditableDraft } from "../app/useEditableDraft";
import { draftRegistry } from "../app/draftRegistry";
import { useOnline } from "../app/useOnline";
import { useAuth } from "../contexts/AuthContext";
import { useDialog } from "../contexts/DialogContext";
import { useToast } from "../contexts/ToastContext";
import QueryStatus from "../components/QueryStatus";
import DraftConflictNotice from "../components/DraftConflictNotice";
import DeploymentPlan from "../features/network/DeploymentPlan";
import { readPlan, PLAN_QUERY_KEY } from "../features/network/networkPlanApi";
import {
  changedNetworkProperties,
  composeMapping,
  networkProperties,
  portConflicts,
  suggestPair,
  EMPTY_PLAN,
  poolSlots,
  slotForProperties,
  slotOccupants,
  unverifiableFleet,
  suggestSlot,
  applySlot,
  deploymentIssues,
  simpleUdpMapping,
} from "../features/network/networkPorts";
import "./NetworkPorts.css";

const EMPTY = {};
const FLEET_KEY = ["network-port-fleet"];

// Only store network fields; never cache unrelated property values here.
async function readFleet(options) {
  const result = await callOperation("list_servers", options);
  if (result?.status !== "success" || !Array.isArray(result.servers))
    throw new Error("Could not read the managed server list.");
  const rows = [];
  for (let offset = 0; offset < result.servers.length; offset += 4) {
    const batch = result.servers.slice(offset, offset + 4);
    rows.push(
      ...(await Promise.all(
        batch.map(async (server) => {
          const { name, display_name, status } = server;
          try {
            const response = await callOperation("get_properties", {
              path: { server_name: name },
              ...options,
            });
            if (
              response?.status !== "success" ||
              !response.properties ||
              typeof response.properties !== "object" ||
              Array.isArray(response.properties)
            )
              throw new Error("Invalid properties response.");
            return {
              name,
              display_name,
              status,
              properties: networkProperties(response.properties),
            };
          } catch (error) {
            if (options.signal?.aborted) throw error;
            return { name, display_name, status, properties: null };
          }
        }),
      )),
    );
  }
  return rows;
}

function NetworkEditor({
  row,
  rows,
  query,
  canWrite,
  planQuery,
  busy,
  setBusy,
}) {
  const { confirmAction } = useDialog();
  const { addToast } = useToast();
  const online = useOnline();
  const draft = useEditableDraft(
    `network-ports:${row.name}`,
    row.properties ?? undefined,
    EMPTY,
  );
  const properties = draft.value;
  const [host4, setHost4] = useState("");
  const [host6, setHost6] = useState("");
  const [hostname, setHostname] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const plan = planQuery.data ?? EMPTY_PLAN;
  const slots = poolSlots(plan);
  const slot = slotForProperties(slots, properties);
  const poolActive = slots.length > 0;
  const planReady =
    planQuery.isSuccess && !planQuery.isFetching && !planQuery.isError;
  const stopped = ["stopped", "installed", "updated"].includes(
    row.status.toLowerCase(),
  );
  const disabled =
    !canWrite ||
    !planReady ||
    busy ||
    !online ||
    !stopped ||
    saving ||
    !row.properties ||
    query.isError ||
    query.isFetching;
  const issues = [
    ...portConflicts(rows, row.name, properties),
    ...deploymentIssues(slots, properties),
  ];
  const recommendedSlot = poolActive
    ? suggestSlot(slots, rows, row.name)
    : null;
  const pair = poolActive
    ? recommendedSlot && [recommendedSlot.ipv4, recommendedSlot.ipv6]
    : suggestPair(rows, row.name);
  const simple = simpleUdpMapping(properties["server-udp-ports"]);
  const inferredHost4 =
    simple && simple.internal === Number(properties["server-port"] ?? 19132)
      ? String(simple.host)
      : (properties["server-port"] ?? "19132");
  const effectiveHost4 = poolActive
    ? String(slot?.host4 ?? "")
    : host4 || inferredHost4;
  const effectiveHost6 = poolActive
    ? String(slot?.host6 ?? "")
    : host6 || properties["server-portv6"] || "19133";
  const effectiveHostname = plan.hostname || hostname;
  const mapping =
    row.properties && planReady
      ? composeMapping(properties, effectiveHost4, effectiveHost6)
      : null;
  const apply = (chosen) =>
    draft.setValue((previous) => applySlot(previous, chosen));
  const validPeers = !unverifiableFleet(rows, row.name);
  const set = (key, value) =>
    draft.setValue((previous) => ({ ...previous, [key]: value }));

  const mutation = useResourceMutation(
    async (
      { baseline, submitted, savedPlan },
      { session, signal, assertCurrent },
    ) => {
      const [latest, latestPlan] = await Promise.all([
        readFleet({ session, signal }),
        readPlan({ session, signal }),
      ]);
      if (JSON.stringify(latestPlan) !== JSON.stringify(savedPlan))
        throw new Error(
          "Deployment plan changed since loading. Refresh and review the slot before saving.",
        );
      assertCurrent();
      const target = latest.find((item) => item.name === row.name);
      if (
        !target?.properties ||
        !["stopped", "installed", "updated"].includes(
          target.status.toLowerCase(),
        )
      )
        throw new Error(
          "The server must be stopped before saving network settings.",
        );
      if (JSON.stringify(target.properties) !== JSON.stringify(baseline))
        throw new Error(
          "Network settings changed since loading. Refresh and reapply your changes.",
        );
      const conflicts = [
        ...portConflicts(latest, row.name, submitted),
        ...deploymentIssues(poolSlots(latestPlan), submitted),
      ];
      if (conflicts.length) throw new Error(conflicts.join(" "));
      await callOperation("set_properties", {
        path: { server_name: row.name },
        body: { properties: changedNetworkProperties(baseline, submitted) },
        session,
        signal,
      });
    },
    [
      FLEET_KEY,
      queryKeys.serverProperties(row.name),
      queryKeys.serverRawProperties(row.name),
    ],
  );
  const save = async (event) => {
    event.preventDefault();
    if (disabled || draft.conflicted || !draft.dirty || issues.length || saving)
      return;
    setSaving(true);
    setBusy(true);
    setError("");
    try {
      if (
        !(await confirmAction(
          `Save network properties for ${row.display_name || row.name}? No restart is requested. Review Docker, NAT and any NetherNet UDP mappings before starting.`,
        ))
      )
        return;
      await mutation.mutateAsync({
        baseline: JSON.parse(draft.savedSnapshot),
        submitted: properties,
        savedPlan: plan,
      });
      draft.markSaved(properties);
      addToast(
        "Network properties saved. Review mappings before starting.",
        "success",
      );
    } catch (cause) {
      setError(cause.message || "Could not save network settings.");
      await Promise.all([query.refetch(), planQuery.refetch()]);
    } finally {
      setSaving(false);
      setBusy(false);
    }
  };
  const portInput = (key, label, fallback) => (
    <label className="form-group">
      <span className="form-label">{label}</span>
      <input
        className="form-input"
        inputMode="numeric"
        value={properties[key] ?? fallback}
        onChange={(event) => set(key, event.target.value)}
        disabled={disabled}
      />
      {!Object.hasOwn(properties, key) && (
        <small>Assumed default; not configured.</small>
      )}
    </label>
  );
  return (
    <section className="network-panel">
      <h2>Configure {row.display_name || row.name}</h2>
      {!stopped && (
        <p role="status">
          Stop this server before changing network properties.
        </p>
      )}
      {!canWrite && <p role="status">Read-only access.</p>}
      {!row.properties && <p role="alert">Network properties unavailable.</p>}
      {!planReady && (
        <p role="status">
          Load the saved deployment plan before editing network settings.
        </p>
      )}
      <DraftConflictNotice draft={draft} />
      <form onSubmit={save}>
        {poolActive && (
          <label className="form-group">
            <span className="form-label">Choose declared port slot</span>
            <select
              className="form-input"
              value={slot ? String(slot.ipv4) : ""}
              disabled={disabled || !validPeers}
              onChange={(event) => {
                const chosen = slots.find(
                  (item) => String(item.ipv4) === event.target.value,
                );
                if (chosen) apply(chosen);
              }}
            >
              <option value="" disabled>
                Select a declared slot
              </option>
              {slots.map((item, index) => {
                const occupants = slotOccupants(item, rows, row.name);
                return (
                  <option
                    key={item.ipv4}
                    value={String(item.ipv4)}
                    disabled={occupants.length > 0}
                  >
                    Slot {index + 1}: {item.ipv4}/{item.ipv6} → {item.host4}/
                    {item.host6}
                    {occupants.length ? " (reserved)" : ""}
                  </option>
                );
              })}
            </select>
          </label>
        )}
        <div className="network-fields">
          {portInput("server-port", "IPv4 server port", "19132")}
          {portInput("server-portv6", "IPv6 server port", "19133")}
          <label className="form-group">
            <span className="form-label">LAN visibility</span>
            <select
              className="form-input"
              value={properties["enable-lan-visibility"] ?? ""}
              disabled={disabled}
              onChange={(event) =>
                set("enable-lan-visibility", event.target.value)
              }
            >
              <option value="" disabled>
                Not configured (assume enabled)
              </option>
              <option value="true">Enabled</option>
              <option value="false">Disabled</option>
            </select>
          </label>
          <label className="form-group">
            <span className="form-label">Transport</span>
            <select
              className="form-input"
              value={properties.transport ?? ""}
              disabled={disabled}
              onChange={(event) => set("transport", event.target.value)}
            >
              <option value="" disabled>
                Not configured
              </option>
              <option value="raknet">RakNet</option>
              <option value="nethernet">NetherNet</option>
              {properties.transport &&
                !["raknet", "nethernet"].includes(properties.transport) && (
                  <option value={properties.transport}>
                    {properties.transport}
                  </option>
                )}
            </select>
          </label>
          {[
            ["server-ip", "Bind IP (server-ip)"],
            ["server-public-ip", "Public IP (server-public-ip)"],
            ["server-udp-ports", "UDP mapping (server-udp-ports)"],
          ].map(([key, label]) => (
            <label className="form-group" key={key}>
              <span className="form-label">{label}</span>
              <input
                className="form-input"
                disabled={disabled}
                value={properties[key] ?? ""}
                placeholder="Not configured"
                onChange={(event) => set(key, event.target.value)}
              />
            </label>
          ))}
        </div>
        <p className="form-help-text">
          Choosing a declared slot updates a simple numeric NetherNet UDP
          mapping (external:internal) or fills an empty mapping. Other formats
          are preserved. LAN visibility may reserve the default ports even with
          custom ports.
        </p>
        {properties.transport === "nethernet" &&
          properties["server-udp-ports"]?.trim() &&
          !simple && (
            <p role="status" className="message warning">
              Custom UDP mapping: verify it manually. This format is not
              automatically rewritten.
            </p>
          )}
        {poolActive &&
          slot &&
          properties.transport === "nethernet" &&
          (!properties["server-udp-ports"]?.trim() || simple) && (
            <button
              type="button"
              className="action-button secondary"
              disabled={disabled}
              onClick={() =>
                set("server-udp-ports", `${slot.host4}:${slot.ipv4}`)
              }
            >
              Use declared UDP mapping
            </button>
          )}
        {issues.length > 0 && (
          <ul className="message warning">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="message error">
            {error}
          </p>
        )}
        <div className="network-actions">
          <button
            type="button"
            className="action-button secondary"
            disabled={disabled || !pair}
            onClick={() => {
              if (recommendedSlot) apply(recommendedSlot);
              else
                draft.setValue((previous) => ({
                  ...previous,
                  "server-port": String(pair[0]),
                  "server-portv6": String(pair[1]),
                  "enable-lan-visibility": "false",
                }));
            }}
          >
            {pair
              ? `Suggest ${pair.join(" / ")} (LAN off)`
              : "No verified free pair"}
          </button>
          <button
            type="button"
            className="action-button secondary"
            disabled={saving || busy}
            onClick={() =>
              draft.refresh(async () => {
                const result = await query.refetch();
                return {
                  ...result,
                  data:
                    result.data?.find((item) => item.name === row.name)
                      ?.properties ?? EMPTY,
                };
              })
            }
          >
            Refresh
          </button>
          <button
            type="submit"
            className="action-button primary"
            disabled={
              disabled || !draft.dirty || draft.conflicted || issues.length > 0
            }
          >
            {saving ? "Saving…" : "Save network settings"}
          </button>
        </div>
      </form>
      <h3>Docker and connection plan</h3>
      <p className="form-help-text">
        Preview only.{" "}
        {poolActive
          ? "Host ports are taken from the saved deployment pool."
          : "Enter external host ports if they differ from the container ports."}{" "}
        Port availability, firewall/NAT, and actual reachability are not
        checked.
      </p>
      <div className="network-fields">
        <label className="form-group">
          <span className="form-label">Host IPv4 port</span>
          <input
            className="form-input"
            inputMode="numeric"
            readOnly={poolActive}
            value={poolActive ? effectiveHost4 : host4}
            placeholder={effectiveHost4}
            onChange={(event) => setHost4(event.target.value)}
          />
        </label>
        <label className="form-group">
          <span className="form-label">Host IPv6 port</span>
          <input
            className="form-input"
            inputMode="numeric"
            readOnly={poolActive}
            value={poolActive ? effectiveHost6 : host6}
            placeholder={effectiveHost6}
            onChange={(event) => setHost6(event.target.value)}
          />
        </label>
        <label className="form-group">
          <span className="form-label">Connection hostname (optional)</span>
          <input
            className="form-input"
            readOnly={Boolean(plan.hostname)}
            value={effectiveHostname}
            placeholder="games.example.com"
            onChange={(event) => setHostname(event.target.value)}
          />
        </label>
      </div>
      {!row.properties ? (
        <p>Load the server properties to generate a mapping.</p>
      ) : poolActive && !slot ? (
        <p role="alert">Select a declared port slot to generate a mapping.</p>
      ) : mapping ? (
        <>
          <textarea
            className="form-input network-mapping"
            aria-label="Docker Compose port mappings"
            readOnly
            rows={4}
            value={mapping}
            onFocus={(event) => event.target.select()}
          />
          {effectiveHostname.trim() && (
            <p>
              Client connection:{" "}
              <strong>
                {effectiveHostname.trim()}:{effectiveHost4}
              </strong>
            </p>
          )}
          {effectiveHostname.trim() && (
            <label className="form-group">
              <span className="form-label">
                Shareable connection details (preview)
              </span>
              <textarea
                className="form-input network-mapping"
                readOnly
                rows={3}
                value={`${row.display_name || row.name}\nServer address: ${effectiveHostname.trim()}\nPort: ${effectiveHost4}`}
                onFocus={(event) => event.target.select()}
              />
            </label>
          )}
          <p className="form-help-text">
            For a typical Docker bridge deployment, publish the shown host ports
            and configure matching router forwarding for remote players if
            needed. Do not expose the BSM web interface. Review existing
            bindings before applying.
          </p>
        </>
      ) : (
        <p role="alert">
          Enter two different valid host ports and server ports (1–65535).
        </p>
      )}
    </section>
  );
}

export default function NetworkPorts() {
  const { user, sessionGeneration } = useAuth();
  const { can, loading } = useAccess();
  const { confirmAction } = useDialog();
  const identity = getPreferenceIdentity(user);
  const allowed =
    user?.role === "admin" &&
    user.server_access !== "assigned" &&
    can("list_servers") &&
    can("get_properties");
  const query = useQuery({
    queryKey: [...FLEET_KEY, { identity, generation: sessionGeneration ?? 0 }],
    enabled: Boolean(allowed && identity),
    queryFn: ({ signal }) => readFleet({ signal }),
    retry: false,
  });
  const planQuery = useQuery({
    queryKey: [
      ...PLAN_QUERY_KEY,
      { identity, generation: sessionGeneration ?? 0 },
    ],
    enabled: Boolean(allowed && identity && can("get_settings")),
    queryFn: ({ signal }) => readPlan({ signal }),
    retry: false,
  });
  const [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState(null);
  const rows = useMemo(() => query.data ?? [], [query.data]);
  const row = rows.find((item) => item.name === selection) ?? rows[0];
  const select = async (name) => {
    if (busy || name === row?.name) return;
    if (
      draftRegistry.dirty() &&
      !(await confirmAction(
        "Switch network editor? Unsaved edits to the current server will be discarded.",
      ))
    )
      return;
    setSelection(name);
  };
  if (loading) return <p role="status">Loading permissions…</p>;
  if (!allowed)
    return (
      <div className="container">
        <h1>Network &amp; Ports</h1>
        <p role="alert">
          Fleet-wide administrator access is required to review all registered
          servers.
        </p>
      </div>
    );
  return (
    <div className="container network-page">
      <div className="network-heading">
        <div>
          <h1>Network &amp; Ports</h1>
        </div>
        <button
          className="action-button secondary"
          disabled={query.isFetching || busy}
          onClick={() => {
            void query.refetch();
            if (can("get_settings")) void planQuery.refetch();
          }}
        >
          Refresh fleet
        </button>
      </div>
      <QueryStatus query={query} />
      {can("get_settings") ? (
        <DeploymentPlan
          query={planQuery}
          rows={rows}
          fleetReady={query.isSuccess && !query.isFetching && !query.isError}
          canWrite={can("set_setting")}
          busy={busy}
          setBusy={setBusy}
        />
      ) : (
        <p role="status">
          Global settings read permission is required to validate the deployment
          plan; network editing is disabled.
        </p>
      )}
      <p className="form-help-text">
        Overlaps are based on saved server properties, including stopped
        servers. Host sockets and firewall rules are not inspected.
      </p>
      {query.isPending ? (
        <p role="status">Loading network properties…</p>
      ) : (
        <>
          {rows.length === 0 ? (
            <p>No managed servers found.</p>
          ) : (
            <div className="table-responsive-wrapper">
              <table className="server-table network-table">
                <thead>
                  <tr>
                    <th>Server</th>
                    <th>Status</th>
                    <th>IPv4</th>
                    <th>IPv6</th>
                    <th>LAN</th>
                    <th>Transport</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((item) => {
                    const p = item.properties;
                    const issues = p
                      ? [
                          ...portConflicts(rows, item.name, p),
                          ...deploymentIssues(
                            poolSlots(planQuery.data ?? EMPTY_PLAN),
                            p,
                          ),
                        ]
                      : ["Properties unavailable"];
                    return (
                      <tr key={item.name}>
                        <td>
                          <button
                            className="action-button secondary"
                            disabled={busy}
                            onClick={() => select(item.name)}
                            aria-pressed={row?.name === item.name}
                          >
                            {item.display_name || item.name}
                          </button>
                        </td>
                        <td>{item.status}</td>
                        <td>
                          {p ? (p["server-port"] ?? "19132 (default)") : "—"}
                        </td>
                        <td>
                          {p ? (p["server-portv6"] ?? "19133 (default)") : "—"}
                        </td>
                        <td>
                          {p
                            ? (p["enable-lan-visibility"] ?? "Assumed on")
                            : "—"}
                        </td>
                        <td>{p?.transport ?? "—"}</td>
                        <td>
                          {issues.length
                            ? issues.join(" ")
                            : "No configured overlap"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {row && (
            <NetworkEditor
              key={`${identity}:${row.name}`}
              row={row}
              rows={rows}
              query={query}
              canWrite={can("set_properties", row.name)}
              planQuery={planQuery}
              busy={busy}
              setBusy={setBusy}
            />
          )}
        </>
      )}
    </div>
  );
}

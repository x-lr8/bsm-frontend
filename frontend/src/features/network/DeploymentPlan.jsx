import { useState } from "react";
import { callOperation } from "../../api/operations";
import { useResourceMutation } from "../../app/resourceQueries";
import { useEditableDraft } from "../../app/useEditableDraft";
import { useOnline } from "../../app/useOnline";
import { queryKeys } from "../../app/queryKeys";
import { useDialog } from "../../contexts/DialogContext";
import { useToast } from "../../contexts/ToastContext";
import DraftConflictNotice from "../../components/DraftConflictNotice";
import QueryStatus from "../../components/QueryStatus";
import {
  EMPTY_PLAN,
  PLAN_KEY,
  MAX_SLOTS,
  validatePlan,
  poolSlots,
  poolCompose,
  slotOccupants,
  unverifiableFleet,
  slotForProperties,
} from "./networkPorts";

import { readPlan, PLAN_QUERY_KEY } from "./networkPlanApi";

export default function DeploymentPlan({
  query,
  rows,
  fleetReady,
  canWrite,
  busy,
  setBusy,
}) {
  const { confirmAction } = useDialog();
  const { addToast } = useToast();
  const online = useOnline();
  const draft = useEditableDraft(
    "network-deployment-plan",
    query.data,
    EMPTY_PLAN,
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const checked = validatePlan(draft.value);
  const slots = poolSlots(query.data ?? EMPTY_PLAN);
  const disabled =
    !online ||
    !canWrite ||
    query.isError ||
    query.isPending ||
    query.isFetching ||
    busy ||
    saving;
  const write = useResourceMutation(
    async ({ baseline, value }, { session, signal, assertCurrent }) => {
      const current = await readPlan({ session, signal });
      assertCurrent();
      if (JSON.stringify(current) !== JSON.stringify(baseline))
        throw new Error(
          "Deployment plan changed. Refresh and review before saving.",
        );
      const result = await callOperation("set_setting", {
        body: { key: PLAN_KEY, value },
        session,
        signal,
      });
      if (result?.status !== "success")
        throw new Error("Deployment plan was not saved.");
    },
    [PLAN_QUERY_KEY, queryKeys.settings()],
  );
  const save = async (event) => {
    event.preventDefault();
    if (disabled || !draft.dirty || draft.conflicted || !checked.plan) return;
    setSaving(true);
    setBusy(true);
    setError("");
    try {
      if (
        !(await confirmAction(
          "Save the deployment plan? This records declared port ranges only. It will not change Docker, the firewall, or any server properties.",
        ))
      )
        return;
      await write.mutateAsync({
        baseline: JSON.parse(draft.savedSnapshot),
        value: checked.plan,
      });
      draft.setValue(checked.plan);
      draft.markSaved(checked.plan);
      await query.refetch();
      addToast("Deployment plan saved.", "success");
    } catch (cause) {
      setError(cause.message || "Unable to save deployment plan.");
      await query.refetch();
    } finally {
      setSaving(false);
      setBusy(false);
    }
  };
  const setPool = (index, field, value) =>
    draft.setValue((previous) => ({
      ...previous,
      pools: previous.pools.map((pool, i) =>
        i === index ? { ...pool, [field]: value } : pool,
      ),
    }));
  const unknown = !fleetReady || unverifiableFleet(rows);
  return (
    <section className="network-panel">
      <h2>Deployment port pools</h2>
      <p className="form-help-text">
        Declare the port pairs already published or planned for this BSM
        deployment. Each slot uses two consecutive internal and external ports.
        The pools are saved on this BSM instance, not in your browser. An empty
        pool list keeps manual planning available.
      </p>
      <QueryStatus query={query} />
      {query.isPending && <p role="status">Loading deployment plan…</p>}
      {!canWrite && (
        <p role="status">
          Global settings write permission is required to configure the
          deployment plan.
        </p>
      )}
      <DraftConflictNotice draft={draft} />
      <form onSubmit={save}>
        <label className="form-group">
          <span className="form-label">Deployment hostname (optional)</span>
          <input
            className="form-input"
            value={draft.value.hostname}
            placeholder="games.example.com"
            disabled={disabled}
            onChange={(event) =>
              draft.setValue((previous) => ({
                ...previous,
                hostname: event.target.value,
              }))
            }
          />
        </label>
        {draft.value.pools.map((pool, i) => (
          // Rows are fully controlled by the draft and have no local state.
          // eslint-disable-next-line @eslint-react/no-array-index-key
          <fieldset className="network-pool" key={i}>
            <legend>Pool {i + 1}</legend>
            <div className="network-fields">
              {[
                ["containerStart", "First container port"],
                ["hostStart", "First external host port"],
                ["count", "Number of port pairs"],
              ].map(([key, label]) => (
                <label className="form-group" key={key}>
                  <span className="form-label">{label}</span>
                  <input
                    className="form-input"
                    inputMode="numeric"
                    value={pool[key]}
                    disabled={disabled}
                    onChange={(event) => setPool(i, key, event.target.value)}
                  />
                </label>
              ))}
              <button
                type="button"
                className="action-button secondary"
                disabled={disabled}
                onClick={() =>
                  draft.setValue((previous) => ({
                    ...previous,
                    pools: previous.pools.filter((_, index) => index !== i),
                  }))
                }
              >
                Remove pool {i + 1}
              </button>
            </div>
          </fieldset>
        ))}
        {checked.error && (
          <p role="alert" className="message warning">
            {checked.error}
          </p>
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
            disabled={disabled || draft.value.pools.length >= MAX_SLOTS}
            onClick={() =>
              draft.setValue((previous) => ({
                ...previous,
                pools: [
                  ...previous.pools,
                  { containerStart: "", hostStart: "", count: "1" },
                ],
              }))
            }
          >
            Add port pool
          </button>
          <button
            type="button"
            className="action-button secondary"
            disabled={saving || busy || query.isFetching}
            onClick={() => draft.refresh(() => query.refetch())}
          >
            Refresh deployment plan
          </button>
          <button
            type="submit"
            className="action-button primary"
            disabled={
              disabled || !draft.dirty || draft.conflicted || !checked.plan
            }
          >
            {saving ? "Saving…" : "Save deployment plan"}
          </button>
        </div>
      </form>
      {slots.length > 0 && (
        <>
          <h3>Saved port allocations</h3>
          <p className="form-help-text">
            Availability is based on saved properties, not live sockets or
            verified router rules. Unused slots stay included in the Docker
            preview.
          </p>
          <div className="table-responsive-wrapper">
            <table className="server-table network-table">
              <thead>
                <tr>
                  <th>Slot</th>
                  <th>Container ports</th>
                  <th>Host ports</th>
                  <th>Assignment</th>
                  <th>Connection details</th>
                </tr>
              </thead>
              <tbody>
                {slots.map((slot, index) => {
                  const occupants = slotOccupants(slot, rows);
                  const assigned =
                    occupants.length === 1 &&
                    slotForProperties([slot], occupants[0].properties);
                  return (
                    <tr key={slot.ipv4}>
                      <td>{index + 1}</td>
                      <td>
                        {slot.ipv4}–{slot.ipv6}
                      </td>
                      <td>
                        {slot.host4}–{slot.host6}
                      </td>
                      <td>
                        {unknown
                          ? "Unverified"
                          : occupants.length
                            ? occupants
                                .map((row) => row.display_name || row.name)
                                .join(", ") +
                              (assigned ? "" : " (overlap/reservation)")
                            : "Available"}
                      </td>
                      <td>
                        {!unknown && assigned && query.data.hostname ? (
                          <input
                            className="form-input"
                            readOnly
                            aria-label={`Connection details for ${occupants[0].display_name || occupants[0].name}`}
                            value={`${query.data.hostname}:${slot.host4}`}
                            onFocus={(event) => event.target.select()}
                          />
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
          <h3>Docker Compose — all declared slots</h3>
          <textarea
            className="form-input network-mapping"
            aria-label="Deployment Docker Compose mappings"
            readOnly
            rows={Math.min(14, slots.length * 3 + 1)}
            value={poolCompose(slots)}
            onFocus={(event) => event.target.select()}
          />
          <h3>Firewall / NAT plan</h3>
          <ul>
            {query.data.pools.map((pool) => (
              <li key={pool.containerStart}>
                Host ports {pool.hostStart}–
                {Number(pool.hostStart) + Number(pool.count) * 2 - 1}: forward
                the declared game ports to the Docker host, if remote access is
                required. UDP for each pair; TCP for the first port of each pair
                if used by the deployment.
              </li>
            ))}
          </ul>
          <p className="form-help-text">
            Review existing mappings and firewall rules. Add these entries
            manually; do not forward the management UI. Reachability is not
            verified.
          </p>
        </>
      )}
    </section>
  );
}

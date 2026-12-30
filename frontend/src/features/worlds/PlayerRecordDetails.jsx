import { useState } from "react";
import "./PlayerRecordDetails.css";

const dimensions = { 0: "Overworld", 1: "Nether", 2: "The End" };
const finite = (value) => typeof value === "number" && Number.isFinite(value);

function ItemList({ title, items = [] }) {
  const ordered = [...items].sort(
    (a, b) => (a.slot ?? Infinity) - (b.slot ?? Infinity),
  );
  return (
    <section className="player-item-section">
      <h5>{title}</h5>
      {ordered.length ? (
        <ul className="player-item-grid">
          {ordered.map((item, index) => (
            <li key={index} className="player-item">
              <small>
                {Number.isInteger(item.slot)
                  ? `Slot ${item.slot}${title === "Inventory" && item.slot <= 8 ? " · Hotbar" : ""}`
                  : "Slot unknown"}
              </small>
              <span>
                {item.name} × {item.count}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p>No supported items recorded</p>
      )}
    </section>
  );
}

export default function PlayerRecordDetails({ record, recovery = false }) {
  const [copyStatus, setCopyStatus] = useState("");
  const position =
    Array.isArray(record.position) &&
    record.position.length === 3 &&
    record.position.every(finite)
      ? record.position.map((value) => value.toFixed(1)).join(", ")
      : null;
  const dimension = finite(record.dimension)
    ? dimensions[record.dimension]
      ? `${dimensions[record.dimension]} (${record.dimension})`
      : `Unknown dimension (${record.dimension})`
    : "Unknown";
  async function copyPosition() {
    try {
      await navigator.clipboard.writeText(position);
      setCopyStatus("Coordinates copied.");
    } catch {
      setCopyStatus(
        "Clipboard unavailable. Select the coordinates to copy manually.",
      );
    }
  }
  if (!record.supported) {
    return (
      <p>
        Unsupported or incomplete record
        {recovery ? "; recovery unavailable" : ""}.
      </p>
    );
  }
  return (
    <>
      <dl className="player-record-stats">
        <div>
          <dt>XP level</dt>
          <dd>{record.level ?? "Unknown"}</dd>
        </div>
        <div>
          <dt>XP progress</dt>
          <dd>
            {finite(record.progress)
              ? `${Math.round(record.progress * 100)}%`
              : "Unknown"}
          </dd>
        </div>
        <div>
          <dt>{recovery ? "Health (inspection only)" : "Health"}</dt>
          <dd>
            {finite(record.health) ? record.health.toFixed(1) : "Unknown"}
          </dd>
        </div>
        <div>
          <dt>Dimension</dt>
          <dd>{dimension}</dd>
        </div>
        <div>
          <dt>Position (X, Y, Z)</dt>
          <dd>{position ?? "Unknown"}</dd>
        </div>
      </dl>
      {position && (
        <div className="player-coordinate-actions">
          <button
            type="button"
            className="action-button secondary"
            onClick={copyPosition}
          >
            Copy coordinates
          </button>
          {copyStatus && <span role="status">{copyStatus}</span>}
        </div>
      )}
      <p className="form-help-text">
        Only recorded, supported items are shown. Unknown slots are not inferred
        from list order.
      </p>
      <ItemList title="Inventory" items={record.inventory} />
      <ItemList title="Armor" items={record.armor} />
      <ItemList title="Ender chest" items={record.ender_chest} />
    </>
  );
}

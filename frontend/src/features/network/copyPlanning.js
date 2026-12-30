import {
  poolSlots,
  suggestPair,
  suggestSlot,
  unverifiableFleet,
  validPort,
} from "./networkPorts";

export function copyPortSuggestion(rows, deployment) {
  if (unverifiableFleet(rows))
    throw new Error("Some registered server ports could not be verified.");
  const slots = poolSlots(deployment);
  if (slots.length) {
    const slot = suggestSlot(slots, rows);
    if (!slot) throw new Error("No unused declared port pairs remain.");
    return {
      ipv4: slot.ipv4,
      ipv6: slot.ipv6,
      message: `Declared pair: container ${slot.ipv4}/${slot.ipv6}, host ${slot.host4}/${slot.host6}. Recheck before starting; this is not a reservation.`,
    };
  }
  const pair = suggestPair(rows);
  if (!pair) throw new Error("No unused configured port pair found.");
  return {
    ipv4: pair[0],
    ipv6: pair[1],
    message:
      "No deployment pool is configured. Suggested from saved server properties only; check host bindings before starting.",
  };
}

export function copyInputIssue(manifest, name, version, port, portv6, source) {
  if (!manifest?.components)
    return "Inspect the backup before preparing a copy.";
  if (manifest.components.server_directory === "included")
    return "Use a selected-component backup instead of a full-directory archive.";
  if (manifest.components["server.properties"] !== "included")
    return "This backup must include server properties to prepare a copy.";
  if (!/^[a-zA-Z0-9_-]+$/.test(name))
    return "Enter a new server ID using letters, numbers, hyphens or underscores.";
  if (name.toLowerCase() === source?.toLowerCase())
    return "Choose a different server ID from the source.";
  if (!version.trim()) return "Enter a Bedrock version.";
  if (![port, portv6].every(validPort) || Number(port) === Number(portv6))
    return "Enter two distinct ports from 1–65535.";
  return "";
}

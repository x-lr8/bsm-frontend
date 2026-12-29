// Configured port planning only: the browser cannot inspect host sockets or NAT.
export const NETWORK_FIELDS = [
  "server-port",
  "server-portv6",
  "enable-lan-visibility",
  "transport",
  "server-ip",
  "server-public-ip",
  "server-udp-ports",
];

export function networkProperties(properties) {
  return Object.fromEntries(
    NETWORK_FIELDS.filter((key) => Object.hasOwn(properties, key)).map(
      (key) => [key, String(properties[key])],
    ),
  );
}

export function validPort(value) {
  return (
    /^\d+$/.test(String(value)) && Number(value) >= 1 && Number(value) <= 65535
  );
}

export function configuredPorts(properties) {
  const ipv4 = properties["server-port"] ?? "19132";
  const ipv6 = properties["server-portv6"] ?? "19133";
  const lan = properties["enable-lan-visibility"] ?? "true";
  if (
    !validPort(ipv4) ||
    !validPort(ipv6) ||
    !["true", "false"].includes(lan.toLowerCase())
  )
    return null;
  return [
    ...new Set([
      Number(ipv4),
      Number(ipv6),
      ...(lan.toLowerCase() === "true" ? [19132, 19133] : []),
    ]),
  ];
}

export function portConflicts(rows, serverName, properties) {
  const ports = configuredPorts(properties);
  if (!ports) return ["Invalid IPv4, IPv6 or LAN visibility setting."];
  const issues = [];
  if (
    Number(properties["server-port"] ?? 19132) ===
    Number(properties["server-portv6"] ?? 19133)
  )
    issues.push("Choose distinct IPv4 and IPv6 ports.");
  for (const row of rows) {
    if (row.name === serverName) continue;
    const otherPorts = row.properties && configuredPorts(row.properties);
    if (!otherPorts) {
      issues.push(
        `${row.display_name || row.name}: ports could not be verified.`,
      );
      continue;
    }
    const overlaps = ports.filter((port) => otherPorts.includes(port));
    if (overlaps.length)
      issues.push(
        `${row.display_name || row.name}: potential overlap on ${overlaps.join(", ")}.`,
      );
  }
  return issues;
}

export function suggestPair(rows, serverName, start = 19132) {
  const reserved = new Set();
  for (const row of rows) {
    if (row.name === serverName) continue;
    const ports = row.properties && configuredPorts(row.properties);
    if (!ports) return null;
    ports.forEach((port) => reserved.add(port));
  }
  for (let port = start; port < 65535; port += 2)
    if (!reserved.has(port) && !reserved.has(port + 1)) return [port, port + 1];
  return null;
}

export function changedNetworkProperties(before, after) {
  return Object.fromEntries(
    NETWORK_FIELDS.filter(
      (key) => Object.hasOwn(after, key) && after[key] !== before[key],
    ).map((key) => [key, after[key]]),
  );
}

export function composeMapping(properties, host4, host6) {
  const ipv4 = properties["server-port"] ?? "19132";
  const ipv6 = properties["server-portv6"] ?? "19133";
  if (
    ![ipv4, ipv6, host4, host6].every(validPort) ||
    Number(host4) === Number(host6) ||
    Number(ipv4) === Number(ipv6)
  )
    return null;
  return [
    "ports:",
    `  - "${Number(host4)}:${Number(ipv4)}/tcp"`,
    `  - "${Number(host4)}:${Number(ipv4)}/udp"`,
    `  - "${Number(host6)}:${Number(ipv6)}/udp"`,
  ].join("\n");
}

// The plan is deployment metadata, not a discovery of actual Docker/NAT bindings.
// Persist one JSON value via BSM's existing custom application settings API.
export const PLAN_KEY = "custom.network_port_plan";
export const EMPTY_PLAN = Object.freeze({ hostname: "", pools: [] });
export const MAX_SLOTS = 128;

export function validatePlan(input) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    typeof input.hostname !== "string" ||
    !Array.isArray(input.pools)
  )
    return { error: "Invalid deployment plan." };
  const hostname = input.hostname.trim();
  // DNS names and IPv4 addresses only; no schemes, paths, ports, or credentials.
  if (
    hostname &&
    (hostname.length > 253 ||
      !hostname
        .replace(/\.$/, "")
        .split(".")
        .every((label) =>
          /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label),
        ))
  )
    return {
      error: "Enter a hostname or IPv4 address without a scheme or port.",
    };
  const pools = [];
  const container = new Set();
  const host = new Set();
  let total = 0;
  for (const raw of input.pools) {
    if (
      !raw ||
      !validPort(raw.containerStart) ||
      !validPort(raw.hostStart) ||
      !/^\d+$/.test(String(raw.count)) ||
      Number(raw.count) < 1
    )
      return {
        error:
          "Each pool needs valid starting ports and a positive slot count.",
      };
    const containerStart = Number(raw.containerStart);
    const hostStart = Number(raw.hostStart);
    const count = Number(raw.count);
    total += count;
    if (
      total > MAX_SLOTS ||
      containerStart + count * 2 - 1 > 65535 ||
      hostStart + count * 2 - 1 > 65535
    )
      return {
        error: `Use at most ${MAX_SLOTS} slots, with every port in 1–65535.`,
      };
    for (let offset = 0; offset < count * 2; offset++) {
      if (
        container.has(containerStart + offset) ||
        host.has(hostStart + offset)
      )
        return {
          error:
            "Container ranges and host ranges must not overlap other pools in their respective namespaces.",
        };
      container.add(containerStart + offset);
      host.add(hostStart + offset);
    }
    pools.push({
      containerStart: String(containerStart),
      hostStart: String(hostStart),
      count: String(count),
    });
  }
  return { plan: { hostname, pools } };
}

export function poolSlots(plan) {
  const checked = validatePlan(plan);
  if (!checked.plan) return [];
  return checked.plan.pools.flatMap((pool) =>
    Array.from({ length: Number(pool.count) }, (_, i) => {
      const ipv4 = Number(pool.containerStart) + 2 * i;
      const host4 = Number(pool.hostStart) + 2 * i;
      return { ipv4, ipv6: ipv4 + 1, host4, host6: host4 + 1 };
    }),
  );
}

export function slotForProperties(slots, properties) {
  const ipv4 = Number(properties["server-port"] ?? 19132);
  const ipv6 = Number(properties["server-portv6"] ?? 19133);
  return slots.find((slot) => slot.ipv4 === ipv4 && slot.ipv6 === ipv6);
}

export function slotOccupants(slot, rows, excluding) {
  return rows.filter((row) => {
    if (row.name === excluding) return false;
    const ports = row.properties && configuredPorts(row.properties);
    return ports?.some((port) => port === slot.ipv4 || port === slot.ipv6);
  });
}

export function unverifiableFleet(rows, excluding) {
  return rows.some(
    (row) =>
      row.name !== excluding &&
      (!row.properties || !configuredPorts(row.properties)),
  );
}

export function suggestSlot(slots, rows, serverName) {
  if (unverifiableFleet(rows, serverName)) return null;
  const own = rows.find((row) => row.name === serverName);
  const current = own?.properties && slotForProperties(slots, own.properties);
  if (current && !slotOccupants(current, rows, serverName).length)
    return current;
  return (
    slots.find((slot) => !slotOccupants(slot, rows, serverName).length) ?? null
  );
}

// Recognize only the narrow, observed external:internal numeric syntax.
// Do not interpret or rewrite address-qualified, multi-entry or other formats.
export function simpleUdpMapping(value) {
  if (typeof value !== "string") return null;
  const match = /^(\d+):(\d+)$/.exec(value.trim());
  return match && validPort(match[1]) && validPort(match[2])
    ? { host: Number(match[1]), internal: Number(match[2]) }
    : null;
}

export function applySlot(properties, slot) {
  const raw = properties["server-udp-ports"];
  const simple = simpleUdpMapping(raw);
  const udp = properties.transport === "nethernet" && (!raw?.trim() || simple);
  return {
    ...properties,
    "server-port": String(slot.ipv4),
    "server-portv6": String(slot.ipv6),
    "enable-lan-visibility": "false",
    ...(udp ? { "server-udp-ports": `${slot.host4}:${slot.ipv4}` } : {}),
  };
}

export function deploymentIssues(slots, properties) {
  if (!slots.length) return [];
  const slot = slotForProperties(slots, properties);
  if (!slot)
    return [
      "Server ports are outside the declared pool or do not form a declared pair.",
    ];
  const issues = [];
  const ports = configuredPorts(properties);
  if (ports?.some((port) => port !== slot.ipv4 && port !== slot.ipv6))
    issues.push(
      "LAN visibility reserves additional ports outside this slot. Disable LAN visibility or use the default pair.",
    );
  const raw = properties["server-udp-ports"];
  const simple = simpleUdpMapping(raw);
  if (
    properties.transport === "nethernet" &&
    simple &&
    (simple.host !== slot.host4 || simple.internal !== slot.ipv4)
  )
    issues.push(
      "The recognized UDP mapping does not match the declared host/container pair.",
    );
  return issues;
}

export function poolCompose(slots) {
  if (!slots.length) return "";
  return [
    "ports:",
    ...slots.flatMap((slot) =>
      composeMapping(
        {
          "server-port": String(slot.ipv4),
          "server-portv6": String(slot.ipv6),
        },
        slot.host4,
        slot.host6,
      )
        .split("\n")
        .slice(1),
    ),
  ].join("\n");
}

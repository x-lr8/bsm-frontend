const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});
export const SERVER_SORTS = {
  name: "Name",
  status: "Status",
  version: "Version",
  players: "Players",
};
export function sortServers(servers, key = "name", direction = "asc") {
  const field = Object.hasOwn(SERVER_SORTS, key) ? key : "name";
  const sign = direction === "desc" ? -1 : 1;
  return [...servers].sort((a, b) => {
    const valueFor = (server) =>
      field === "name"
        ? server.display_name || server.name
        : field === "players"
          ? server.player_count
          : server[field];
    const av = valueFor(a);
    const bv = valueFor(b);
    const known = (value) =>
      field === "players"
        ? Number.isFinite(value) && value >= 0
        : typeof value === "string" && value.trim() !== "" && value !== "N/A";
    if (known(av) !== known(bv)) return known(av) ? -1 : 1;
    const result = !known(av)
      ? 0
      : field === "players"
        ? av - bv
        : collator.compare(av, bv);
    return sign * result || collator.compare(a.name || "", b.name || "");
  });
}

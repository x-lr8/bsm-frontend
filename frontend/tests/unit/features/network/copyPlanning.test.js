import { describe, expect, it } from "vitest";
import {
  copyInputIssue,
  copyPortSuggestion,
} from "../../../../src/features/network/copyPlanning";

const plan = {
  hostname: "",
  pools: [{ containerStart: "20000", hostStart: "21000", count: "2" }],
};
const rows = [
  {
    name: "source",
    properties: {
      "server-port": "20000",
      "server-portv6": "20001",
      "enable-lan-visibility": "false",
    },
  },
];
const manifest = {
  components: { "server.properties": "included", world: "included" },
};
describe("copy planning", () => {
  it("includes the source server when checking declared pairs", () => {
    expect(copyPortSuggestion(rows, plan)).toMatchObject({
      ipv4: 20002,
      ipv6: 20003,
    });
    expect(copyPortSuggestion(rows, plan).message).toContain("21002/21003");
  });
  it("refuses unavailable, occupied or unverifiable pools", () => {
    expect(() =>
      copyPortSuggestion(
        [...rows, { name: "unknown", properties: null }],
        plan,
      ),
    ).toThrow("could not be verified");
    expect(() =>
      copyPortSuggestion(rows, {
        ...plan,
        pools: [{ ...plan.pools[0], count: "1" }],
      }),
    ).toThrow("No unused declared");
  });
  it("uses configured defaults without a pool", () => {
    expect(
      copyPortSuggestion([{ name: "source", properties: {} }], {
        hostname: "",
        pools: [],
      }),
    ).toMatchObject({ ipv4: 19134, ipv6: 19135 });
  });
  it("validates backup eligibility, name, version and ports", () => {
    expect(
      copyInputIssue(manifest, "copy", "LATEST", 20002, 20003, "source"),
    ).toBe("");
    expect(
      copyInputIssue(null, "copy", "LATEST", 20002, 20003, "source"),
    ).toMatch(/Inspect/);
    expect(
      copyInputIssue(
        { components: { server_directory: "included" } },
        "copy",
        "LATEST",
        20002,
        20003,
        "source",
      ),
    ).toMatch(/full-directory/);
    expect(
      copyInputIssue(
        { components: { world: "included" } },
        "copy",
        "LATEST",
        20002,
        20003,
        "source",
      ),
    ).toMatch(/server properties/);
    expect(
      copyInputIssue(manifest, "source", "LATEST", 20002, 20003, "source"),
    ).toMatch(/different/);
    expect(
      copyInputIssue(manifest, "../bad", "LATEST", 20002, 20003, "source"),
    ).toMatch(/server ID/);
    expect(
      copyInputIssue(manifest, "copy", "LATEST", 20002, 20002, "source"),
    ).toMatch(/distinct/);
  });
});

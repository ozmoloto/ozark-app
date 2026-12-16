import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { duplicateReport, pairRecords, type Indexed } from "./duplicates";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function row(partial: Partial<Indexed> & Pick<Indexed, "id" | "name">): Indexed {
  return {
    category: "dining",
    hub_category: "eats",
    source_url: null,
    address: null,
    origin: "hub",
    nameKey: partial.name.toLowerCase(),
    domain: null,
    addressKey: null,
    ...partial,
  };
}

describe("duplicate candidates", () => {
  it("pairs a shared name, domain, or address and skips directory hosts", () => {
    const pairs = pairRecords([
      row({ id: "eats--a", name: "Roxie's Roadhouse", nameKey: "roxies roadhouse", domain: "roxiesroadhouse.com" }),
      row({
        id: "app-roxie",
        name: "Roxie's Roadhouse Bar & Grill",
        nameKey: "roxies roadhouse bar",
        origin: "app",
        hub_category: null,
        domain: "roxiesroadhouse.com",
      }),
      row({
        id: "eats--b",
        name: "Other Place",
        nameKey: "other place",
        address: "1202 Procter Drive, Osage Beach",
        addressKey: "1202 procter drive osage beach",
      }),
      row({
        id: "nights--b",
        name: "Dockside Lounge",
        nameKey: "dockside lounge",
        hub_category: "nights",
        category: "nightlife",
        address: "1202 Procter Drive, Osage Beach",
        addressKey: "1202 procter drive osage beach",
      }),
      row({ id: "eats--c", name: "FunLake Card", nameKey: "funlake card", domain: null, source_url: "https://funlake.com/dining" }),
      row({ id: "eats--d", name: "Another Card", nameKey: "another card", domain: null, source_url: "https://funlake.com/dining/2" }),
    ]);
    const roxie = pairs.find((pair) => pair.left.id === "app-roxie" || pair.right.id === "app-roxie");
    expect(roxie?.reasons).toEqual(expect.arrayContaining(["normalized name", "domain"]));
    const address = pairs.find((pair) => pair.left.id === "eats--b");
    expect(address?.reasons).toEqual(["address"]);
    expect(pairs.some((pair) => pair.left.id === "eats--c" || pair.right.id === "eats--c")).toBe(false);
  });

  it("builds a review list and does not merge the catalogs", () => {
    const report = duplicateReport(root);
    expect(report.note).toMatch(/does not merge/);
    expect(report.pair_count).toBe(report.pairs.length);
    expect(report.pair_count).toBeGreaterThan(0);
    for (const pair of report.pairs) {
      expect(pair.left.id).not.toBe(pair.right.id);
      expect(pair.reasons.length).toBeGreaterThan(0);
      expect(pair.left.source_url ?? pair.right.source_url).toBeTruthy();
    }
  });
});

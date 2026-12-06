import { describe, expect, it } from "vitest";
import { cartTotalCents, toCartLines } from "./cart";
import { catalogNotice, offerings, parseCatalog } from "./catalog";
import { EXAMPLE_BACHELORETTE, EXAMPLE_FISHING, EXAMPLE_PONTOON } from "./examples";
import { createMatcher, matchKeyword } from "./match";

function picks(query: string): Array<[string, number]> {
  return matchKeyword(query, offerings).map((line) => [line.offeringId, line.quantity]);
}

describe("sample catalog", () => {
  it("is marked as demo data with placeholder copy", () => {
    expect(catalogNotice.toLowerCase()).toContain("placeholder");
    expect(offerings.length).toBeGreaterThan(0);
    for (const offering of offerings) {
      expect(offering.name).toContain("(demo)");
      expect(offering.description).toContain("Placeholder");
      expect(offering.unitPriceCents).toBeGreaterThan(0);
    }
  });

  it("rejects a catalog that is not flagged as demo", () => {
    expect(() => parseCatalog({ demo: false, notice: "x", offerings: [] })).toThrow(/demo/);
  });
});

describe("matchKeyword", () => {
  it("returns nothing for a blank or unrelated request", () => {
    expect(matchKeyword("   ", offerings)).toEqual([]);
    expect(matchKeyword("underwater chess", offerings)).toEqual([]);
  });

  it("builds the bachelorette weekend cart", () => {
    const lines = toCartLines(matchKeyword(EXAMPLE_BACHELORETTE, offerings), offerings);
    expect(lines.map((line) => [line.offeringId, line.quantity])).toEqual([
      ["sample-cabin-eight", 2],
      ["sample-party-barge", 1],
      ["sample-water-dinner", 8],
      ["sample-dockside-night", 8],
    ]);
    expect(cartTotalCents(lines)).toBe(203400);
  });

  it("treats a party boat as a boat, not nightlife", () => {
    expect(picks("party boat Saturday")).toEqual([["sample-party-barge", 1]]);
  });

  it("pairs a sized cabin with fishing and ignores the night count as a headcount", () => {
    expect(picks(EXAMPLE_FISHING)).toEqual([
      ["sample-cabin-eight", 2],
      ["sample-fishing-morning", 4],
    ]);
  });

  it("matches pontoon, lunch, and a shuttle", () => {
    expect(picks(EXAMPLE_PONTOON)).toEqual([
      ["sample-pontoon", 1],
      ["sample-lake-grill", 6],
      ["sample-lake-shuttle", 1],
    ]);
  });

  it("picks a lodging that fits the group", () => {
    expect(picks("stay for 2")).toEqual([["sample-condo-room", 1]]);
    expect(picks("weekend stay")).toEqual([["sample-cabin-eight", 2]]);
    expect(picks("cabin for 2 nights")).toEqual([["sample-cabin-eight", 2]]);
  });

  it("scales boat quantity when one rental cannot fit the group", () => {
    expect(picks("jet ski for 2")).toEqual([["sample-jet-ski", 1]]);
    expect(picks("party boat for 20")).toEqual([["sample-party-barge", 2]]);
  });

  it("includes each named activity", () => {
    expect(picks("golf and kayaks for 3")).toEqual([
      ["sample-kayak", 1],
      ["sample-golf-round", 3],
    ]);
  });

  it("reads an ampersand and falls back to the featured boat", () => {
    expect(picks("dinner & a boat")).toEqual([
      ["sample-party-barge", 1],
      ["sample-water-dinner", 1],
    ]);
  });
});

describe("createMatcher", () => {
  it("keeps the keyword matcher unless a Grok URL is set", async () => {
    expect(createMatcher().id).toBe("keyword");
    expect(createMatcher({ VITE_MATCHER: "grok" }).id).toBe("keyword");
    expect(createMatcher({ VITE_MATCHER: "keyword", VITE_MATCHER_URL: "https://example.test/match" }).id).toBe(
      "keyword",
    );
    const grok = createMatcher({ VITE_MATCHER: "grok", VITE_MATCHER_URL: "https://example.test/match" });
    expect(grok.id).toBe("grok");
    const lines = await createMatcher().match("party boat Saturday", offerings);
    expect(lines).toEqual([{ offeringId: "sample-party-barge", quantity: 1 }]);
  });
});

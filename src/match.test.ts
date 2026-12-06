import { describe, expect, it } from "vitest";
import { offerings } from "./catalog";
import { cartTotalCents } from "./cart";
import { EXAMPLE_BACHELORETTE, EXAMPLE_FISHING, EXAMPLE_PONTOON } from "./examples";
import { createMatcher, keywordTripMatcher, matchKeyword, parseRequest } from "./match";
import { planTrip } from "./planner/keywordPlanner";
import { liveAiPlanner } from "./planner/liveAiPlanner";
import { createPlanner } from "./planner/keywordPlanner";

function ids(query: string): string[] {
  return matchKeyword(query, offerings).map((line) => line.offeringId);
}

function line(query: string, id: string) {
  return matchKeyword(query, offerings).find((item) => item.offeringId === id);
}

describe("catalog", () => {
  it("loads real listings with no placeholder prices", () => {
    expect(offerings.length).toBeGreaterThanOrEqual(60);
    expect(offerings.length).toBeLessThanOrEqual(120);
    expect(offerings.every((item) => item.verifiedOn === "2026-12-06")).toBe(true);
    expect(offerings.every((item) => item.sourceUrl.startsWith("http"))).toBe(true);
    expect(offerings.some((item) => item.name.includes("(demo)") || /placeholder/i.test(item.description))).toBe(false);
    const categories = new Set(offerings.map((item) => item.category));
    expect(categories.has("lodging")).toBe(true);
    expect(categories.has("boat")).toBe(true);
    expect(categories.has("marina")).toBe(true);
    expect(categories.has("dining")).toBe(true);
    expect(categories.has("activity")).toBe(true);
    expect(categories.has("nightlife")).toBe(true);
    expect(categories.has("ride")).toBe(true);
    expect(categories.has("event")).toBe(true);
  });
});

describe("parseRequest", () => {
  it("reads the bachelorette weekend", () => {
    const signals = parseRequest(EXAMPLE_BACHELORETTE);
    expect(signals.partySize).toBe(8);
    expect(signals.nights).toBe(2);
    expect(signals.month).toBe(6);
    expect(signals.year).toBe(2027);
    expect(signals.weekendRate).toBe(true);
    expect(signals.dayLabels).toEqual(["Saturday", "Sunday"]);
  });

  it("reads a budget without treating the party size as dollars", () => {
    expect(parseRequest("party barge for 8 under $700").budgetCents).toBe(70000);
    expect(parseRequest("party barge for 8").budgetCents).toBeNull();
  });
});

describe("matchKeyword", () => {
  it("builds the June bachelorette plan from real listings", () => {
    const matches = matchKeyword(EXAMPLE_BACHELORETTE, offerings);
    expect(matches.map((item) => item.offeringId)).toEqual([
      "margaritaville-lake-resort",
      "social-barge-tritoon",
      "baxters-lakeside-grille",
      "dog-days",
    ]);
    expect(line(EXAMPLE_BACHELORETTE, "margaritaville-lake-resort")?.quantity).toBe(2);
    expect(line(EXAMPLE_BACHELORETTE, "social-barge-tritoon")?.quantity).toBe(1);
    expect(line(EXAMPLE_BACHELORETTE, "baxters-lakeside-grille")?.quantity).toBe(8);
    expect(line(EXAMPLE_BACHELORETTE, "dog-days")?.quantity).toBe(1);
    const plan = planTrip(EXAMPLE_BACHELORETTE, offerings);
    expect(plan.knownCents).toBe(60000);
    expect(plan.quoteCount).toBe(3);
    expect(plan.lines.find((item) => item.offeringId === "social-barge-tritoon")?.unitPriceCents).toBe(60000);
  });

  it("does not treat a party barge as nightlife", () => {
    expect(ids("party boat Saturday")).toEqual(["social-barge-tritoon"]);
  });

  it("pairs a fishing boat with a cabin", () => {
    const matches = matchKeyword(EXAMPLE_FISHING, offerings);
    expect(matches.map((item) => item.offeringId)).toEqual(["lake-breeze-resort", "fishin-barge-tritoon"]);
    expect(line(EXAMPLE_FISHING, "lake-breeze-resort")?.quantity).toBe(2);
    expect(line(EXAMPLE_FISHING, "fishin-barge-tritoon")?.quantity).toBe(1);
  });

  it("prices a pontoon, a lunch quote, and a shuttle", () => {
    const plan = planTrip(EXAMPLE_PONTOON, offerings);
    expect(plan.lines.map((item) => item.offeringId)).toEqual([
      "surdyke-175-pontoon",
      "baxters-lakeside-grille",
      "pink-patrol",
    ]);
    expect(plan.lines.find((item) => item.offeringId === "surdyke-175-pontoon")?.unitPriceCents).toBe(12000);
    expect(plan.lines.find((item) => item.offeringId === "baxters-lakeside-grille")?.quantity).toBe(6);
    expect(plan.lines.find((item) => item.offeringId === "baxters-lakeside-grille")?.unitPriceCents).toBeNull();
    expect(plan.lines.find((item) => item.offeringId === "pink-patrol")?.unitPriceCents).toBe(25000);
    expect(plan.lines.find((item) => item.offeringId === "pink-patrol")?.priceKind).toBe("starting");
    expect(plan.knownCents).toBe(37000);
    expect(plan.quoteCount).toBe(1);
  });

  it("keeps golf and kayaks when both are named", () => {
    const plan = planTrip("golf and kayaks for 3", offerings);
    expect(plan.lines.map((item) => item.offeringId)).toEqual(["single-kayak", "old-kinderhook-golf"]);
    expect(plan.lines.find((item) => item.offeringId === "single-kayak")).toMatchObject({
      quantity: 3,
      unitPriceCents: 2000,
    });
    expect(plan.lines.find((item) => item.offeringId === "old-kinderhook-golf")?.unitPriceCents).toBeNull();
  });

  it("applies the June weekend golf rate", () => {
    const plan = planTrip("golf in June on Saturday for 4", offerings);
    const golf = plan.lines.find((item) => item.offeringId === "old-kinderhook-golf");
    expect(golf).toMatchObject({ quantity: 4, unitPriceCents: 14000 });
    expect(cartTotalCents(plan.lines)).toBe(56000);
  });

  it("keeps a closed mini golf course and marks the month", () => {
    const plan = planTrip("mini golf in December for 2", offerings);
    const mini = plan.lines.find((item) => item.offeringId === "sugar-creek-mini-golf");
    expect(mini).toMatchObject({ quantity: 2, unitPriceCents: 1400, offSeason: true });
  });

  it("picks a published jet ski rate", () => {
    const plan = planTrip("jet ski for 2", offerings);
    expect(plan.lines.map((item) => item.offeringId)).toEqual(["surdyke-waverunner"]);
    expect(plan.lines[0]?.unitPriceCents).toBe(8000);
    expect(plan.lines[0]?.quantity).toBe(1);
  });

  it("adds a second boat when the party does not fit one barge", () => {
    expect(line("party boat for 20", "social-barge-tritoon")?.quantity).toBe(2);
  });

  it("returns nothing for a blank or unmatched request", () => {
    expect(matchKeyword("   ", offerings)).toEqual([]);
    expect(matchKeyword("underwater chess", offerings)).toEqual([]);
  });
});

describe("planner seams", () => {
  it("uses the keyword planner", () => {
    expect(createPlanner().id).toBe("keyword");
    expect(keywordTripMatcher.id).toBe("keyword");
    expect(createMatcher({}).id).toBe("keyword");
  });

  it("leaves the live AI planner unwired and keyless", async () => {
    await expect(liveAiPlanner.plan("party barge", offerings)).rejects.toThrow(/not configured/);
  });
});

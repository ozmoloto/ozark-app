import { describe, expect, it } from "vitest";
import { offerings } from "./catalog";
import { ALL_AGES_PRICE_NOTE, cartTotalCents } from "./cart";
import {
  EXAMPLE_BACHELORETTE,
  EXAMPLE_FAMILY,
  EXAMPLE_FAMILY_NIGHT,
  EXAMPLE_FISHING,
  EXAMPLE_NIGHT_OUT,
  EXAMPLE_PONTOON,
} from "./examples";
import { createMatcher, keywordTripMatcher, matchKeyword, parseParty, parseRequest } from "./match";
import { repriceChildAges } from "./cart";
import { planTrip } from "./planner/keywordPlanner";
import type { Offering } from "./types";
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

  it("plans a night out for 14 with open bars, a bus that seats them, and optional clubs", () => {
    expect(parseRequest(EXAMPLE_NIGHT_OUT).partySize).toBe(14);
    expect(parseRequest(EXAMPLE_NIGHT_OUT).kids).toBeNull();
    expect(parseRequest(EXAMPLE_NIGHT_OUT).month).toBe(12);
    expect(parseRequest(EXAMPLE_NIGHT_OUT).monthAssumed).toBe(true);
    const plan = planTrip(EXAMPLE_NIGHT_OUT, offerings);
    expect(plan.kids).toBeNull();
    expect(plan.lines.map((item) => item.offeringId)).toEqual([
      "pink-patrol",
      "roxies-roadhouse",
      "santa-monkey",
      "dog-days",
      "backwater-jacks",
      "club-gq",
      "flirt",
    ]);
    const nightlife = plan.lines.filter((item) => item.category === "nightlife");
    expect(nightlife.length).toBeGreaterThanOrEqual(3);
    const ride = plan.lines.find((item) => item.category === "ride");
    const seats = offerings.find((item) => item.id === ride?.offeringId)?.capacity ?? 0;
    expect(seats).toBeGreaterThanOrEqual(14);
    expect(ride?.quantity).toBe(1);
    expect(ride?.fitNote).toBe("Seats 23, which covers a group of 14.");
    expect(plan.lines.find((item) => item.offeringId === "santa-monkey")?.offSeason).toBe(false);
    expect(plan.lines.find((item) => item.offeringId === "backwater-jacks")?.offSeason).toBe(true);
    expect(plan.lines.find((item) => item.offeringId === "club-gq")).toMatchObject({
      unitPriceCents: null,
      fitNote: "Optional 21+ stop. Cover: quote needed.",
    });
    expect(plan.lines.find((item) => item.offeringId === "flirt")?.fitNote).toBe(
      "Optional 21+ stop. Cover: quote needed.",
    );
    const evening = plan.dayPlans[0]?.parts.find((part) => part.part === "evening")?.stops.map((stop) => stop.offeringId);
    expect(evening).toEqual([
      "pink-patrol",
      "roxies-roadhouse",
      "santa-monkey",
      "dog-days",
      "backwater-jacks",
      "club-gq",
      "flirt",
    ]);
  });

  it("reads two kid ages joined by and", () => {
    expect(parseRequest("night out for 8 adults and 2 kids ages 10 and 12 with dinner first")).toMatchObject({
      adults: 8,
      kids: 2,
      partySize: 10,
      ageMin: 10,
      ageMax: 12,
    });
  });

  it("keeps a cave off a night out that also names kids", () => {
    const plan = planTrip("night out for 8 adults and 2 kids ages 10 and 12 with dinner first", offerings);
    expect(plan.lines.some((line) => line.category === "activity")).toBe(false);
    expect(plan.lines.some((line) => line.category === "dining")).toBe(true);
  });

  it("plans a bar crawl as several nightlife stops and does not add a ride", () => {
    expect(parseRequest("bar crawl on the strip for 6").partySize).toBe(6);
    const plan = planTrip("bar crawl on the strip for 6", offerings);
    expect(plan.lines.filter((item) => item.category === "nightlife").length).toBeGreaterThanOrEqual(3);
    expect(plan.lines.some((item) => item.category === "ride")).toBe(false);
    expect(plan.lines.map((item) => item.offeringId)).toContain("roxies-roadhouse");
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
    expect(plan.monthAssumed).toBe(true);
    expect(plan.month).toBe(12);
    expect(plan.lines.find((item) => item.offeringId === "single-kayak")).toMatchObject({
      quantity: 3,
      unitPriceCents: 2000,
    });
    expect(plan.lines.find((item) => item.offeringId === "old-kinderhook-golf")).toMatchObject({
      quantity: 3,
      unitPriceCents: 5500,
    });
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

function stay(partial: Partial<Offering> & Pick<Offering, "id">): Offering {
  return {
    name: partial.id,
    category: "lodging",
    area: "Osage Beach",
    mileMarker: null,
    description: "A cabin used by the test.",
    sourceUrl: "https://example.test/stay",
    verifiedOn: "2026-12-06",
    unitPriceCents: null,
    priceSource: null,
    unit: "night",
    priceLabel: null,
    priceKind: null,
    priceNote: null,
    rates: null,
    seasonalNote: null,
    closedMonths: null,
    reopenOn: null,
    winterCaution: false,
    limited: false,
    keywords: ["stay", "cabin"],
    ageTiers: null,
    ...partial,
  };
}

describe("family plans", () => {
  it("parses adults, kids, and an age range", () => {
    expect(parseRequest(EXAMPLE_FAMILY)).toMatchObject({
      adults: 2,
      kids: 3,
      partySize: 5,
      ageMin: 7,
      ageMax: 15,
      nights: 2,
      month: 12,
      year: 2026,
      monthAssumed: true,
    });
    expect(parseRequest("weekend for 4 adults and 2 kids ages 10 to 12")).toMatchObject({
      adults: 4,
      kids: 2,
      partySize: 6,
      ageMin: 10,
      ageMax: 12,
    });
    expect(parseRequest("cabin for 2 adults").partySize).toBe(2);
    expect(parseRequest("mini golf for 3 kids").partySize).toBe(3);
    expect(parseParty("party of 8").partySize).toBe(8);
  });

  it("plans the family weekend with a real stay and open kid activities", () => {
    const plan = planTrip(EXAMPLE_FAMILY, offerings);
    expect(plan.lines.map((item) => item.offeringId)).toEqual([
      "lake-breeze-resort",
      "bridal-cave",
      "ha-ha-tonka",
    ]);
    expect(plan.lines[0]).toMatchObject({
      name: "Lake Breeze Resort",
      quantity: 2,
      unitPriceCents: null,
      fitNote: "Confirm it sleeps 5.",
      offSeason: false,
    });
    expect(plan.lines[0]?.name.includes("(demo)")).toBe(false);
    expect(plan.lines.find((item) => item.offeringId === "bridal-cave")).toMatchObject({
      quantity: 5,
      unitPriceCents: 3000,
      offSeason: false,
      chargeMinCents: 10800,
      chargeMaxCents: 15000,
      tierNote: "$16–$30 per child depending on age, total $108–$150",
      agePrompt: "Enter each child's age for an exact total.",
    });
    expect(plan.lines.find((item) => item.offeringId === "ha-ha-tonka")).toMatchObject({
      quantity: 1,
      unitPriceCents: null,
      offSeason: false,
    });
    expect(plan.knownCents).toBe(10800);
    expect(plan.knownMaxCents).toBe(15000);
    expect(plan.agePrompt).toBe("Enter each child's age for an exact total.");
    expect(plan.quoteCount).toBe(2);
    const priced = repriceChildAges(plan.lines, offerings, plan, [7, 11, 15]);
    const cave = priced.find((item) => item.offeringId === "bridal-cave");
    expect(cave).toMatchObject({
      chargeMinCents: 12200,
      chargeMaxCents: 12200,
      tierNote: null,
      agePrompt: null,
    });
    expect(cave?.tierSlices).toEqual([
      { label: "adult, ages 13 and up", quantity: 3, unitPriceCents: 3000 },
      { label: "child, ages 5–12", quantity: 2, unitPriceCents: 1600 },
    ]);
    expect(plan.summary).toContain("2 adults and 3 kids");
    expect(plan.summary).toContain("ages 7–15");
    expect(plan.summary).toContain("Dates not named, so this plan uses December 2026");
    expect(plan.lines.some((item) => item.offeringId === "sugar-creek-mini-golf")).toBe(false);
    expect(plan.lines.some((item) => item.offeringId === "gran-rally-go-karts")).toBe(false);
  });

  it("never picks lodging that sleeps fewer people than the party", () => {
    const small = stay({ id: "sleeps-2", capacity: 2, featured: true });
    const unknown = stay({ id: "unknown-sleeps" });
    const fits = stay({ id: "sleeps-8", capacity: 8 });
    const query = "place to stay for 2 adults and 3 kids";
    expect(matchKeyword(query, [small, unknown]).map((line) => line.offeringId)).toEqual(["unknown-sleeps"]);
    expect(matchKeyword(query, [fits, small]).map((line) => line.offeringId)).toEqual(["sleeps-8"]);
    expect(matchKeyword(query, [unknown, fits]).map((line) => line.offeringId)).toEqual(["sleeps-8"]);
    expect(matchKeyword(query, [small])).toEqual([]);
    expect(planTrip(query, [unknown]).lines[0]?.fitNote).toBe("Confirm it sleeps 5.");
  });

  it("flags winter go-karts and keeps a June request open", () => {
    const winterQuery = "go-karts in December for 2 kids ages 8 to 12";
    expect(parseRequest(winterQuery)).toMatchObject({ partySize: 2, ageMin: 8, ageMax: 12, month: 12 });
    const winter = planTrip(winterQuery, offerings);
    expect(winter.lines.find((item) => item.offeringId === "gran-rally-go-karts")).toMatchObject({
      quantity: 2,
      unitPriceCents: 1400,
      offSeason: true,
    });
    const summer = planTrip("go-karts in June for 2 kids", offerings);
    expect(summer.monthAssumed).toBe(false);
    expect(summer.lines.find((item) => item.offeringId === "gran-rally-go-karts")?.offSeason).toBe(false);
  });

  it("keeps closed mini golf on the plan when that is what was asked", () => {
    const plan = planTrip("mini golf for 2 adults and 1 kid ages 6 to 9", offerings);
    expect(plan.partySize).toBe(3);
    expect(plan.lines.find((item) => item.offeringId === "sugar-creek-mini-golf")).toMatchObject({
      quantity: 3,
      unitPriceCents: 1400,
      offSeason: true,
    });
  });
});

describe("owner pricing and night-out rules", () => {
  it("keeps an off-season bar in a December night out and marks it", () => {
    const plan = planTrip(EXAMPLE_NIGHT_OUT, offerings);
    const backwater = plan.lines.find((item) => item.offeringId === "backwater-jacks");
    expect(backwater).toBeTruthy();
    expect(backwater?.offSeason).toBe(true);
    expect(plan.offSeasonCount).toBeGreaterThan(0);
  });

  it("includes optional 21+ clubs for adults and leaves them out when kids are in the party", () => {
    const adults = planTrip(EXAMPLE_NIGHT_OUT, offerings);
    expect(adults.lines.some((item) => item.offeringId === "club-gq" || item.offeringId === "flirt")).toBe(true);
    const family = planTrip(EXAMPLE_FAMILY_NIGHT, offerings);
    expect(family.kids).toBe(2);
    expect(family.lines.some((item) => item.offeringId === "club-gq" || item.offeringId === "flirt")).toBe(false);
  });

  it("charges kids one published per-person price and not an adult-labeled price", () => {
    const karts = planTrip("go-karts in December for 2 kids ages 8 to 12", offerings);
    expect(karts.lines.find((item) => item.offeringId === "gran-rally-go-karts")).toMatchObject({
      quantity: 2,
      unitPriceCents: 1400,
      tierNote: ALL_AGES_PRICE_NOTE,
    });
    const cruise = planTrip("dinner cruise for 2 adults and 1 kid age 8", offerings);
    expect(cruise.lines.find((item) => item.offeringId === "evening-narrated-cruise")).toMatchObject({
      unitPriceCents: null,
      tierNote: "Quote needed for kids. No child price is published.",
    });
    const hopper = planTrip("bar hop cruise for 2 adults and 1 kid age 10", offerings);
    const line = hopper.lines.find((item) => item.offeringId === "lake-bar-hopper");
    expect(line).toBeTruthy();
    expect(line?.unitPriceCents).toBeNull();
    expect(line?.tierNote).toMatch(/Quote needed for kids/);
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

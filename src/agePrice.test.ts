import { describe, expect, it } from "vitest";
import { quoteAges, tierForAge } from "./agePrice";
import { repriceChildAges } from "./cart";
import { offerings } from "./catalog";
import { EXAMPLE_FAMILY } from "./examples";
import { planTrip } from "./planner/keywordPlanner";

function listing(id: string) {
  const offering = offerings.find((item) => item.id === id);
  if (!offering) throw new Error(id);
  return offering;
}

describe("published age tiers", () => {
  it("keeps only the bands each page printed", () => {
    expect(listing("bridal-cave").ageTiers?.map((tier) => [tier.label, tier.priceCents])).toEqual([
      ["adult, ages 13 and up", 3000],
      ["child, ages 5–12", 1600],
    ]);
    expect(tierForAge(listing("bridal-cave").ageTiers ?? [], 4)).toBeNull();
    expect(tierForAge(listing("bridal-cave").ageTiers ?? [], 12)?.priceCents).toBe(1600);
    expect(tierForAge(listing("bridal-cave").ageTiers ?? [], 13)?.priceCents).toBe(3000);

    expect(tierForAge(listing("jacobs-cave").ageTiers ?? [], 4)?.priceCents).toBe(0);
    expect(tierForAge(listing("jacobs-cave").ageTiers ?? [], 8)?.priceCents).toBe(1600);
    expect(tierForAge(listing("jacobs-cave").ageTiers ?? [], 13)?.priceCents).toBe(2600);

    expect(tierForAge(listing("ozark-caverns").ageTiers ?? [], 5)?.priceCents).toBe(0);
    expect(tierForAge(listing("ozark-caverns").ageTiers ?? [], 8)?.priceCents).toBe(800);
    expect(tierForAge(listing("ozark-caverns").ageTiers ?? [], 15)?.priceCents).toBe(1000);
    expect(tierForAge(listing("ozark-caverns").ageTiers ?? [], 30)?.priceCents).toBe(1300);

    expect(tierForAge(listing("sugar-creek-mini-golf").ageTiers ?? [], 4)?.priceCents).toBe(700);
    expect(tierForAge(listing("sugar-creek-mini-golf").ageTiers ?? [], 8)?.priceCents).toBe(1300);
    expect(tierForAge(listing("sugar-creek-mini-golf").ageTiers ?? [], 11)?.priceCents).toBe(1400);
    expect(listing("single-kayak").ageTiers).toBeNull();
  });

  it("prices a single published age exactly and a spanning range as a range", () => {
    const cave = listing("bridal-cave");
    const inside = quoteAges(cave, 3000, { adults: 2, kids: 2, ageMin: 8, ageMax: 10, childAges: null });
    expect(inside).toMatchObject({ mode: "exact", minCents: 9200, maxCents: 9200, prompt: null });
    const spanning = quoteAges(cave, 3000, { adults: 0, kids: 1, ageMin: 7, ageMax: 15, childAges: null });
    expect(spanning).toMatchObject({
      mode: "range",
      minCents: 1600,
      maxCents: 3000,
      note: "$16–$30 per child depending on age, total $16–$30",
    });
    const missing = quoteAges(cave, 3000, { adults: 0, kids: 1, ageMin: 4, ageMax: 4, childAges: [4] });
    expect(missing?.mode).toBe("unpriced");
    expect(missing?.note).toBe("The page does not publish a rate for age 4.");
  });

  it("uses Old Kinderhook's half-price junior rate with the $45 minimum", () => {
    const winter = planTrip("golf in December for 1 kid age 12", offerings);
    expect(winter.lines.find((line) => line.offeringId === "old-kinderhook-golf")).toMatchObject({
      chargeMinCents: 4500,
      chargeMaxCents: 4500,
    });
    const summer = planTrip("golf Saturday in June for 2 adults and 1 kid age 10", offerings);
    const golf = summer.lines.find((line) => line.offeringId === "old-kinderhook-golf");
    expect(golf?.tierSlices).toEqual([
      { label: "public rate", quantity: 2, unitPriceCents: 14000 },
      { label: "junior, ages 17 and under", quantity: 1, unitPriceCents: 7000 },
    ]);
    expect(golf?.chargeMinCents).toBe(35000);
  });

  it("prices the family cave once ages 7, 11, and 15 are known", () => {
    const plan = planTrip(EXAMPLE_FAMILY, offerings);
    const cave = plan.lines.find((line) => line.offeringId === "bridal-cave");
    expect(cave?.tierNote).toBe("$16–$30 per child depending on age, total $108–$150");
    expect(cave?.tierSlices).toEqual([{ label: "adult, ages 13 and up", quantity: 2, unitPriceCents: 3000 }]);
    const priced = repriceChildAges(plan.lines, offerings, plan, [7, 11, 15]);
    expect(priced.find((line) => line.offeringId === "bridal-cave")?.chargeMinCents).toBe(12200);
    expect(planTrip("mini golf for 2 adults and 1 kid ages 6 to 9", offerings).lines.find(
      (line) => line.offeringId === "sugar-creek-mini-golf",
    )).toMatchObject({ chargeMinCents: 4100, chargeMaxCents: 4100 });
  });
});

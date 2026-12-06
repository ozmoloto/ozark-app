import { describe, expect, it } from "vitest";
import { cartSummary, cartTotalCents, lineSubtotalCents, removeLine, resolvePrice, setLineQuantity, toCartLines } from "./cart";
import type { Offering } from "./types";

const sample: Offering = {
  id: "sample-x",
  name: "Sample X",
  category: "boat",
  area: "Osage Beach",
  mileMarker: 1,
  description: "A boat used only by the unit test.",
  sourceUrl: "https://example.test/boat",
  verifiedOn: "2026-12-06",
  unitPriceCents: 1000,
  priceSource: "https://example.test/boat",
  unit: "day",
  priceLabel: "per day",
  priceKind: "exact",
  priceNote: null,
  rates: null,
  seasonalNote: null,
  closedMonths: null,
  reopenOn: null,
  winterCaution: false,
  limited: false,
  keywords: ["boat"],
  ageTiers: null,
  capacity: 4,
};

describe("lineSubtotalCents", () => {
  it("multiplies integer cents by quantity", () => {
    expect(lineSubtotalCents(89000, 2)).toBe(178000);
    expect(lineSubtotalCents(4800, 0)).toBe(0);
  });

  it("returns null when the business published no price", () => {
    expect(lineSubtotalCents(null, 2)).toBeNull();
    expect(lineSubtotalCents(0, 2)).toBe(0);
  });

  it("rejects fractional and negative values", () => {
    expect(() => lineSubtotalCents(10.5, 1)).toThrow(/unitPriceCents/);
    expect(() => lineSubtotalCents(-1, 1)).toThrow(/unitPriceCents/);
    expect(() => lineSubtotalCents(100, 1.5)).toThrow(/quantity/);
    expect(() => lineSubtotalCents(100, -1)).toThrow(/quantity/);
  });
});

describe("cartTotalCents", () => {
  it("sums known prices and skips lines that need a quote", () => {
    expect(
      cartTotalCents([
        { unitPriceCents: 24000, quantity: 2 },
        { unitPriceCents: null, quantity: 8 },
        { unitPriceCents: 0, quantity: 1 },
      ]),
    ).toBe(48000);
  });

  it("is zero for an empty cart", () => {
    expect(cartTotalCents([])).toBe(0);
  });
});

describe("cartSummary", () => {
  it("counts quote lines and starting prices", () => {
    expect(
      cartSummary([
        { unitPriceCents: 60000, quantity: 1, priceKind: "exact" },
        { unitPriceCents: 25000, quantity: 1, priceKind: "starting" },
        { unitPriceCents: null, quantity: 2, priceKind: null },
        { unitPriceCents: null, quantity: 1, priceKind: null },
      ]),
    ).toEqual({ knownCents: 85000, knownMaxCents: 85000, quoteCount: 2, startingCount: 1 });
  });
});

describe("resolvePrice", () => {
  const golf: Offering = {
    ...sample,
    id: "golf",
    category: "activity",
    unit: "person",
    unitPriceCents: null,
    priceKind: null,
    rates: [
      { months: [6], weekdayCents: 12000, weekendCents: 14000, label: "June public rate" },
    ],
  };

  it("uses the weekend band when the request names a weekend", () => {
    expect(resolvePrice(golf, { month: 6, year: 2027, weekendRate: true })).toEqual({
      cents: 14000,
      label: "June public rate",
      kind: "exact",
    });
  });

  it("leaves a rate table unresolved when no month was named", () => {
    expect(resolvePrice(golf, { month: null, year: null, weekendRate: false }).cents).toBeNull();
  });
});

describe("setLineQuantity", () => {
  const lines = [
    { offeringId: "a", quantity: 1 },
    { offeringId: "b", quantity: 2 },
  ];

  it("updates one line", () => {
    expect(setLineQuantity(lines, "b", 4)).toEqual([
      { offeringId: "a", quantity: 1 },
      { offeringId: "b", quantity: 4 },
    ]);
  });

  it("removes a line when quantity is 0", () => {
    expect(setLineQuantity(lines, "a", 0)).toEqual([{ offeringId: "b", quantity: 2 }]);
  });

  it("rejects an unknown line and a bad quantity", () => {
    expect(() => setLineQuantity(lines, "missing", 1)).toThrow(/Unknown/);
    expect(() => setLineQuantity(lines, "a", -2)).toThrow(/quantity/);
  });
});

describe("removeLine", () => {
  it("drops the matching line and leaves the rest", () => {
    expect(removeLine([{ offeringId: "a" }, { offeringId: "b" }], "a")).toEqual([{ offeringId: "b" }]);
  });
});

describe("toCartLines", () => {
  it("copies catalog fields and skips unknown ids", () => {
    const [line] = toCartLines(
      [
        { offeringId: "sample-x", quantity: 3 },
        { offeringId: "missing", quantity: 1 },
        { offeringId: "sample-x", quantity: 0 },
      ],
      [sample],
    );
    expect(line).toMatchObject({
      offeringId: "sample-x",
      name: "Sample X",
      category: "boat",
      area: "Osage Beach",
      mileMarker: 1,
      unitPriceCents: 1000,
      unit: "day",
      quantity: 3,
      capacity: 4,
      priceKind: "exact",
      offSeason: false,
    });
  });
});

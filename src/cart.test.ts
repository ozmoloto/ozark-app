import { describe, expect, it } from "vitest";
import { cartTotalCents, lineSubtotalCents, removeLine, setLineQuantity, toCartLines } from "./cart";
import type { Offering } from "./types";

const sample: Offering = {
  id: "sample-x",
  name: "Sample X (demo)",
  category: "boat",
  description: "Placeholder boat.",
  unitPriceCents: 1000,
  unit: "day",
  keywords: ["boat"],
  capacity: 4,
};

describe("lineSubtotalCents", () => {
  it("multiplies integer cents by quantity", () => {
    expect(lineSubtotalCents(89000, 2)).toBe(178000);
    expect(lineSubtotalCents(4800, 0)).toBe(0);
  });

  it("rejects fractional and negative values", () => {
    expect(() => lineSubtotalCents(10.5, 1)).toThrow(/unitPriceCents/);
    expect(() => lineSubtotalCents(-1, 1)).toThrow(/unitPriceCents/);
    expect(() => lineSubtotalCents(100, 1.5)).toThrow(/quantity/);
    expect(() => lineSubtotalCents(100, -1)).toThrow(/quantity/);
  });
});

describe("cartTotalCents", () => {
  it("sums line subtotals", () => {
    expect(
      cartTotalCents([
        { unitPriceCents: 24000, quantity: 2 },
        { unitPriceCents: 4800, quantity: 8 },
      ]),
    ).toBe(86400);
  });

  it("is zero for an empty cart", () => {
    expect(cartTotalCents([])).toBe(0);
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
    expect(
      toCartLines(
        [
          { offeringId: "sample-x", quantity: 3 },
          { offeringId: "missing", quantity: 1 },
          { offeringId: "sample-x", quantity: 0 },
        ],
        [sample],
      ),
    ).toEqual([
      {
        offeringId: "sample-x",
        name: "Sample X (demo)",
        description: "Placeholder boat.",
        category: "boat",
        unitPriceCents: 1000,
        unit: "day",
        quantity: 3,
        capacity: 4,
      },
    ]);
  });
});

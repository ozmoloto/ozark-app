import type { CartLine, MatchLine, Offering } from "./types";

function assertCents(unitPriceCents: number): void {
  if (!Number.isInteger(unitPriceCents) || unitPriceCents < 0) {
    throw new Error("unitPriceCents must be a non-negative integer");
  }
}

function assertQuantity(quantity: number): void {
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new Error("quantity must be a non-negative integer");
  }
}

export function lineSubtotalCents(unitPriceCents: number, quantity: number): number {
  assertCents(unitPriceCents);
  assertQuantity(quantity);
  return unitPriceCents * quantity;
}

export function cartTotalCents(
  lines: readonly { unitPriceCents: number; quantity: number }[],
): number {
  return lines.reduce((sum, line) => sum + lineSubtotalCents(line.unitPriceCents, line.quantity), 0);
}

export function setLineQuantity<T extends { offeringId: string; quantity: number }>(
  lines: readonly T[],
  offeringId: string,
  quantity: number,
): T[] {
  assertQuantity(quantity);
  if (!lines.some((line) => line.offeringId === offeringId)) {
    throw new Error(`Unknown cart line: ${offeringId}`);
  }
  if (quantity === 0) return lines.filter((line) => line.offeringId !== offeringId);
  return lines.map((line) => (line.offeringId === offeringId ? { ...line, quantity } : line));
}

export function removeLine<T extends { offeringId: string }>(
  lines: readonly T[],
  offeringId: string,
): T[] {
  return lines.filter((line) => line.offeringId !== offeringId);
}

export function toCartLines(matches: readonly MatchLine[], catalog: readonly Offering[]): CartLine[] {
  const byId = new Map(catalog.map((offering) => [offering.id, offering]));
  const lines: CartLine[] = [];
  for (const match of matches) {
    const offering = byId.get(match.offeringId);
    if (!offering) continue;
    if (!Number.isInteger(match.quantity) || match.quantity < 1) continue;
    lines.push({
      offeringId: offering.id,
      name: offering.name,
      description: offering.description,
      category: offering.category,
      unitPriceCents: offering.unitPriceCents,
      unit: offering.unit,
      quantity: match.quantity,
      capacity: offering.capacity,
    });
  }
  return lines;
}

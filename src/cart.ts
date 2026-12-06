import type { CartLine, MatchLine, Offering, PriceContext, PriceKind } from "./types";
import { isOffSeason } from "./planner/season";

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

export function lineSubtotalCents(unitPriceCents: number | null, quantity: number): number | null {
  if (unitPriceCents === null) return null;
  assertCents(unitPriceCents);
  assertQuantity(quantity);
  return unitPriceCents * quantity;
}

export function cartTotalCents(
  lines: readonly { unitPriceCents: number | null; quantity: number }[],
): number {
  return lines.reduce((sum, line) => sum + (lineSubtotalCents(line.unitPriceCents, line.quantity) ?? 0), 0);
}

export interface CartSummary {
  knownCents: number;
  quoteCount: number;
  startingCount: number;
}

export function cartSummary(
  lines: readonly { unitPriceCents: number | null; quantity: number; priceKind?: PriceKind | null }[],
): CartSummary {
  let quoteCount = 0;
  let startingCount = 0;
  for (const line of lines) {
    if (line.unitPriceCents === null) quoteCount += 1;
    else if (line.priceKind === "starting") startingCount += 1;
  }
  return { knownCents: cartTotalCents(lines), quoteCount, startingCount };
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

export interface ResolvedPrice {
  cents: number | null;
  label: string | null;
  kind: PriceKind | null;
}

export function resolvePrice(offering: Offering, signals: PriceContext): ResolvedPrice {
  if (offering.rates && offering.rates.length > 0 && signals.month) {
    const band = offering.rates.find((item) => item.months.includes(signals.month as number));
    if (band) {
      return {
        cents: signals.weekendRate ? band.weekendCents : band.weekdayCents,
        label: band.label,
        kind: "exact",
      };
    }
  }
  return { cents: offering.unitPriceCents, label: offering.priceLabel, kind: offering.priceKind };
}

const EMPTY_SIGNALS: PriceContext = {
  month: null,
  year: null,
  weekendRate: false,
};

export function lodgingFitNote(
  offering: Pick<Offering, "category" | "capacity">,
  partySize: number | null | undefined,
): string | null {
  if (offering.category !== "lodging" || partySize == null) return null;
  if (offering.capacity === undefined) return `Confirm it sleeps ${partySize}.`;
  return null;
}

export function toCartLines(
  matches: readonly MatchLine[],
  catalog: readonly Offering[],
  signals: PriceContext & { partySize?: number | null } = EMPTY_SIGNALS,
): CartLine[] {
  const byId = new Map(catalog.map((offering) => [offering.id, offering]));
  const lines: CartLine[] = [];
  for (const match of matches) {
    const offering = byId.get(match.offeringId);
    if (!offering) continue;
    if (!Number.isInteger(match.quantity) || match.quantity < 1) continue;
    const price = resolvePrice(offering, signals);
    const season = isOffSeason(offering, signals.month, signals.year);
    const line: CartLine = {
      offeringId: offering.id,
      name: offering.name,
      description: offering.description,
      category: offering.category,
      area: offering.area,
      mileMarker: offering.mileMarker,
      sourceUrl: offering.sourceUrl,
      unitPriceCents: price.cents,
      priceLabel: price.label,
      priceSource: price.cents === null ? null : offering.priceSource,
      priceKind: price.cents === null ? null : price.kind,
      priceNote: offering.priceNote,
      seasonalNote: offering.seasonalNote,
      unit: offering.unit,
      quantity: match.quantity,
      offSeason: season.off,
      offSeasonReason: season.reason,
      limited: offering.limited,
      fitNote: lodgingFitNote(offering, signals.partySize),
    };
    if (offering.capacity !== undefined) line.capacity = offering.capacity;
    lines.push(line);
  }
  return lines;
}

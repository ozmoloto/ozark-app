import { quoteAges, type PartyAges } from "./agePrice";
import type { CartLine, MatchLine, Offering, PriceContext, PriceKind } from "./types";
import { isOffSeason } from "./planner/season";

export const ALL_AGES_PRICE_NOTE = "Per-person price, applies to all ages per source";
export const KID_QUOTE_NOTE = "Quote needed for kids. No child price is published.";

/** A published label that is an adult or 21+ rate, not a price for every age. */
export function adultLabeledPrice(label: string | null | undefined): boolean {
  if (!label) return false;
  return /\badults?\b/i.test(label) || /\b21\s*(?:\+|and older|or older)\b/i.test(label);
}

/**
 * One per-person price, no age bands, and the label is not an adult rate.
 * Kids are charged this figure. An adult label or an age split is not this case.
 */
export function allAgesPersonPrice(
  offering: Pick<Offering, "unit" | "unitPriceCents" | "priceLabel" | "ageTiers">,
): boolean {
  if (offering.unit !== "person" || offering.unitPriceCents == null) return false;
  if ((offering.ageTiers ?? []).length > 0) return false;
  if (adultLabeledPrice(offering.priceLabel)) return false;
  return true;
}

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

export function lineCharge(line: {
  unitPriceCents: number | null;
  quantity: number;
  chargeMinCents?: number | null;
  chargeMaxCents?: number | null;
}): { min: number; max: number } | null {
  if (line.chargeMinCents != null && line.chargeMaxCents != null) {
    return { min: line.chargeMinCents, max: line.chargeMaxCents };
  }
  const subtotal = lineSubtotalCents(line.unitPriceCents, line.quantity);
  if (subtotal === null) return null;
  return { min: subtotal, max: subtotal };
}

export function cartTotalCents(
  lines: readonly { unitPriceCents: number | null; quantity: number; chargeMinCents?: number | null }[],
): number {
  return lines.reduce((sum, line) => sum + (lineCharge(line)?.min ?? 0), 0);
}

export interface CartSummary {
  knownCents: number;
  knownMaxCents: number;
  quoteCount: number;
  startingCount: number;
}

export function cartSummary(
  lines: readonly {
    unitPriceCents: number | null;
    quantity: number;
    priceKind?: PriceKind | null;
    chargeMinCents?: number | null;
    chargeMaxCents?: number | null;
  }[],
): CartSummary {
  let knownCents = 0;
  let knownMaxCents = 0;
  let quoteCount = 0;
  let startingCount = 0;
  for (const line of lines) {
    const charge = lineCharge(line);
    if (!charge) {
      quoteCount += 1;
      continue;
    }
    knownCents += charge.min;
    knownMaxCents += charge.max;
    if (line.priceKind === "starting" && charge.min === charge.max) startingCount += 1;
  }
  return { knownCents, knownMaxCents, quoteCount, startingCount };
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

const EMPTY_SIGNALS: PriceContext & PartyAges = {
  month: null,
  year: null,
  weekendRate: false,
  adults: null,
  kids: null,
  ageMin: null,
  ageMax: null,
  childAges: null,
};

export function repriceChildAges(
  lines: readonly CartLine[],
  catalog: readonly Offering[],
  signals: PriceContext & Partial<PartyAges> & { partySize?: number | null },
  childAges: readonly (number | null)[],
): CartLine[] {
  return toCartLines(
    lines.map((line) => ({ offeringId: line.offeringId, quantity: line.quantity })),
    catalog,
    { ...signals, childAges },
  );
}

export function lodgingFitNote(
  offering: Pick<Offering, "category" | "capacity">,
  partySize: number | null | undefined,
): string | null {
  if (offering.category !== "lodging" || partySize == null) return null;
  if (offering.capacity === undefined) return `Confirm it sleeps ${partySize}.`;
  return null;
}

export function stopFitNote(
  offering: Pick<Offering, "category" | "capacity" | "keywords" | "capacityUnconfirmed">,
  partySize: number | null | undefined,
): string | null {
  const lodging = lodgingFitNote(offering, partySize);
  if (lodging) return lodging;
  if (offering.category === "ride" && partySize != null) {
    if (offering.capacity === undefined) {
      return offering.capacityUnconfirmed
        ? "Capacity unconfirmed. This plan does not claim it fits the group."
        : `Confirm it seats ${partySize}.`;
    }
    if (offering.capacity >= partySize) return `Seats ${offering.capacity}, which covers a group of ${partySize}.`;
  }
  if (
    offering.category === "boat" &&
    partySize != null &&
    offering.capacity === undefined &&
    offering.capacityUnconfirmed
  ) {
    return "Capacity unconfirmed. This plan does not claim it fits the group.";
  }
  if (offering.keywords.some((keyword) => keyword.trim().toLowerCase() === "optional")) {
    return "Optional 21+ stop. Cover: quote needed.";
  }
  return null;
}

export function toCartLines(
  matches: readonly MatchLine[],
  catalog: readonly Offering[],
  signals: PriceContext & Partial<PartyAges> & { partySize?: number | null } = EMPTY_SIGNALS,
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
      fitNote: stopFitNote(offering, signals.partySize),
      tierSlices: null,
      chargeMinCents: null,
      chargeMaxCents: null,
      tierNote: null,
      agePrompt: null,
    };
    const ages = quoteAges(offering, price.cents, {
      adults: signals.adults ?? null,
      kids: signals.kids ?? null,
      ageMin: signals.ageMin ?? null,
      ageMax: signals.ageMax ?? null,
      childAges: signals.childAges ?? null,
    });
    if (ages && ages.mode !== "unpriced") {
      line.tierSlices = ages.slices;
      line.chargeMinCents = ages.minCents;
      line.chargeMaxCents = ages.maxCents;
      line.tierNote = ages.note;
      line.agePrompt = ages.prompt;
    } else if (ages?.mode === "unpriced") {
      line.unitPriceCents = null;
      line.priceKind = null;
      line.tierNote = ages.note;
      line.agePrompt = ages.prompt;
    }
    if ((signals.kids ?? 0) > 0 && offering.unit === "person" && line.chargeMinCents == null && !line.tierNote) {
      if (allAgesPersonPrice(offering) && line.unitPriceCents != null) {
        line.tierNote = ALL_AGES_PRICE_NOTE;
      } else if (adultLabeledPrice(offering.priceLabel) || offering.requiresKidQuote || (offering.ageTiers ?? []).length > 0) {
        line.unitPriceCents = null;
        line.priceKind = null;
        line.priceSource = null;
        line.tierNote = KID_QUOTE_NOTE;
      }
    }
    if (offering.capacity !== undefined) line.capacity = offering.capacity;
    if (offering.verificationStatus) line.verificationStatus = offering.verificationStatus;
    if (offering.lastChecked) line.lastChecked = offering.lastChecked;
    if (offering.stale) line.stale = true;
    if (offering.capacityUnconfirmed) line.capacityUnconfirmed = true;
    if (offering.phone) line.phone = offering.phone;
    if (offering.hoursText) line.hoursText = offering.hoursText;
    lines.push(line);
  }
  return lines;
}

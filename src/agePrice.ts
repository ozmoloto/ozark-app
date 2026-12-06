import { formatUsdSpan } from "./format";
import type { AgeTier, Offering, TierSlice } from "./types";

export const AGE_PROMPT = "Enter each child's age for an exact total.";

export interface PartyAges {
  adults: number | null;
  kids: number | null;
  ageMin: number | null;
  ageMax: number | null;
  childAges: readonly (number | null)[] | null;
}

export interface AgeQuote {
  mode: "exact" | "range" | "unpriced";
  slices: TierSlice[];
  minCents: number | null;
  maxCents: number | null;
  note: string | null;
  prompt: string | null;
}

const LOOSE_SPAN = 130;

function span(tier: AgeTier): number {
  return (tier.maxAge ?? LOOSE_SPAN) - (tier.minAge ?? 0);
}

function specifiedBounds(tier: AgeTier): number {
  return (tier.minAge === null ? 0 : 1) + (tier.maxAge === null ? 0 : 1);
}

/** The narrowest published band that contains this age. */
export function tierForAge(tiers: readonly AgeTier[], age: number): AgeTier | null {
  const hits = tiers.filter(
    (tier) => (tier.minAge === null || age >= tier.minAge) && (tier.maxAge === null || age <= tier.maxAge),
  );
  hits.sort((left, right) => span(left) - span(right) || specifiedBounds(right) - specifiedBounds(left));
  return hits[0] ?? null;
}

function adultBaseCents(tiers: readonly AgeTier[], resolvedCents: number | null): number | null {
  const adult = tiers.find((tier) => tier.name === "adult" && tier.fractionOfAdult === null);
  if (adult?.priceCents != null) return adult.priceCents;
  return resolvedCents;
}

function tierCents(tier: AgeTier, adultCents: number | null): number | null {
  if (tier.priceCents != null) return tier.priceCents;
  if (tier.fractionOfAdult != null && adultCents != null) {
    const scaled = Math.round(adultCents * tier.fractionOfAdult);
    return Math.max(scaled, tier.minimumCents ?? 0);
  }
  return adultCents;
}

function slicesFrom(items: readonly { label: string; cents: number }[]): TierSlice[] {
  const grouped = new Map<string, TierSlice>();
  for (const item of items) {
    const current = grouped.get(item.label);
    if (current) current.quantity += 1;
    else grouped.set(item.label, { label: item.label, quantity: 1, unitPriceCents: item.cents });
  }
  return [...grouped.values()].sort(
    (left, right) => right.unitPriceCents - left.unitPriceCents || left.label.localeCompare(right.label),
  );
}

function exactChildAges(party: PartyAges): number[] | null {
  const kids = party.kids ?? 0;
  if (kids < 1) return [];
  const entered = party.childAges ?? [];
  const complete =
    entered.length >= kids &&
    entered.slice(0, kids).every((age) => age != null && Number.isInteger(age) && age >= 0 && age <= 120);
  if (complete) return entered.slice(0, kids) as number[];
  if (party.ageMin != null && party.ageMax != null && party.ageMin === party.ageMax) {
    return Array.from({ length: kids }, () => party.ageMin as number);
  }
  return null;
}

/**
 * Price one person-priced listing from published age tiers.
 * Returns null when the request does not name adults or kids, so a plain party size stays on the adult rate.
 */
export function quoteAges(
  offering: Pick<Offering, "ageTiers" | "unit">,
  resolvedCents: number | null,
  party: PartyAges,
): AgeQuote | null {
  const tiers = offering.ageTiers;
  if (!tiers || tiers.length === 0 || offering.unit !== "person") return null;
  if (party.adults == null && party.kids == null) return null;

  const adults = party.adults ?? 0;
  const kids = party.kids ?? 0;
  const base = adultBaseCents(tiers, resolvedCents);
  const adultTier = tiers.find((tier) => tier.name === "adult");
  const adultCents = adultTier ? tierCents(adultTier, base) : base;
  const adultLabel = adultTier?.label ?? "adult";
  if (adults > 0 && adultCents == null) {
    return { mode: "unpriced", slices: [], minCents: null, maxCents: null, note: null, prompt: null };
  }

  const knownChildren = exactChildAges(party);
  if (knownChildren) {
    const priced: { label: string; cents: number }[] = [];
    for (let index = 0; index < adults; index += 1) {
      priced.push({ label: adultLabel, cents: adultCents as number });
    }
    for (const age of knownChildren) {
      const tier = tierForAge(tiers, age);
      const cents = tier ? tierCents(tier, base) : null;
      if (!tier || cents == null) {
        return {
          mode: "unpriced",
          slices: [],
          minCents: null,
          maxCents: null,
          note: `The page does not publish a rate for age ${age}.`,
          prompt: null,
        };
      }
      priced.push({ label: tier.label, cents });
    }
    const slices = slicesFrom(priced);
    const total = slices.reduce((sum, slice) => sum + slice.unitPriceCents * slice.quantity, 0);
    return { mode: "exact", slices, minCents: total, maxCents: total, note: null, prompt: null };
  }

  if (party.ageMin == null || party.ageMax == null || party.ageMin > party.ageMax) {
    if (kids < 1) {
      const total = adults * (adultCents as number);
      return {
        mode: "exact",
        slices: adults > 0 ? [{ label: adultLabel, quantity: adults, unitPriceCents: adultCents as number }] : [],
        minCents: total,
        maxCents: total,
        note: null,
        prompt: null,
      };
    }
    const open = pricesForAges(tiers, base, 0, 120);
    if (!open) {
      return {
        mode: "unpriced",
        slices: [],
        minCents: null,
        maxCents: null,
        note: "The page does not publish a rate for every age.",
        prompt: AGE_PROMPT,
      };
    }
    return childRange(adults, adultLabel, adultCents as number, kids, open.min, open.max);
  }

  const open = pricesForAges(tiers, base, party.ageMin, party.ageMax);
  if (!open) {
    return {
      mode: "unpriced",
      slices: [],
      minCents: null,
      maxCents: null,
      note: `The page does not publish a rate for every age from ${party.ageMin} to ${party.ageMax}.`,
      prompt: AGE_PROMPT,
    };
  }
  if (open.min === open.max) {
    const priced: { label: string; cents: number }[] = [];
    for (let index = 0; index < adults; index += 1) priced.push({ label: adultLabel, cents: adultCents as number });
    const only = tierForAge(tiers, party.ageMin);
    const label = only?.label ?? "child";
    for (let index = 0; index < kids; index += 1) priced.push({ label, cents: open.min });
    const total = adults * (adultCents as number) + kids * open.min;
    return { mode: "exact", slices: slicesFrom(priced), minCents: total, maxCents: total, note: null, prompt: null };
  }
  return childRange(adults, adultLabel, adultCents as number, kids, open.min, open.max);
}

function pricesForAges(
  tiers: readonly AgeTier[],
  base: number | null,
  minAge: number,
  maxAge: number,
): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  for (let age = minAge; age <= maxAge; age += 1) {
    const tier = tierForAge(tiers, age);
    const cents = tier ? tierCents(tier, base) : null;
    if (cents == null) return null;
    if (cents < min) min = cents;
    if (cents > max) max = cents;
  }
  return { min, max };
}

function childRange(
  adults: number,
  adultLabel: string,
  adultCents: number,
  kids: number,
  childMin: number,
  childMax: number,
): AgeQuote {
  const minCents = adults * adultCents + kids * childMin;
  const maxCents = adults * adultCents + kids * childMax;
  const slices: TierSlice[] = adults > 0 ? [{ label: adultLabel, quantity: adults, unitPriceCents: adultCents }] : [];
  const note = `${formatUsdSpan(childMin, childMax)} per child depending on age, total ${formatUsdSpan(minCents, maxCents)}`;
  return { mode: "range", slices, minCents, maxCents, note, prompt: AGE_PROMPT };
}

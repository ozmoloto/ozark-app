import {
  ALL_AGES_PRICE_NOTE,
  adultLabeledPrice,
  allAgesPersonPrice,
  cartSummary,
  KID_QUOTE_NOTE,
  repriceChildAges,
} from "./cart";
import { parseRequest, requestWantsCategory } from "./match";
import { groupItinerary } from "./planner/itinerary";
import { planTrip, type TripPlan } from "./planner/keywordPlanner";
import type { CartLine, Category, Offering } from "./types";
import { APP_ID_ALIASES, demoName } from "../server/convert";

const NIGHT_ORDER = ["roxie", "santa monkey", "dog days", "backwater", "club gq", "flirt"];

export interface CatalogOffering extends Offering {
  vendorId: string;
  origin: "hub" | "app";
  past: boolean;
  listed: boolean;
  mergedFrom: string[];
  sameVendorAs: string[];
}

export interface PlanResult {
  plan: TripPlan;
  audit: {
    demoListings: string[];
    capacityClaimsWithoutSource: string[];
    adultPriceChargedToKid: string[];
    unlabeledUnconfirmed: string[];
  };
}

export function publicOfferings(rows: readonly CatalogOffering[]): CatalogOffering[] {
  return rows.filter((row) => {
    if (!row.listed || row.past || demoName(row.name)) return false;
    if (row.sourceUrl) return true;
    return row.verificationStatus === "unconfirmed";
  });
}

/**
 * An app row leaves a plan only when an explicit link points at a hub record:
 * an app-to-hub alias, same_vendor_as, or a prefixed merged_from id.
 * A shared name is not a link. Hub records linked to each other stay separate.
 */
export function linkedHubId(row: CatalogOffering, byId: ReadonlyMap<string, CatalogOffering>): string | null {
  if (row.origin !== "app") return null;
  const mapped = APP_ID_ALIASES[row.id];
  const mappedRow = mapped ? byId.get(mapped) : undefined;
  if (mappedRow?.origin === "hub") return mappedRow.id;
  for (const target of row.sameVendorAs) {
    const other = byId.get(target);
    if (other?.origin === "hub") return other.id;
  }
  for (const other of byId.values()) {
    if (other.origin !== "hub" || other.id === row.id) continue;
    if (other.sameVendorAs.includes(row.id)) return other.id;
    const prefixed = aliasKeys(other).filter((key) => key.includes("--") || key.includes(":"));
    if (prefixed.includes(row.id)) return other.id;
  }
  return null;
}

export function catalogForPlan(rows: readonly CatalogOffering[]): CatalogOffering[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return rows.filter((row) => linkedHubId(row, byId) === null);
}

export function planVendorKey(offeringId: string, rows: readonly CatalogOffering[]): string {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const row = byId.get(offeringId);
  if (!row) return offeringId;
  return linkedHubId(row, byId) ?? row.id;
}

function aliasKeys(row: CatalogOffering): string[] {
  const hub = row.vendorId.includes(":") ? row.vendorId.slice(0, row.vendorId.indexOf(":")) : "";
  const keys: string[] = [];
  for (const oldId of row.mergedFrom) {
    if (!oldId) continue;
    keys.push(oldId);
    if (hub && !oldId.includes("--") && !oldId.includes(":")) {
      keys.push(`${hub}--${oldId}`);
      keys.push(`${hub}:${oldId}`);
    }
  }
  return keys;
}

/** Resolve a current id or a merged_from / app alias. same_vendor_as ids are not folded in. */
export function findCatalogOffering(
  rows: readonly CatalogOffering[],
  requested: string,
): { offering: CatalogOffering; redirectedFrom: string | null } | null {
  const direct = rows.find((row) => row.id === requested || row.vendorId === requested);
  if (direct) return { offering: direct, redirectedFrom: null };
  const mapped = APP_ID_ALIASES[requested];
  if (mapped) {
    const target = rows.find((row) => row.id === mapped || row.vendorId === mapped);
    if (target) return { offering: target, redirectedFrom: requested };
  }
  const hit = rows.find((row) => aliasKeys(row).includes(requested) && row.id !== requested && row.vendorId !== requested);
  if (!hit) return null;
  return { offering: hit, redirectedFrom: requested };
}

function nightRank(name: string): number {
  const normalized = name.toLowerCase();
  const index = NIGHT_ORDER.findIndex((key) => normalized.includes(key));
  return index < 0 ? NIGHT_ORDER.length : index;
}

function fitRank(offering: CatalogOffering, partySize: number | null): number {
  if (!partySize || offering.capacity == null) return 1;
  return offering.capacity >= partySize ? 0 : 2;
}

export function plannerCatalog(rows: readonly CatalogOffering[], partySize: number | null, kids: number): CatalogOffering[] {
  const eligible = publicOfferings(rows).filter((row) => !row.closed);
  const withoutAdultOnly =
    kids > 0
      ? eligible.filter((row) => !row.keywords.some((keyword) => keyword === "optional" || keyword === "gentlemen"))
      : eligible;
  const group = (category: Category) =>
    withoutAdultOnly
      .filter((row) => row.category === category)
      .sort((left, right) => {
        if (category === "nightlife") return nightRank(left.name) - nightRank(right.name) || left.name.localeCompare(right.name);
        if (category === "ride" || category === "boat") {
          return fitRank(left, partySize) - fitRank(right, partySize) || left.name.localeCompare(right.name);
        }
        const quality = (row: CatalogOffering) =>
          (row.winterCaution ? 4 : 0) + (row.verificationStatus === "unconfirmed" ? 2 : 0) + (row.stale ? 1 : 0);
        return quality(left) - quality(right) || left.name.localeCompare(right.name);
      });
  const categories: Category[] = ["lodging", "boat", "marina", "dining", "activity", "nightlife", "ride", "event"];
  return categories.flatMap((category) => group(category));
}

function childAgesFrom(text: string, supplied: readonly (number | null)[] | undefined): (number | null)[] | null {
  if (supplied && supplied.length > 0) return [...supplied];
  const match = text.toLowerCase().match(/\bages?\s+(\d{1,2})\s+and\s+(\d{1,2})\b/);
  if (!match?.[1] || !match[2]) return null;
  return [Number(match[1]), Number(match[2])];
}

export function planFromCatalog(
  text: string,
  rows: readonly CatalogOffering[],
  party?: { adults?: number; childAges?: (number | null)[] },
  dates?: string[],
): PlanResult {
  let query = text.trim();
  if (party?.adults != null && !/\badults?\b/i.test(query)) {
    const kids = party.childAges?.length ?? 0;
    query += kids > 0 ? `. ${party.adults} adults and ${kids} kids` : `. ${party.adults} adults`;
  }
  if (party?.childAges && party.childAges.length > 0 && !/\bages?\b/i.test(query)) {
    const ages = party.childAges.filter((age): age is number => age != null);
    if (ages.length > 0) query += ` ages ${ages.join(" and ")}`;
  }
  for (const date of dates ?? []) {
    if (!query.toLowerCase().includes(date.toLowerCase())) query += `. ${date}`;
  }
  const signals = parseRequest(query);
  const kids = party?.childAges?.length || signals.kids || 0;
  const partySize = party?.adults != null ? party.adults + (party.childAges?.length ?? signals.kids ?? 0) : signals.partySize;
  const catalog = plannerCatalog(catalogForPlan(rows), partySize, kids);
  let plan = planTrip(query, catalog);
  const ages = childAgesFrom(query, party?.childAges);
  if (ages && ages.length > 0) {
    const lines = repriceChildAges(plan.lines, catalog, plan, ages);
    const totals = cartSummary(lines);
    plan = {
      ...plan,
      lines,
      knownCents: totals.knownCents,
      knownMaxCents: totals.knownMaxCents,
      quoteCount: totals.quoteCount,
      startingCount: totals.startingCount,
      agePrompt: lines.find((line) => line.agePrompt)?.agePrompt ?? null,
    };
  }
  if ((plan.kids ?? 0) > 0) {
    plan = {
      ...plan,
      lines: plan.lines.map((line) => annotateKids(line)),
    };
  }
  const lines = plan.lines.filter((line) => requestWantsCategory(query, line.category));
  const totals = cartSummary(lines);
  plan = {
    ...plan,
    lines,
    dayPlans: groupItinerary(query, lines, signals),
    knownCents: totals.knownCents,
    knownMaxCents: totals.knownMaxCents,
    quoteCount: totals.quoteCount,
    startingCount: totals.startingCount,
    offSeasonCount: lines.filter((line) => line.offSeason || line.limited).length,
  };
  return { plan, audit: auditPlan(plan, catalog) };
}

function annotateKids(line: CartLine): CartLine {
  if (line.tierNote || (line.tierSlices && line.tierSlices.length > 0)) return line;
  if (line.unit === "person" && line.unitPriceCents != null && !adultLabeledPrice(line.priceLabel)) {
    return { ...line, tierNote: ALL_AGES_PRICE_NOTE };
  }
  if (line.unit === "person" || line.unitPriceCents == null) {
    return { ...line, tierNote: KID_QUOTE_NOTE };
  }
  return line;
}

export function auditPlan(plan: TripPlan, catalog: readonly Offering[]): PlanResult["audit"] {
  const byId = new Map(catalog.map((offering) => [offering.id, offering]));
  const demoListings: string[] = [];
  const capacityClaimsWithoutSource: string[] = [];
  const adultPriceChargedToKid: string[] = [];
  const unlabeledUnconfirmed: string[] = [];
  for (const line of plan.lines) {
    const offering = byId.get(line.offeringId);
    if (demoName(line.name) || (offering && demoName(offering.name))) demoListings.push(line.offeringId);
    const sourced = Boolean(offering?.capacitySourceUrl);
    if (line.capacity != null && !sourced) capacityClaimsWithoutSource.push(line.offeringId);
    if (line.fitNote && /seats \d+|covers a group of/i.test(line.fitNote) && !sourced) {
      capacityClaimsWithoutSource.push(line.offeringId);
    }
    if ((plan.kids ?? 0) > 0 && line.unit === "person" && line.unitPriceCents != null) {
      const childPrice = (offering?.ageTiers ?? []).some(
        (tier) => tier.name !== "adult" && (tier.priceCents != null || tier.fractionOfAdult != null),
      );
      const allAges = offering ? allAgesPersonPrice(offering) : line.tierNote === ALL_AGES_PRICE_NOTE;
      const labeledAdult = adultLabeledPrice(line.priceLabel) || (offering ? adultLabeledPrice(offering.priceLabel) : false);
      if (labeledAdult || (!childPrice && !allAges)) adultPriceChargedToKid.push(line.offeringId);
    }
    if (offering?.verificationStatus === "unconfirmed" && line.verificationStatus !== "unconfirmed") {
      unlabeledUnconfirmed.push(line.offeringId);
    }
  }
  return { demoListings, capacityClaimsWithoutSource, adultPriceChargedToKid, unlabeledUnconfirmed };
}

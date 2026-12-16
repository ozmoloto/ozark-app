import { randomUUID } from "node:crypto";
import type { AgeTier, CartLine, Category, Offering, PriceKind, RateBand, Unit } from "../src/types";
import { ALL_AGES_PRICE_NOTE, adultLabeledPrice, allAgesPersonPrice, cartSummary, KID_QUOTE_NOTE, repriceChildAges } from "../src/cart";
import { parseRequest, requestWantsCategory } from "../src/match";
import { groupItinerary } from "../src/planner/itinerary";
import { planTrip, type TripPlan } from "../src/planner/keywordPlanner";
import type { Db } from "./db";
import {
  APP_ID_ALIASES,
  buildSeed,
  chicagoToday,
  demoName,
  isStale,
  shownText,
  type BandRow,
  type OfferingRow,
  type PriceRow,
  type Seed,
  type VendorRow,
} from "./convert";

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

function json(value: unknown): string {
  return JSON.stringify(value ?? null);
}

function asObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return {};
}

function asArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function dateOnly(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const match = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}

function intOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isInteger(number) ? number : null;
}

function numOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

async function insertVendor(db: Db, row: VendorRow): Promise<void> {
  await db.query(
    `INSERT INTO vendors (
      id, name, category, record_type, bookability_text, phone, email, website, booking_url,
      address, town, road, arm, mile_marker_text, mile_marker, location_detail, hours_text,
      status, notes, tags, source_url, last_checked, extra, verification_status, verification_note,
      closed, new_record, merged_from, same_vendor_as, origin, listed, raw
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,
      $10,$11,$12,$13,$14,$15,$16,$17,
      $18,$19,$20::jsonb,$21,$22,$23::jsonb,$24,$25,
      $26,$27,$28::jsonb,$29::jsonb,$30,$31,$32::jsonb
    )`,
    [
      row.id, row.name, row.category, row.record_type, row.bookability_text, row.phone, row.email, row.website,
      row.booking_url, row.address, row.town, row.road, row.arm, row.mile_marker_text, row.mile_marker,
      row.location_detail, row.hours_text, row.status, row.notes, json(row.tags), row.source_url, row.last_checked,
      json(row.extra), row.verification_status, row.verification_note, row.closed, row.new_record, json(row.merged_from),
      json(row.same_vendor_as), row.origin, row.listed, json(row.raw),
    ],
  );
}

async function insertOffering(db: Db, row: OfferingRow): Promise<void> {
  await db.query(
    `INSERT INTO offerings (
      id, vendor_id, app_category, name, description, keywords, featured, unit, price_kind, price_label,
      price_note, price_source_url, price_cents, capacity, capacity_source_url, capacity_text,
      capacity_unconfirmed, requires_kid_quote, rates_kids, closed_months, reopen_on, winter_caution,
      limited, seasonal_note, start_date, end_date, past, source_url, last_checked, active, area, origin,
      verification_status, hours_text, phone, closed
    ) VALUES (
      $1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,
      $11,$12,$13,$14,$15,$16,
      $17,$18,$19,$20::jsonb,$21,$22,
      $23,$24,$25,$26,$27,$28,$29,$30,$31,$32,
      $33,$34,$35,$36
    )`,
    [
      row.id, row.vendor_id, row.app_category, row.name, row.description, json(row.keywords), row.featured, row.unit,
      row.price_kind, row.price_label, row.price_note, row.price_source_url, row.price_cents, row.capacity,
      row.capacity_source_url, row.capacity_text, row.capacity_unconfirmed, row.requires_kid_quote, row.rates_kids,
      row.closed_months ? json(row.closed_months) : null, row.reopen_on, row.winter_caution, row.limited,
      row.seasonal_note, row.start_date, row.end_date, row.past, row.source_url, row.last_checked, row.active,
      row.area, row.origin, row.verification_status, row.hours_text, row.phone, row.closed,
    ],
  );
}

async function insertPrice(db: Db, row: PriceRow): Promise<void> {
  await db.query(
    `INSERT INTO offering_prices (
      offering_id, audience, label, min_age, max_age, price_cents, fraction_of_adult, minimum_cents, source_url, checked_on
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      row.offering_id, row.audience, row.label, row.min_age, row.max_age, row.price_cents, row.fraction_of_adult,
      row.minimum_cents, row.source_url, row.checked_on,
    ],
  );
}

async function insertBand(db: Db, row: BandRow): Promise<void> {
  await db.query(
    `INSERT INTO rate_bands (offering_id, months, weekday_cents, weekend_cents, label)
     VALUES ($1,$2::jsonb,$3,$4,$5)`,
    [row.offering_id, json(row.months), row.weekday_cents, row.weekend_cents, row.label],
  );
}

export async function replaceSeed(db: Db, seed: Seed): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.exec("DELETE FROM quote_requests");
    await tx.exec("DELETE FROM rate_bands");
    await tx.exec("DELETE FROM offering_prices");
    await tx.exec("DELETE FROM offerings");
    await tx.exec("DELETE FROM vendors");
    for (const vendor of seed.vendors) await insertVendor(tx, vendor);
    for (const offering of seed.offerings) await insertOffering(tx, offering);
    for (const price of seed.prices) await insertPrice(tx, price);
    for (const band of seed.bands) await insertBand(tx, band);
  });
}

export async function seedIfEmpty(db: Db, root: string): Promise<{ seeded: boolean; vendors: number; offerings: number }> {
  const existing = await db.query<{ count: string }>("SELECT count(*)::text AS count FROM vendors");
  const count = Number(existing[0]?.count ?? 0);
  if (count > 0) {
    const offers = await db.query<{ count: string }>("SELECT count(*)::text AS count FROM offerings");
    return { seeded: false, vendors: count, offerings: Number(offers[0]?.count ?? 0) };
  }
  const seed = buildSeed(root);
  await replaceSeed(db, seed);
  return { seeded: true, vendors: seed.vendors.length, offerings: seed.offerings.length };
}

interface JoinedOffering {
  id: string;
  vendor_id: string;
  app_category: string;
  name: string;
  description: string;
  keywords: unknown;
  featured: boolean;
  unit: string | null;
  price_kind: string | null;
  price_label: string | null;
  price_note: string | null;
  price_source_url: string | null;
  price_cents: number | null;
  capacity: number | null;
  capacity_source_url: string | null;
  capacity_unconfirmed: boolean;
  requires_kid_quote: boolean;
  closed_months: unknown;
  reopen_on: unknown;
  winter_caution: boolean;
  limited: boolean;
  seasonal_note: string | null;
  start_date: unknown;
  end_date: unknown;
  past: boolean;
  source_url: string | null;
  last_checked: unknown;
  area: string | null;
  origin: "hub" | "app";
  verification_status: string | null;
  hours_text: string | null;
  phone: string | null;
  closed: boolean;
  listed: boolean;
  mile_marker: unknown;
  merged_from: unknown;
  same_vendor_as: unknown;
  rates_kids: string | null;
}

function toOffering(row: JoinedOffering, tiers: AgeTier[], bands: RateBand[], today: string): CatalogOffering {
  const lastChecked = dateOnly(row.last_checked);
  const category = row.app_category as Category;
  const offering: CatalogOffering = {
    id: row.id,
    vendorId: row.vendor_id,
    name: row.name,
    category,
    area: row.area ?? "Area not published",
    mileMarker: numOrNull(row.mile_marker),
    description: row.description,
    sourceUrl: row.source_url ?? "",
    verifiedOn: lastChecked ?? "",
    unitPriceCents: intOrNull(row.price_cents),
    priceSource: row.price_source_url,
    unit: (row.unit as Unit | null) ?? null,
    priceLabel: row.price_label,
    priceKind: (row.price_kind as PriceKind | null) ?? null,
    priceNote: shownText(row.price_note),
    rates: bands.length > 0 ? bands : null,
    seasonalNote: row.seasonal_note,
    closedMonths: (() => {
      const months = asArray<number>(row.closed_months).filter((month) => Number.isInteger(month));
      return months.length > 0 ? months : null;
    })(),
    reopenOn: dateOnly(row.reopen_on),
    winterCaution: row.winter_caution === true,
    limited: row.limited === true,
    keywords: asArray<string>(row.keywords).filter((keyword) => typeof keyword === "string"),
    ageTiers: tiers.length > 0 ? tiers : null,
    featured: row.featured === true,
    verificationStatus: row.verification_status,
    lastChecked,
    stale: isStale(lastChecked, today),
    capacityUnconfirmed: row.capacity_unconfirmed === true,
    capacitySourceUrl: row.capacity_source_url,
    requiresKidQuote: row.requires_kid_quote === true,
    phone: row.phone,
    hoursText: shownText(row.hours_text),
    closed: row.closed === true,
    past: row.past === true,
    origin: row.origin,
    listed: row.listed === true,
    mergedFrom: asArray<string>(row.merged_from).filter((item) => typeof item === "string"),
    sameVendorAs: asArray<string>(row.same_vendor_as).filter((item) => typeof item === "string"),
  };
  const capacity = intOrNull(row.capacity);
  if (capacity !== null && row.capacity_source_url) offering.capacity = capacity;
  offering.seasonalNote = shownText(offering.seasonalNote);
  return offering;
}

export async function loadOfferings(db: Db, today = chicagoToday()): Promise<CatalogOffering[]> {
  const rows = await db.query<JoinedOffering>(
    `SELECT o.*, v.listed, v.mile_marker, v.merged_from, v.same_vendor_as
     FROM offerings o
     JOIN vendors v ON v.id = o.vendor_id
     ORDER BY o.app_category, o.name`,
  );
  const priceRows = await db.query<Record<string, unknown>>("SELECT * FROM offering_prices ORDER BY id");
  const bandRows = await db.query<Record<string, unknown>>("SELECT * FROM rate_bands ORDER BY id");
  const tiers = new Map<string, AgeTier[]>();
  for (const price of priceRows) {
    const id = String(price.offering_id);
    const list = tiers.get(id) ?? [];
    list.push({
      name: price.audience as AgeTier["name"],
      label: String(price.label),
      minAge: intOrNull(price.min_age),
      maxAge: intOrNull(price.max_age),
      priceCents: intOrNull(price.price_cents),
      fractionOfAdult: numOrNull(price.fraction_of_adult),
      minimumCents: intOrNull(price.minimum_cents),
    });
    tiers.set(id, list);
  }
  const bands = new Map<string, RateBand[]>();
  for (const band of bandRows) {
    const id = String(band.offering_id);
    const list = bands.get(id) ?? [];
    list.push({
      months: asArray<number>(band.months).filter((month) => Number.isInteger(month)),
      weekdayCents: intOrNull(band.weekday_cents) ?? 0,
      weekendCents: intOrNull(band.weekend_cents) ?? 0,
      label: String(band.label),
    });
    bands.set(id, list);
  }
  return rows.map((row) => toOffering(row, tiers.get(row.id) ?? [], bands.get(row.id) ?? [], today));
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

export async function exportDatabase(db: Db): Promise<Record<string, unknown>> {
  const vendors = await db.query("SELECT * FROM vendors ORDER BY id");
  const offerings = await db.query("SELECT * FROM offerings ORDER BY id");
  const offeringPrices = await db.query("SELECT * FROM offering_prices ORDER BY id");
  const rateBands = await db.query("SELECT * FROM rate_bands ORDER BY id");
  const quoteRequests = await db.query("SELECT * FROM quote_requests ORDER BY created_at");
  return {
    exported_at: new Date().toISOString(),
    tables: {
      vendors,
      offerings,
      offering_prices: offeringPrices,
      rate_bands: rateBands,
      quote_requests: quoteRequests,
    },
  };
}

function isRow(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function importDatabase(db: Db, body: unknown): Promise<{ vendors: number; offerings: number }> {
  if (!isRow(body) || !isRow(body.tables)) throw new Error("Import body needs a tables object.");
  const tables = body.tables;
  const vendors = Array.isArray(tables.vendors) ? tables.vendors.filter(isRow) : [];
  const offerings = Array.isArray(tables.offerings) ? tables.offerings.filter(isRow) : [];
  const prices = Array.isArray(tables.offering_prices) ? tables.offering_prices.filter(isRow) : [];
  const bands = Array.isArray(tables.rate_bands) ? tables.rate_bands.filter(isRow) : [];
  const quotes = Array.isArray(tables.quote_requests) ? tables.quote_requests.filter(isRow) : [];
  if (vendors.length === 0 || offerings.length === 0) throw new Error("Import needs vendors and offerings.");
  await db.transaction(async (tx) => {
    await tx.exec("DELETE FROM quote_requests");
    await tx.exec("DELETE FROM rate_bands");
    await tx.exec("DELETE FROM offering_prices");
    await tx.exec("DELETE FROM offerings");
    await tx.exec("DELETE FROM vendors");
    for (const row of vendors) {
      await insertVendor(tx, vendorFromExport(row));
    }
    for (const row of offerings) {
      await insertOffering(tx, offeringFromExport(row));
    }
    for (const row of prices) {
      await tx.query(
        `INSERT INTO offering_prices (
          offering_id, audience, label, min_age, max_age, price_cents, fraction_of_adult, minimum_cents, source_url, checked_on
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          row.offering_id, row.audience, row.label, intOrNull(row.min_age), intOrNull(row.max_age), intOrNull(row.price_cents),
          numOrNull(row.fraction_of_adult), intOrNull(row.minimum_cents), row.source_url ?? null, dateOnly(row.checked_on),
        ],
      );
    }
    for (const row of bands) {
      await insertBand(tx, {
        offering_id: String(row.offering_id),
        months: asArray<number>(row.months),
        weekday_cents: intOrNull(row.weekday_cents) ?? 0,
        weekend_cents: intOrNull(row.weekend_cents) ?? 0,
        label: String(row.label ?? ""),
      });
    }
    for (const row of quotes) {
      await tx.query("INSERT INTO quote_requests (id, created_at, body) VALUES ($1, COALESCE($2::timestamptz, now()), $3::jsonb)", [
        String(row.id ?? randomUUID()),
        row.created_at ?? null,
        json(asObject(row.body)),
      ]);
    }
  });
  return { vendors: vendors.length, offerings: offerings.length };
}

function vendorFromExport(row: Record<string, unknown>): VendorRow {
  return {
    id: String(row.id),
    name: String(row.name),
    category: String(row.category),
    record_type: row.record_type == null ? null : String(row.record_type),
    bookability_text: row.bookability_text == null ? null : String(row.bookability_text),
    phone: row.phone == null ? null : String(row.phone),
    email: row.email == null ? null : String(row.email),
    website: row.website == null ? null : String(row.website),
    booking_url: row.booking_url == null ? null : String(row.booking_url),
    address: row.address == null ? null : String(row.address),
    town: row.town == null ? null : String(row.town),
    road: row.road == null ? null : String(row.road),
    arm: row.arm == null ? null : String(row.arm),
    mile_marker_text: row.mile_marker_text == null ? null : String(row.mile_marker_text),
    mile_marker: numOrNull(row.mile_marker),
    location_detail: row.location_detail == null ? null : String(row.location_detail),
    hours_text: row.hours_text == null ? null : String(row.hours_text),
    status: row.status == null ? null : String(row.status),
    notes: row.notes == null ? null : String(row.notes),
    tags: asArray<string>(row.tags),
    source_url: row.source_url == null ? null : String(row.source_url),
    last_checked: dateOnly(row.last_checked),
    extra: asObject(row.extra),
    verification_status: row.verification_status == null ? null : String(row.verification_status),
    verification_note: row.verification_note == null ? null : String(row.verification_note),
    closed: row.closed === true,
    new_record: row.new_record === true,
    merged_from: asArray<string>(row.merged_from),
    same_vendor_as: asArray<string>(row.same_vendor_as),
    origin: row.origin === "app" ? "app" : "hub",
    listed: row.listed !== false,
    raw: row.raw ?? {},
  };
}

function offeringFromExport(row: Record<string, unknown>): OfferingRow {
  return {
    id: String(row.id),
    vendor_id: String(row.vendor_id),
    app_category: String(row.app_category) as Category,
    name: String(row.name),
    description: String(row.description ?? ""),
    keywords: asArray<string>(row.keywords),
    featured: row.featured === true,
    unit: (row.unit as Unit | null) ?? null,
    price_kind: (row.price_kind as PriceKind | null) ?? null,
    price_label: row.price_label == null ? null : String(row.price_label),
    price_note: row.price_note == null ? null : String(row.price_note),
    price_source_url: row.price_source_url == null ? null : String(row.price_source_url),
    price_cents: intOrNull(row.price_cents),
    capacity: intOrNull(row.capacity),
    capacity_source_url: row.capacity_source_url == null ? null : String(row.capacity_source_url),
    capacity_text: row.capacity_text == null ? null : String(row.capacity_text),
    capacity_unconfirmed: row.capacity_unconfirmed === true,
    requires_kid_quote: row.requires_kid_quote === true,
    rates_kids: row.rates_kids == null ? null : String(row.rates_kids),
    closed_months: asArray<number>(row.closed_months),
    reopen_on: dateOnly(row.reopen_on),
    winter_caution: row.winter_caution === true,
    limited: row.limited === true,
    seasonal_note: row.seasonal_note == null ? null : String(row.seasonal_note),
    start_date: dateOnly(row.start_date),
    end_date: dateOnly(row.end_date),
    past: row.past === true,
    source_url: row.source_url == null ? null : String(row.source_url),
    last_checked: dateOnly(row.last_checked),
    active: row.active !== false,
    area: row.area == null ? "Area not published" : String(row.area),
    origin: row.origin === "app" ? "app" : "hub",
    verification_status: row.verification_status == null ? null : String(row.verification_status),
    hours_text: row.hours_text == null ? null : String(row.hours_text),
    phone: row.phone == null ? null : String(row.phone),
    closed: row.closed === true,
  };
}

export async function counts(db: Db): Promise<{ vendors: number; offerings: number }> {
  const vendors = await db.query<{ count: string }>("SELECT count(*)::text AS count FROM vendors");
  const offerings = await db.query<{ count: string }>("SELECT count(*)::text AS count FROM offerings");
  return { vendors: Number(vendors[0]?.count ?? 0), offerings: Number(offerings[0]?.count ?? 0) };
}

export function offeringJson(row: CatalogOffering): Record<string, unknown> {
  const source = /^https?:\/\//i.test(row.sourceUrl) ? row.sourceUrl : null;
  return {
    id: row.id,
    vendorId: row.vendorId,
    name: row.name,
    category: row.category,
    area: row.area,
    mileMarker: row.mileMarker,
    description: row.description,
    sourceUrl: source,
    source_url: source,
    lastChecked: row.lastChecked,
    last_checked: row.lastChecked,
    stale: row.stale === true,
    verificationStatus: row.verificationStatus,
    unconfirmed: row.verificationStatus === "unconfirmed",
    closed: row.closed === true,
    past: row.past === true,
    unitPriceCents: row.unitPriceCents,
    priceLabel: row.priceLabel,
    priceKind: row.priceKind,
    priceNote: row.priceNote,
    priceSource: row.priceSource,
    unit: row.unit,
    capacity: row.capacity ?? null,
    capacitySourceUrl: row.capacitySourceUrl ?? null,
    capacityUnconfirmed: row.capacityUnconfirmed === true,
    phone: row.phone ?? null,
    hours: row.hoursText ?? null,
    keywords: row.keywords,
    ageTiers: row.ageTiers,
    origin: row.origin,
    quoteLabel: row.unitPriceCents === null ? "Quote needed" : null,
  };
}

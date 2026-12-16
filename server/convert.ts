import { readFileSync } from "node:fs";
import path from "node:path";
import { offerings as appOfferings } from "../src/catalog";
import { adultLabeledPrice, allAgesPersonPrice } from "../src/cart";
import type { AgeTier, Category, Offering, PriceKind, RateBand, Unit } from "../src/types";

export const HUB_FILES = [
  "nights",
  "rides",
  "eats",
  "boats",
  "stays",
  "play",
  "events",
  "marinas",
  "live",
  "weddings",
] as const;

const APP_CATEGORY: Record<string, Category | null> = {
  eats: "dining",
  marinas: "marina",
  events: "event",
  play: "activity",
  live: "nightlife",
  nights: "nightlife",
  rides: "ride",
  boats: "boat",
  weddings: null,
  stays: "lodging",
};

export interface HubRecord {
  id: string;
  category: string;
  record_type?: string | null;
  name: string;
  source_url?: string | null;
  last_checked?: string | null;
  location?: {
    mile_marker?: string | null;
    arm?: string | null;
    road?: string | null;
    town?: string | null;
    detail?: string | null;
  } | null;
  address?: string | null;
  phone?: string | null;
  website?: string | null;
  email?: string | null;
  hours?: string | null;
  price_range?: string | null;
  status?: string | null;
  bookability?: string | null;
  tags?: string[] | null;
  notes?: string | null;
  verification_status?: string | null;
  verification_note?: string | null;
  closed?: boolean | null;
  new_record?: boolean | null;
  merged_from?: string[] | null;
  same_vendor_as?: string[] | null;
  rates_kids?: string | null;
  [key: string]: unknown;
}

export interface VendorRow {
  id: string;
  name: string;
  category: string;
  record_type: string | null;
  bookability_text: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  booking_url: string | null;
  address: string | null;
  town: string | null;
  road: string | null;
  arm: string | null;
  mile_marker_text: string | null;
  mile_marker: number | null;
  location_detail: string | null;
  hours_text: string | null;
  status: string | null;
  notes: string | null;
  tags: string[];
  source_url: string | null;
  last_checked: string | null;
  extra: Record<string, unknown>;
  verification_status: string | null;
  verification_note: string | null;
  closed: boolean;
  new_record: boolean;
  merged_from: string[];
  same_vendor_as: string[];
  origin: "hub" | "app";
  listed: boolean;
  raw: unknown;
}

export interface OfferingRow {
  id: string;
  vendor_id: string;
  app_category: Category;
  name: string;
  description: string;
  keywords: string[];
  featured: boolean;
  unit: Unit | null;
  price_kind: PriceKind | null;
  price_label: string | null;
  price_note: string | null;
  price_source_url: string | null;
  price_cents: number | null;
  capacity: number | null;
  capacity_source_url: string | null;
  capacity_text: string | null;
  capacity_unconfirmed: boolean;
  requires_kid_quote: boolean;
  rates_kids: string | null;
  closed_months: number[] | null;
  reopen_on: string | null;
  winter_caution: boolean;
  limited: boolean;
  seasonal_note: string | null;
  start_date: string | null;
  end_date: string | null;
  past: boolean;
  source_url: string | null;
  last_checked: string | null;
  active: boolean;
  area: string;
  origin: "hub" | "app";
  verification_status: string | null;
  hours_text: string | null;
  phone: string | null;
  closed: boolean;
}

export interface PriceRow {
  offering_id: string;
  audience: string;
  label: string;
  min_age: number | null;
  max_age: number | null;
  price_cents: number | null;
  fraction_of_adult: number | null;
  minimum_cents: number | null;
  source_url: string | null;
  checked_on: string | null;
}

export interface BandRow {
  offering_id: string;
  months: number[];
  weekday_cents: number;
  weekend_cents: number;
  label: string;
}

export interface Seed {
  vendors: VendorRow[];
  offerings: OfferingRow[];
  prices: PriceRow[];
  bands: BandRow[];
}

const CORE_FIELDS = new Set([
  "id",
  "category",
  "record_type",
  "name",
  "source_url",
  "last_checked",
  "location",
  "address",
  "phone",
  "website",
  "email",
  "hours",
  "price_range",
  "status",
  "bookability",
  "tags",
  "notes",
  "verification_status",
  "verification_note",
  "closed",
  "new_record",
  "merged_from",
  "same_vendor_as",
  "rates_kids",
  "source_files",
  "sources",
]);

export function chicagoToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isStale(lastChecked: string | null, today = chicagoToday()): boolean {
  if (!lastChecked) return false;
  const checked = Date.parse(`${lastChecked}T00:00:00Z`);
  const current = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(checked) || !Number.isFinite(current)) return false;
  const cutoff = current - 30 * 24 * 60 * 60 * 1000;
  return checked < cutoff;
}

function withBusKeyword(keywords: readonly string[]): string[] {
  const next = [...keywords];
  const has = (word: string) => next.some((keyword) => keyword.toLowerCase() === word);
  if (has("party bus") && !has("bus")) next.push("bus");
  return next;
}

export function coreName(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(bar|grill|grille|pub|restaurant|club|lounge|llc|inc|and|at|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(the|a)\s+/, "");
}

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function dateOnly(value: unknown): string | null {
  const raw = text(value);
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  return raw;
}

function httpUrl(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return raw;
  } catch {
    return null;
  }
}

export function numericMile(value: unknown): number | null {
  const raw = text(value);
  if (!raw || !/^\d+(\.\d+)?$/.test(raw)) return null;
  const number = Number(raw);
  return Number.isFinite(number) ? number : null;
}

/**
 * A seat count is used only when the capacity field is one published number
 * with a source URL. A fleet list, a tilde, or several numbers stays text.
 */
export function publishedCapacity(
  value: unknown,
  sourceUrl: string | null,
): { capacity: number | null; text: string | null } {
  const raw = text(value);
  if (!raw) return { capacity: null, text: null };
  if (!sourceUrl) return { capacity: null, text: raw };
  if (/not published|unpublished|not found|carried from|call|varies|various|~/i.test(raw)) {
    return { capacity: null, text: raw };
  }
  if (/[;,]/.test(raw)) return { capacity: null, text: raw };
  if (/^\d{1,3}$/.test(raw)) {
    const capacity = Number(raw);
    return capacity >= 1 && capacity <= 500 ? { capacity, text: raw } : { capacity: null, text: raw };
  }
  const numbers = [...raw.matchAll(/\d{1,4}/g)]
    .map((match) => Number(match[0]))
    .filter((number) => number >= 1 && number <= 500);
  const unique = [...new Set(numbers)];
  if (
    unique.length === 1 &&
    raw.length <= 120 &&
    /passenger|guest|seat|people|capacity/i.test(raw) &&
    !/\band\b/i.test(raw)
  ) {
    return { capacity: unique[0] ?? null, text: raw };
  }
  return { capacity: null, text: raw };
}

function blobOf(record: HubRecord): string {
  const bits: string[] = [record.name];
  for (const key of ["vibe_type", "subcategory", "fleet", "craft_types", "cuisine_type", "rates", "notes", "tags"]) {
    const value = record[key];
    if (typeof value === "string") bits.push(value);
    else if (Array.isArray(value)) bits.push(value.filter((item) => typeof item === "string").join(" "));
  }
  return bits.join(" ").toLowerCase();
}

function keywordsFor(record: HubRecord, category: Category): string[] {
  const bag = new Set<string>();
  const blob = blobOf(record);
  const name = coreName(record.name);
  if (name) bag.add(name);
  const spoken = record.name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (spoken && spoken !== name) bag.add(spoken);
  if (category === "nightlife" && record.category === "nights") {
    bag.add("bar");
    bag.add("nightlife");
    bag.add("crawl");
    if (/21\s*\+|adults only|gentlemen/.test(blob)) {
      bag.add("optional");
      bag.add("gentlemen");
    }
  }
  if (category === "nightlife" && record.category === "live") {
    bag.add("live music");
    bag.add("nightlife");
  }
  if (category === "ride") {
    bag.add("ride");
    bag.add("transport");
    if (blob.includes("party bus")) bag.add("party bus");
    else if (/\bbus\b/.test(blob)) bag.add("bus");
    if (blob.includes("limo")) bag.add("limo");
    if (blob.includes("shuttle")) bag.add("shuttle");
  }
  if (category === "dining") {
    bag.add("restaurant");
    bag.add("dinner");
    if (/waterfront|boat-up|boat up/.test(blob) || record.boat_up === true || record.boat_up === "yes") {
      bag.add("waterfront");
    }
  }
  if (category === "boat") {
    bag.add("boat");
    if (blob.includes("pontoon")) bag.add("pontoon");
    if (blob.includes("party barge") || blob.includes("party boat")) bag.add("party boat");
    if (/\bfish/.test(blob)) bag.add("fishing");
  }
  if (category === "lodging") bag.add("stay");
  if (category === "marina") bag.add("marina");
  if (category === "activity") bag.add("activity");
  if (category === "event") bag.add("event");
  const seasonal = `${record.hours ?? ""} ${record.seasonal_notes ?? ""} ${record.seasonality ?? ""}`.toLowerCase();
  if (seasonal.includes("santa monkey")) bag.add("santa monkey");
  return [...bag];
}

function winterClosed(record: HubRecord): boolean {
  const hours = `${record.hours ?? ""} ${record.seasonality ?? ""} ${record.seasonal_notes ?? ""} ${record.status ?? ""}`.toLowerCase();
  return /closed for the (?:winter )?season|closed until next summer|closed until spring|returning in march|closed all days/.test(
    hours,
  );
}

export function looksInternal(value: string): boolean {
  return /\.md\b|phase\s*-?\s*2|do not pick|conflict|left open|gaps\/|dry-?run|not re-seen|the record|prior record|\bi used\b|re-fetch|re-matched|catalog only|previously recorded|unverified|not re-shown|hours block/i.test(
    value,
  );
}

export function shownText(value: string | null): string | null {
  if (!value || looksInternal(value)) return null;
  if (/^not stated\.?$/i.test(value.trim()) || /^not verified\.?$/i.test(value.trim())) return null;
  return value;
}

function publicText(value: unknown, max = 280): string | null {
  const line = text(value);
  if (!line || looksInternal(line) || line.length > max) return null;
  return line;
}

function descriptionFrom(record: HubRecord): string {
  const line =
    publicText(record.cuisine_type) ||
    publicText(record.subcategory) ||
    publicText(record.craft_types) ||
    publicText(record.vibe_type);
  if (!line) return "Call to confirm. The listing did not publish a description.";
  return line.replace(/_/g, " ");
}

function priceNoteFrom(record: HubRecord): string | null {
  const parts = [record.price_range, record.rates, record.rates_summary, record.rates_kids]
    .map((value) => publicText(value, 900))
    .filter((part): part is string => part !== null);
  const unique = [...new Set(parts)];
  return unique.length > 0 ? unique.join(" ") : null;
}

function extraFrom(record: HubRecord): Record<string, unknown> {
  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (CORE_FIELDS.has(key) || value === null || value === undefined) continue;
    extra[key] = value;
  }
  return extra;
}

function eventDates(record: HubRecord, today: string): { start: string | null; end: string | null; past: boolean } {
  const start = dateOnly(record.start_date);
  let end = dateOnly(record.end_date);
  if (!end && Array.isArray(record.dates)) {
    const dates = record.dates.filter((item): item is string => typeof item === "string" && dateOnly(item) !== null);
    end = dates.length > 0 ? (dates[dates.length - 1] ?? null) : null;
  }
  const past = record.category === "events" && end !== null && end < today;
  return { start, end, past };
}

function vendorFromHub(record: HubRecord): VendorRow {
  const location = record.location ?? {};
  const mileText = text(location.mile_marker);
  const notOperator = /not an operator/i.test(record.name);
  return {
    id: `${record.category}:${record.id}`,
    name: record.name,
    category: record.category,
    record_type: text(record.record_type),
    bookability_text: text(record.bookability),
    phone: text(record.phone),
    email: text(record.email),
    website: httpUrl(record.website),
    booking_url: httpUrl(record.booking_url),
    address: text(record.address),
    town: text(location.town),
    road: text(location.road),
    arm: text(location.arm),
    mile_marker_text: mileText,
    mile_marker: numericMile(mileText),
    location_detail: text(location.detail),
    hours_text: publicText(record.hours, 240),
    status: text(record.status),
    notes: text(record.notes),
    tags: Array.isArray(record.tags) ? record.tags.filter((tag): tag is string => typeof tag === "string") : [],
    source_url: httpUrl(record.source_url),
    last_checked: dateOnly(record.last_checked),
    extra: extraFrom(record),
    verification_status: text(record.verification_status),
    verification_note: text(record.verification_note),
    closed: record.closed === true,
    new_record: record.new_record === true,
    merged_from: Array.isArray(record.merged_from)
      ? record.merged_from.filter((item): item is string => typeof item === "string")
      : [],
    same_vendor_as: Array.isArray(record.same_vendor_as)
      ? record.same_vendor_as.filter((item): item is string => typeof item === "string")
      : [],
    origin: "hub",
    listed: !notOperator,
    raw: record,
  };
}

function offeringFromHub(record: HubRecord, vendor: VendorRow, today: string): OfferingRow | null {
  const appCategory = APP_CATEGORY[record.category];
  if (!appCategory) return null;
  const source = vendor.source_url;
  const capacityFields = [record.capacity, record.fleet, record.inventory];
  let capacityPick = { capacity: null as number | null, text: null as string | null };
  for (const field of capacityFields) {
    const parsed = publishedCapacity(field, source);
    if (parsed.text && !capacityPick.text) capacityPick = parsed;
    if (parsed.capacity !== null) {
      capacityPick = parsed;
      break;
    }
  }
  const dates = eventDates(record, today);
  const sized = appCategory === "ride" || appCategory === "boat" || appCategory === "lodging";
  return {
    id: `${record.category}--${record.id}`,
    vendor_id: vendor.id,
    app_category: appCategory,
    name: record.name,
    description: descriptionFrom(record),
    keywords: keywordsFor(record, appCategory),
    featured: false,
    unit: null,
    price_kind: null,
    price_label: null,
    price_note: priceNoteFrom(record),
    price_source_url: null,
    price_cents: null,
    capacity: capacityPick.capacity,
    capacity_source_url: capacityPick.capacity !== null ? source : null,
    capacity_text: capacityPick.text,
    capacity_unconfirmed: sized && capacityPick.capacity === null,
    requires_kid_quote: true,
    rates_kids: text(record.rates_kids),
    closed_months: null,
    reopen_on: null,
    winter_caution: winterClosed(record),
    limited: false,
    seasonal_note: shownText(text(record.seasonality) ?? text(record.seasonal_notes)),
    start_date: dates.start,
    end_date: dates.end,
    past: dates.past,
    source_url: source,
    last_checked: vendor.last_checked,
    active: true,
    area: vendor.town ?? text(record.location?.detail) ?? "Area not published",
    origin: "hub",
    verification_status: vendor.verification_status,
    hours_text: vendor.hours_text,
    phone: vendor.phone,
    closed: vendor.closed,
  };
}

function hostOf(url: string | null): string {
  if (!url) return "";
  try {
    return new URL(url).host.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function offeringFromApp(offering: Offering): {
  vendor: VendorRow;
  offering: OfferingRow;
  prices: PriceRow[];
  bands: BandRow[];
} | null {
  const vendorId = `app:${offering.id}`;
  const childPriced = (offering.ageTiers ?? []).some(
    (tier) => tier.name !== "adult" && (tier.priceCents !== null || tier.fractionOfAdult !== null),
  );
  const vendor: VendorRow = {
    id: vendorId,
    name: offering.name,
    category: offering.category,
    record_type: offering.category === "event" ? "event" : "place",
    bookability_text: null,
    phone: null,
    email: null,
    website: offering.sourceUrl,
    booking_url: null,
    address: null,
    town: offering.area,
    road: null,
    arm: null,
    mile_marker_text: offering.mileMarker === null ? null : String(offering.mileMarker),
    mile_marker: offering.mileMarker,
    location_detail: null,
    hours_text: null,
    status: null,
    notes: null,
    tags: [],
    source_url: offering.sourceUrl,
    last_checked: offering.verifiedOn,
    extra: {},
    verification_status: "confirmed",
    verification_note: "Checked app catalog row from 2026-12-06.",
    closed: false,
    new_record: false,
    merged_from: [],
    same_vendor_as: [],
    origin: "app",
    listed: true,
    raw: { id: offering.id, source: "src/data/offerings.json" },
  };
  const row: OfferingRow = {
    id: offering.id,
    vendor_id: vendorId,
    app_category: offering.category,
    name: offering.name,
    description: offering.description,
    keywords: withBusKeyword(offering.keywords),
    featured: offering.featured === true,
    unit: offering.unit,
    price_kind: offering.unitPriceCents === null ? null : offering.priceKind,
    price_label: offering.priceLabel,
    price_note: offering.priceNote,
    price_source_url: offering.unitPriceCents === null ? null : offering.priceSource,
    price_cents: offering.unitPriceCents,
    capacity: offering.capacity ?? null,
    capacity_source_url: offering.capacity !== undefined ? offering.sourceUrl : null,
    capacity_text: null,
    capacity_unconfirmed: (offering.category === "ride" || offering.category === "boat") && offering.capacity === undefined,
    requires_kid_quote:
      offering.unit === "person" &&
      offering.unitPriceCents !== null &&
      !childPriced &&
      !allAgesPersonPrice(offering) &&
      (adultLabeledPrice(offering.priceLabel) || (offering.ageTiers ?? []).length > 0),
    rates_kids: null,
    closed_months: offering.closedMonths,
    reopen_on: offering.reopenOn,
    winter_caution: offering.winterCaution,
    limited: offering.limited,
    seasonal_note: offering.seasonalNote,
    start_date: null,
    end_date: null,
    past: false,
    source_url: offering.sourceUrl,
    last_checked: offering.verifiedOn,
    active: true,
    area: offering.area,
    origin: "app",
    verification_status: "confirmed",
    hours_text: null,
    phone: null,
    closed: false,
  };
  const prices = (offering.ageTiers ?? []).map((tier) => priceFromTier(offering.id, tier, offering.priceSource, offering.verifiedOn));
  const bands = (offering.rates ?? []).map((band) => bandFrom(offering.id, band));
  return { vendor, offering: row, prices, bands };
}

function priceFromTier(offeringId: string, tier: AgeTier, source: string | null, checked: string): PriceRow {
  return {
    offering_id: offeringId,
    audience: tier.name,
    label: tier.label,
    min_age: tier.minAge,
    max_age: tier.maxAge,
    price_cents: tier.priceCents,
    fraction_of_adult: tier.fractionOfAdult,
    minimum_cents: tier.minimumCents,
    source_url: source,
    checked_on: checked,
  };
}

function bandFrom(offeringId: string, band: RateBand): BandRow {
  return {
    offering_id: offeringId,
    months: band.months,
    weekday_cents: band.weekdayCents,
    weekend_cents: band.weekendCents,
    label: band.label,
  };
}

export function loadHub(root: string): HubRecord[] {
  const records: HubRecord[] = [];
  for (const name of HUB_FILES) {
    const file = path.join(root, "data", "hub", `${name}.json`);
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (!Array.isArray(parsed)) throw new Error(`${name}.json is not a list`);
    for (const record of parsed) {
      if (!record || typeof record !== "object") continue;
      records.push(record as HubRecord);
    }
  }
  return records;
}

/** App rows the reviewed hub now owns. Old ids stay as aliases in APP_ID_ALIASES. */
const REPLACED_BY_HUB = new Set(["paradise-restaurant", "shootout", "santa-monkey", "hot-summer-nights"]);

/**
 * Old app ids that resolve to a hub record. same_vendor_as stays a link, not an alias.
 * Hot Summer Nights points at the past finale. No 2027 series dates are added.
 */
export const APP_ID_ALIASES: Record<string, string> = {
  "paradise-restaurant": "eats--paradise-tropical-restaurant-and-bar",
  shootout: "events--38th-annual-lake-of-the-ozarks-shootout-race-days",
  "santa-monkey": "eats--malted-monkey-lake-ozark",
  "hot-summer-nights": "events--hot-summer-nights-finale-2026-09-11",
};

export function buildSeed(root: string, today = chicagoToday()): Seed {
  const vendors: VendorRow[] = [];
  const offerings: OfferingRow[] = [];
  const prices: PriceRow[] = [];
  const bands: BandRow[] = [];
  const seenVendor = new Set<string>();

  for (const record of loadHub(root)) {
    if (!text(record.id) || !text(record.name) || !text(record.category)) continue;
    const vendor = vendorFromHub(record);
    if (seenVendor.has(vendor.id)) continue;
    seenVendor.add(vendor.id);
    vendors.push(vendor);
    const offering = offeringFromHub(record, vendor, today);
    if (!offering) continue;
    offerings.push(offering);
  }

  for (const offering of appOfferings) {
    if (REPLACED_BY_HUB.has(offering.id)) continue;
    const built = offeringFromApp(offering);
    if (!built) continue;
    if (hostOf(built.offering.source_url) === "") continue;
    vendors.push(built.vendor);
    offerings.push(built.offering);
    prices.push(...built.prices);
    bands.push(...built.bands);
  }

  return { vendors, offerings, prices, bands };
}

export function demoName(name: string): boolean {
  return /\(demo\)|\bdemo listing\b|\bplaceholder\b|\bsample listing\b|\btest item\b/i.test(name);
}

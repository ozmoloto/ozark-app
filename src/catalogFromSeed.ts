import { chicagoToday, isStale, shownText, type OfferingRow, type Seed, type VendorRow } from "../server/convert";
import type { CatalogOffering } from "./catalogPlan";
import type { AgeTier, RateBand } from "./types";

/** The same catalog the database serves, built from the seed rows with no database. */
export function catalogFromSeed(seed: Seed, today = chicagoToday()): CatalogOffering[] {
  const vendors = new Map(seed.vendors.map((vendor) => [vendor.id, vendor]));
  const tiers = new Map<string, AgeTier[]>();
  for (const price of seed.prices) {
    const list = tiers.get(price.offering_id) ?? [];
    list.push({
      name: price.audience as AgeTier["name"],
      label: price.label,
      minAge: price.min_age,
      maxAge: price.max_age,
      priceCents: price.price_cents,
      fractionOfAdult: price.fraction_of_adult,
      minimumCents: price.minimum_cents,
    });
    tiers.set(price.offering_id, list);
  }
  const bands = new Map<string, RateBand[]>();
  for (const band of seed.bands) {
    const list = bands.get(band.offering_id) ?? [];
    list.push({
      months: band.months,
      weekdayCents: band.weekday_cents,
      weekendCents: band.weekend_cents,
      label: band.label,
    });
    bands.set(band.offering_id, list);
  }
  return seed.offerings.map((row) => toCatalog(row, vendors.get(row.vendor_id), tiers.get(row.id) ?? [], bands.get(row.id) ?? [], today));
}

function toCatalog(
  row: OfferingRow,
  vendor: VendorRow | undefined,
  tiers: AgeTier[],
  bands: RateBand[],
  today: string,
): CatalogOffering {
  const lastChecked = row.last_checked;
  const offering: CatalogOffering = {
    id: row.id,
    vendorId: row.vendor_id,
    name: row.name,
    category: row.app_category,
    area: row.area || "Area not published",
    mileMarker: vendor?.mile_marker ?? null,
    description: row.description,
    sourceUrl: row.source_url ?? "",
    verifiedOn: lastChecked ?? "",
    unitPriceCents: row.price_cents,
    priceSource: row.price_source_url,
    unit: row.unit,
    priceLabel: row.price_label,
    priceKind: row.price_kind,
    priceNote: shownText(row.price_note),
    rates: bands.length > 0 ? bands : null,
    seasonalNote: shownText(row.seasonal_note),
    closedMonths: row.closed_months && row.closed_months.length > 0 ? row.closed_months : null,
    reopenOn: row.reopen_on,
    winterCaution: row.winter_caution,
    limited: row.limited,
    keywords: row.keywords,
    ageTiers: tiers.length > 0 ? tiers : null,
    featured: row.featured,
    verificationStatus: row.verification_status,
    lastChecked,
    stale: isStale(lastChecked, today),
    capacityUnconfirmed: row.capacity_unconfirmed,
    capacitySourceUrl: row.capacity_source_url,
    requiresKidQuote: row.requires_kid_quote,
    phone: row.phone,
    hoursText: shownText(row.hours_text),
    closed: row.closed,
    past: row.past,
    origin: row.origin,
    listed: vendor?.listed !== false,
    mergedFrom: vendor?.merged_from ?? [],
    sameVendorAs: vendor?.same_vendor_as ?? [],
  };
  if (row.capacity !== null && row.capacity_source_url) offering.capacity = row.capacity;
  return offering;
}

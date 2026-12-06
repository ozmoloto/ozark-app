import raw from "./data/offerings.json";
import {
  AGE_TIER_NAMES,
  CATEGORIES,
  UNITS,
  type AgeTier,
  type AgeTierName,
  type Category,
  type Offering,
  type PriceKind,
  type RateBand,
  type Unit,
} from "./types";

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const VERIFIED_ON = "2026-12-06";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error("expected a string");
  }
  return value;
}

function httpUrl(value: unknown, label: string): string {
  if (typeof value !== "string") throw new Error(`${label} must be a URL`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be a URL`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`${label} must be http or https`);
  }
  return value;
}

function parseRates(value: unknown, id: string): RateBand[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value) || value.length === 0) throw new Error(`${id} rates must be a non-empty array`);
  return value.map((band, index) => {
    if (!isRecord(band)) throw new Error(`${id} rate ${index} is not an object`);
    if (!Array.isArray(band.months) || band.months.length === 0) {
      throw new Error(`${id} rate ${index} needs months`);
    }
    const months = band.months.map((month) => {
      if (!Number.isInteger(month) || (month as number) < 1 || (month as number) > 12) {
        throw new Error(`${id} rate ${index} has a bad month`);
      }
      return month as number;
    });
    for (const key of ["weekdayCents", "weekendCents"] as const) {
      if (!Number.isInteger(band[key]) || (band[key] as number) < 0) {
        throw new Error(`${id} rate ${index} needs ${key}`);
      }
    }
    if (typeof band.label !== "string" || band.label.trim() === "") {
      throw new Error(`${id} rate ${index} needs a label`);
    }
    return {
      months,
      weekdayCents: band.weekdayCents as number,
      weekendCents: band.weekendCents as number,
      label: band.label,
    };
  });
}

function parseOffering(value: unknown, index: number): Offering {
  if (!isRecord(value)) throw new Error(`Catalog row ${index} is not an object`);
  const id = value.id;
  if (typeof id !== "string" || !ID_PATTERN.test(id)) {
    throw new Error(`Catalog row ${index} needs a lowercase id`);
  }
  const name = value.name;
  if (typeof name !== "string" || name.trim() === "" || name.includes("(demo)")) {
    throw new Error(`${id} needs a real name`);
  }
  const description = value.description;
  if (typeof description !== "string" || description.trim() === "" || /placeholder/i.test(description)) {
    throw new Error(`${id} needs a real description`);
  }
  if (/@/.test(name + description) || /\d{3}[-.\s]\d{3}[-.\s]\d{4}/.test(name + description)) {
    throw new Error(`${id} must not include a phone number or email`);
  }
  const category = value.category;
  if (typeof category !== "string" || !CATEGORIES.includes(category as Category)) {
    throw new Error(`${id} has an unknown category`);
  }
  const area = value.area;
  if (typeof area !== "string" || area.trim() === "") throw new Error(`${id} needs an area`);
  let mileMarker: number | null = null;
  if (value.mileMarker !== null && value.mileMarker !== undefined) {
    if (typeof value.mileMarker !== "number" || value.mileMarker < 0 || value.mileMarker > 100) {
      throw new Error(`${id} mile marker is not a lake marker`);
    }
    mileMarker = value.mileMarker;
  }
  const sourceUrl = httpUrl(value.sourceUrl, `${id} sourceUrl`);
  if (value.verifiedOn !== VERIFIED_ON) throw new Error(`${id} verifiedOn must be ${VERIFIED_ON}`);

  const unitPriceCents = value.unitPriceCents;
  if (unitPriceCents !== null && (!Number.isInteger(unitPriceCents) || (unitPriceCents as number) < 0)) {
    throw new Error(`${id} unitPriceCents must be null or a non-negative integer`);
  }
  const rates = parseRates(value.rates, id);
  const priceSourceRaw = value.priceSource;
  const unitRaw = value.unit;
  const priceLabel = optionalString(value.priceLabel);
  const priceKindRaw = value.priceKind;
  const hasPrice = unitPriceCents !== null || (rates?.length ?? 0) > 0;
  let priceSource: string | null = null;
  let unit: Unit | null = null;
  let priceKind: PriceKind | null = null;
  if (unitRaw !== null && unitRaw !== undefined) {
    if (typeof unitRaw !== "string" || !UNITS.includes(unitRaw as Unit)) {
      throw new Error(`${id} has a bad unit`);
    }
    unit = unitRaw as Unit;
  }
  if (hasPrice) {
    priceSource = httpUrl(priceSourceRaw, `${id} priceSource`);
    if (!unit) throw new Error(`${id} needs a unit for its published price`);
    if (!priceLabel) throw new Error(`${id} needs a priceLabel`);
    if (unitPriceCents !== null) {
      if (priceKindRaw !== "exact" && priceKindRaw !== "starting") {
        throw new Error(`${id} needs priceKind exact or starting`);
      }
      priceKind = priceKindRaw;
    }
  } else if (priceSourceRaw != null || priceKindRaw != null || (priceLabel !== null && priceLabel !== undefined)) {
    throw new Error(`${id} has price fields without a price`);
  }

  if (!Array.isArray(value.keywords) || value.keywords.length === 0) throw new Error(`${id} needs keywords`);
  const keywords = value.keywords.map((keyword) => {
    if (typeof keyword !== "string" || keyword.trim() === "") throw new Error(`${id} has an empty keyword`);
    return keyword;
  });

  let closedMonths: number[] | null = null;
  if (value.closedMonths !== null && value.closedMonths !== undefined) {
    if (!Array.isArray(value.closedMonths)) throw new Error(`${id} closedMonths must be an array`);
    closedMonths = value.closedMonths.map((month) => {
      if (!Number.isInteger(month) || (month as number) < 1 || (month as number) > 12) {
        throw new Error(`${id} has a bad closed month`);
      }
      return month as number;
    });
  }
  let reopenOn: string | null = null;
  if (value.reopenOn !== null && value.reopenOn !== undefined) {
    if (typeof value.reopenOn !== "string" || !DATE_PATTERN.test(value.reopenOn)) {
      throw new Error(`${id} reopenOn must be YYYY-MM-DD`);
    }
    reopenOn = value.reopenOn;
  }
  if (typeof value.winterCaution !== "boolean") throw new Error(`${id} winterCaution must be boolean`);
  if (typeof value.limited !== "boolean") throw new Error(`${id} limited must be boolean`);
  const seasonalNote = optionalString(value.seasonalNote);
  const priceNote = optionalString(value.priceNote);
  const ageTiers = parseAgeTiers(value.ageTiers, id);

  const offering: Offering = {
    id,
    name,
    category: category as Category,
    area,
    mileMarker,
    description,
    sourceUrl,
    verifiedOn: VERIFIED_ON,
    unitPriceCents: unitPriceCents as number | null,
    priceSource,
    unit,
    priceLabel,
    priceKind,
    priceNote,
    rates,
    seasonalNote,
    closedMonths,
    reopenOn,
    winterCaution: value.winterCaution,
    limited: value.limited,
    keywords,
    ageTiers,
  };
  if (value.capacity !== undefined) {
    if (!Number.isInteger(value.capacity) || (value.capacity as number) < 1) {
      throw new Error(`${id} capacity must be a positive integer`);
    }
    offering.capacity = value.capacity as number;
  }
  if (value.featured !== undefined) {
    if (typeof value.featured !== "boolean") throw new Error(`${id} featured must be boolean`);
    offering.featured = value.featured;
  }
  return offering;
}

function parseAgeBound(value: unknown, id: string, field: string): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 120) {
    throw new Error(`${id} ${field} must be an age from 0 to 120 or null`);
  }
  return value as number;
}

function parseAgeTiers(value: unknown, id: string): AgeTier[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value) || value.length === 0) throw new Error(`${id} ageTiers must list at least one tier`);
  return value.map((tier) => {
    if (!isRecord(tier)) throw new Error(`${id} has a bad age tier`);
    if (typeof tier.name !== "string" || !AGE_TIER_NAMES.includes(tier.name as AgeTierName)) {
      throw new Error(`${id} has an unknown age tier`);
    }
    const label = optionalString(tier.label);
    if (!label) throw new Error(`${id} age tier needs a label`);
    const minAge = parseAgeBound(tier.minAge, id, "minAge");
    const maxAge = parseAgeBound(tier.maxAge, id, "maxAge");
    if (minAge !== null && maxAge !== null && minAge > maxAge) {
      throw new Error(`${id} age tier has a reversed age span`);
    }
    let priceCents: number | null = null;
    if (tier.priceCents !== null && tier.priceCents !== undefined) {
      if (!Number.isInteger(tier.priceCents) || (tier.priceCents as number) < 0) {
        throw new Error(`${id} age tier price must be a non-negative integer or null`);
      }
      priceCents = tier.priceCents as number;
    }
    let fractionOfAdult: number | null = null;
    if (tier.fractionOfAdult !== null && tier.fractionOfAdult !== undefined) {
      if (typeof tier.fractionOfAdult !== "number" || tier.fractionOfAdult <= 0 || tier.fractionOfAdult > 1) {
        throw new Error(`${id} age tier fraction must be between 0 and 1`);
      }
      fractionOfAdult = tier.fractionOfAdult;
    }
    let minimumCents: number | null = null;
    if (tier.minimumCents !== null && tier.minimumCents !== undefined) {
      if (!Number.isInteger(tier.minimumCents) || (tier.minimumCents as number) < 0) {
        throw new Error(`${id} age tier minimum must be a non-negative integer`);
      }
      minimumCents = tier.minimumCents as number;
    }
    if (priceCents === null && fractionOfAdult === null && tier.name !== "adult") {
      throw new Error(`${id} age tier needs a published price`);
    }
    return {
      name: tier.name as AgeTierName,
      label,
      minAge,
      maxAge,
      priceCents,
      fractionOfAdult,
      minimumCents,
    };
  });
}

export function parseCatalog(data: unknown): { notice: string; offerings: Offering[] } {
  if (!isRecord(data)) throw new Error("Catalog must be an object");
  if (data.demo !== false) throw new Error("Catalog must set demo: false");
  if (data.verifiedOn !== VERIFIED_ON) throw new Error("Catalog verifiedOn must be 2026-12-06");
  if (typeof data.notice !== "string" || data.notice.trim() === "") throw new Error("Catalog needs a notice");
  if (!Array.isArray(data.offerings) || data.offerings.length < 60) {
    throw new Error("Catalog needs at least 60 offerings");
  }
  const offerings = data.offerings.map((item, index) => parseOffering(item, index));
  const ids = new Set<string>();
  for (const offering of offerings) {
    if (ids.has(offering.id)) throw new Error(`Duplicate catalog id ${offering.id}`);
    ids.add(offering.id);
  }
  return { notice: data.notice, offerings };
}

const catalog = parseCatalog(raw);

export const catalogNotice = catalog.notice;
export const offerings = catalog.offerings;

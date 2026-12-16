export const CATEGORIES = [
  "lodging",
  "boat",
  "marina",
  "dining",
  "activity",
  "nightlife",
  "ride",
  "event",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const UNITS = ["night", "day", "hour", "person", "each"] as const;

export type Unit = (typeof UNITS)[number];

export type PriceKind = "exact" | "starting";

export interface RateBand {
  /** Calendar months, 1–12, that this published rate covers. */
  months: number[];
  weekdayCents: number;
  weekendCents: number;
  label: string;
}

export const AGE_TIER_NAMES = ["adult", "child", "youth", "senior", "junior"] as const;

export type AgeTierName = (typeof AGE_TIER_NAMES)[number];

/** A price the source published for an age band. Bounds are inclusive. */
export interface AgeTier {
  name: AgeTierName;
  /** Words from the source, such as "child, ages 5–12". */
  label: string;
  minAge: number | null;
  maxAge: number | null;
  /** Fixed published price. Null when this tier uses the resolved adult rate. */
  priceCents: number | null;
  /** When set, the price is this fraction of the adult rate, then at least minimumCents. */
  fractionOfAdult: number | null;
  minimumCents: number | null;
}

export interface TierSlice {
  label: string;
  quantity: number;
  unitPriceCents: number;
}

export interface Offering {
  id: string;
  name: string;
  category: Category;
  /** Town, or a published area when a single town was not on the source. */
  area: string;
  /** Lake mile marker when a source published one. */
  mileMarker: number | null;
  description: string;
  sourceUrl: string;
  /** ISO date the public page was checked. */
  verifiedOn: string;
  /** Published price in integer cents, or null when the source did not state one. */
  unitPriceCents: number | null;
  priceSource: string | null;
  unit: Unit | null;
  /** How the source described the price, for example "per hour" or "for 8 hours". */
  priceLabel: string | null;
  priceKind: PriceKind | null;
  /** Extra published charge that is not in unitPriceCents, such as gas or mileage. */
  priceNote: string | null;
  /** Month-by-month published rates. The planner picks one when the request names a month. */
  rates: RateBand[] | null;
  seasonalNote: string | null;
  /** Months the source says the business is closed, 1–12. */
  closedMonths: number[] | null;
  /** First day the source says it reopens, YYYY-MM-DD. */
  reopenOn: string | null;
  /**
   * The source said "closed for the season" or "until next summer" without a calendar.
   * The planner treats November–April as a caution.
   */
  winterCaution: boolean;
  /** Closed for renovation or only private access, separate from the calendar season. */
  limited: boolean;
  keywords: string[];
  /** Published age prices. Null when the source did not list any. */
  ageTiers: AgeTier[] | null;
  capacity?: number;
  featured?: boolean;
  /** Hub verification. Unconfirmed records stay visible. */
  verificationStatus?: string | null;
  lastChecked?: string | null;
  stale?: boolean;
  /** True when a ride or boat has no single published seat count. */
  capacityUnconfirmed?: boolean;
  /** Page that published `capacity`. Absent when capacity is not claimed. */
  capacitySourceUrl?: string | null;
  /**
   * The stored per-person price is an adult label or an age split with no child
   * figure. A party with kids must not be billed that price per child.
   * A single per-person price with no age split stays billable for every age.
   */
  requiresKidQuote?: boolean;
  phone?: string | null;
  hoursText?: string | null;
  closed?: boolean;
}

export interface MatchLine {
  offeringId: string;
  quantity: number;
}

/** Enough of a parsed request to turn a published rate into one number. */
export interface PriceContext {
  month: number | null;
  year: number | null;
  weekendRate: boolean;
}

export interface CartLine {
  offeringId: string;
  name: string;
  description: string;
  category: Category;
  area: string;
  mileMarker: number | null;
  sourceUrl: string;
  unitPriceCents: number | null;
  priceLabel: string | null;
  priceSource: string | null;
  priceKind: PriceKind | null;
  priceNote: string | null;
  seasonalNote: string | null;
  unit: Unit | null;
  quantity: number;
  capacity?: number;
  offSeason: boolean;
  offSeasonReason: string | null;
  limited: boolean;
  /** Shown when a stay has no published sleep count for this party. */
  fitNote: string | null;
  /** Per-tier counts when ages resolve to published prices. */
  tierSlices: TierSlice[] | null;
  /** Line total when age tiers apply. A range when a child's age span crosses tiers. */
  chargeMinCents: number | null;
  chargeMaxCents: number | null;
  /** Explains a per-child range, including the line total. */
  tierNote: string | null;
  /** Set when the plan needs each child's age before the total can be exact. */
  agePrompt: string | null;
  verificationStatus?: string | null;
  lastChecked?: string | null;
  stale?: boolean;
  capacityUnconfirmed?: boolean;
  phone?: string | null;
  hoursText?: string | null;
}

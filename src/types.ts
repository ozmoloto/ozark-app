export const CATEGORIES = [
  "lodging",
  "boat",
  "dining",
  "activity",
  "nightlife",
  "ride",
  "event",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const UNITS = ["night", "day", "person", "each"] as const;

export type Unit = (typeof UNITS)[number];

export interface Offering {
  id: string;
  name: string;
  category: Category;
  description: string;
  /** Integer cents. Placeholder amount for the demo, not a real price. */
  unitPriceCents: number;
  unit: Unit;
  keywords: string[];
  /** Guests one unit can cover, when the listing is sized that way. */
  capacity?: number;
  /** Preferred row when a request names the category and not a specific listing. */
  featured?: boolean;
}

export interface MatchLine {
  offeringId: string;
  quantity: number;
}

export interface CartLine {
  offeringId: string;
  name: string;
  description: string;
  category: Category;
  unitPriceCents: number;
  unit: Unit;
  quantity: number;
  capacity?: number;
}

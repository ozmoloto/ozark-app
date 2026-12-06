import type { Category, Unit } from "./types";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function formatUsd(cents: number): string {
  return usd.format(cents / 100);
}

/** $16.00 becomes $16. A price with cents keeps them. */
export function formatUsdCompact(cents: number): string {
  const text = formatUsd(cents);
  return text.endsWith(".00") ? text.slice(0, -3) : text;
}

export function formatUsdSpan(minCents: number, maxCents: number): string {
  if (minCents === maxCents) return formatUsdCompact(minCents);
  return `${formatUsdCompact(minCents)}–${formatUsdCompact(maxCents)}`;
}

export const CATEGORY_LABEL: Record<Category, string> = {
  lodging: "Stay",
  boat: "Boat",
  marina: "Marina",
  dining: "Dining",
  activity: "Activity",
  nightlife: "Nightlife",
  ride: "Ride",
  event: "Event",
};

export function unitLabel(unit: Unit): string {
  if (unit === "person") return "per person";
  if (unit === "hour") return "per hour";
  if (unit === "each") return "each";
  return `per ${unit}`;
}

export function mileLabel(mileMarker: number | null): string {
  if (mileMarker === null) return "";
  const text = Number.isInteger(mileMarker) ? String(mileMarker) : String(mileMarker);
  return `MM ${text}`;
}

export function capacityLabel(category: Category, capacity: number): string {
  if (category === "lodging") return `Sleeps ${capacity}`;
  return `Up to ${capacity}`;
}

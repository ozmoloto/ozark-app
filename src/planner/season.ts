import type { Offering } from "../types";

/** The catalog was checked on this day. A named month is the next time that month occurs. */
export const CATALOG_AS_OF = { year: 2026, month: 12 } as const;

const WINTER_CAUTION = [11, 12, 1, 2, 3, 4];

export function inferYear(month: number): number {
  return month >= CATALOG_AS_OF.month ? CATALOG_AS_OF.year : CATALOG_AS_OF.year + 1;
}

export function isOffSeason(
  offering: Pick<Offering, "seasonalNote" | "closedMonths" | "reopenOn" | "winterCaution">,
  month: number | null,
  year: number | null,
): { off: boolean; reason: string | null } {
  if (!month) return { off: false, reason: null };
  if (offering.reopenOn && year) {
    const trip = Date.parse(`${year}-${String(month).padStart(2, "0")}-15T00:00:00Z`);
    const reopen = Date.parse(`${offering.reopenOn}T00:00:00Z`);
    if (Number.isFinite(trip) && Number.isFinite(reopen) && trip < reopen) {
      return { off: true, reason: offering.seasonalNote };
    }
  }
  if (offering.closedMonths?.includes(month)) {
    return { off: true, reason: offering.seasonalNote };
  }
  if (offering.winterCaution && WINTER_CAUTION.includes(month)) {
    return { off: true, reason: offering.seasonalNote };
  }
  return { off: false, reason: null };
}

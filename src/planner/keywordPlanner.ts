import { cartSummary, toCartLines } from "../cart";
import { formatUsd } from "../format";
import { matchKeyword, parseRequest, type RequestSignals } from "../match";
import type { CartLine, Offering } from "../types";
import { groupItinerary, type PlanDay } from "./itinerary";

/**
 * Local planner. It reads the checked catalog and does not call a network.
 * src/planner/liveAiPlanner.ts is the unwired replacement that would call xAI.
 */
export interface TripPlan {
  partySize: number | null;
  nights: number;
  tripDays: number;
  month: number | null;
  year: number | null;
  monthAssumed: boolean;
  weekendRate: boolean;
  budgetCents: number | null;
  dayPlans: PlanDay[];
  lines: CartLine[];
  knownCents: number;
  knownMaxCents: number;
  adults: number | null;
  kids: number | null;
  ageMin: number | null;
  ageMax: number | null;
  agePrompt: string | null;
  quoteCount: number;
  startingCount: number;
  offSeasonCount: number;
  summary: string;
  budgetNote: string | null;
}

export interface TripPlanner {
  readonly id: "keyword" | "live-ai";
  plan(query: string, catalog: readonly Offering[]): Promise<TripPlan>;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function summaryFor(signals: RequestSignals): string {
  const bits: string[] = [];
  if (signals.adults !== null && signals.kids !== null) {
    bits.push(`${signals.adults} adults and ${signals.kids} kids`);
  } else if (signals.partySize) {
    bits.push(`Party of ${signals.partySize}`);
  }
  if (signals.ageMin !== null && signals.ageMax !== null) bits.push(`ages ${signals.ageMin}–${signals.ageMax}`);
  bits.push(signals.nights === 1 ? "1 night" : `${signals.nights} nights`);
  if (signals.month && signals.year) {
    const when = `${MONTH_NAMES[signals.month - 1]} ${signals.year}`;
    bits.push(signals.monthAssumed ? `Dates not named, so this plan uses ${when}` : when);
  }
  if (signals.dayLabels.length > 0) bits.push(signals.dayLabels.join(" · "));
  return bits.join(" · ");
}

export function planTrip(query: string, catalog: readonly Offering[]): TripPlan {
  const signals = parseRequest(query);
  const matches = matchKeyword(query, catalog);
  const lines = toCartLines(matches, catalog, signals);
  const totals = cartSummary(lines);
  const offSeasonCount = lines.filter((line) => line.offSeason || line.limited).length;
  let budgetNote: string | null = null;
  if (signals.budgetCents !== null && totals.knownCents > signals.budgetCents) {
    budgetNote = `Known prices (${formatUsd(totals.knownCents)}) are above the ${formatUsd(signals.budgetCents)} budget named in the request.`;
  }
  return {
    partySize: signals.partySize,
    adults: signals.adults,
    kids: signals.kids,
    ageMin: signals.ageMin,
    ageMax: signals.ageMax,
    agePrompt: lines.find((line) => line.agePrompt)?.agePrompt ?? null,
    nights: signals.nights,
    tripDays: signals.tripDays,
    month: signals.month,
    year: signals.year,
    monthAssumed: signals.monthAssumed,
    weekendRate: signals.weekendRate,
    budgetCents: signals.budgetCents,
    dayPlans: groupItinerary(query, lines, signals),
    lines,
    knownCents: totals.knownCents,
    knownMaxCents: totals.knownMaxCents,
    quoteCount: totals.quoteCount,
    startingCount: totals.startingCount,
    offSeasonCount,
    summary: summaryFor(signals),
    budgetNote,
  };
}

export const keywordTripPlanner: TripPlanner = {
  id: "keyword",
  async plan(query, catalog) {
    return planTrip(query, catalog);
  },
};

export function createPlanner(): TripPlanner {
  return keywordTripPlanner;
}

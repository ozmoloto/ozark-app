import { resolvePrice } from "./cart";
import { isOffSeason, inferYear } from "./planner/season";
import { CATEGORIES, type Category, type MatchLine, type Offering } from "./types";

/**
 * TripMatcher is the seam between a request and catalog ids.
 * keywordTripMatcher runs locally and needs no API key.
 * Set VITE_MATCHER=grok and VITE_MATCHER_URL to a server you control
 * that calls the xAI API and returns { lines: [{ offeringId, quantity }] }.
 * Keep the API key on that server, not in this app.
 *
 * A later live web-search planner is stubbed in src/planner/liveAiPlanner.ts
 * and is not wired in.
 */
export interface TripMatcher {
  readonly id: "keyword" | "grok";
  match(query: string, catalog: readonly Offering[]): Promise<MatchLine[]>;
}

export interface MatcherEnv {
  VITE_MATCHER?: string;
  VITE_MATCHER_URL?: string;
}

const CATEGORY_PHRASES: Record<Category, readonly string[]> = {
  lodging: [
    "somewhere to stay",
    "place to stay",
    "where to stay",
    "lodging",
    "accommodation",
    "hotel",
    "cabin",
    "condo",
    "resort",
    "stay",
  ],
  boat: [
    "party barge",
    "party boat",
    "water taxi",
    "jet ski",
    "jetski",
    "waverunner",
    "pontoon",
    "tritoon",
    "barge",
    "boat",
    "pwc",
  ],
  marina: ["gas dock", "fuel dock", "marina", "fuel"],
  dining: [
    "waterfront dinner",
    "on the water",
    "breakfast",
    "restaurant",
    "brunch",
    "dinner",
    "lunch",
    "waterfront",
    "dining",
    "eat",
  ],
  activity: [
    "miniature golf",
    "mini golf",
    "minigolf",
    "go-kart",
    "go kart",
    "gokart",
    "kayaking",
    "paddleboard",
    "state park",
    "parasail",
    "kayak",
    "cave",
    "golf",
    "hike",
    "hiking",
    "winery",
    "activities",
    "activity",
  ],
  nightlife: [
    "bachelorette",
    "bachelor party",
    "live music",
    "nightlife",
    "night out",
    "bachelor",
    "dance",
    "club",
    "bar",
    "party",
  ],
  ride: ["party bus", "limousine", "transport", "shuttle", "driver", "limo", "a ride"],
  event: ["aquapalooza", "shootout", "fireworks", "festival", "concert", "car show", "cruise", "event"],
};

const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
] as const;

const MAX_QTY = 99;

interface Span {
  start: number;
  end: number;
}

export interface RequestSignals {
  partySize: number | null;
  nights: number;
  tripDays: number;
  activityDays: number;
  month: number | null;
  year: number | null;
  budgetCents: number | null;
  weekend: boolean;
  weekendRate: boolean;
  dayLabels: string[];
  normalized: string;
}

function normalize(input: string): string {
  return input
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function findSpans(query: string, phrase: string): Span[] {
  const spans: Span[] = [];
  if (!phrase) return spans;
  let from = 0;
  while (from <= query.length - phrase.length) {
    const start = query.indexOf(phrase, from);
    if (start < 0) break;
    const end = start + phrase.length;
    const beforeOk = start === 0 || query[start - 1] === " ";
    const afterOk = end === query.length || query[end] === " ";
    if (beforeOk && afterOk) spans.push({ start, end });
    from = end;
  }
  return spans;
}

function variants(phrase: string): string[] {
  const normalized = normalize(phrase);
  if (!normalized) return [];
  if (normalized.endsWith("s")) return [normalized];
  return [normalized, `${normalized}s`];
}

function mentions(query: string, phrase: string): boolean {
  return variants(phrase).some((variant) => findSpans(query, variant).length > 0);
}

function partyActivatesNightlife(query: string): boolean {
  return findSpans(query, "party").some((span) => {
    const after = query.slice(span.end).trimStart();
    return !after.startsWith("boat") && !after.startsWith("barge") && !after.startsWith("of");
  });
}

function phraseHits(query: string, phrase: string): boolean {
  if (normalize(phrase) === "party") return partyActivatesNightlife(query);
  return mentions(query, phrase);
}

function matchedKeywords(query: string, offering: Offering): string[] {
  return offering.keywords.filter((keyword) => variants(keyword).some((variant) => findSpans(query, variant).length > 0));
}

function keywordScore(query: string, offering: Offering): number {
  let score = 0;
  for (const keyword of matchedKeywords(query, offering)) {
    const hit = variants(keyword).sort((a, b) => b.length - a.length).find((variant) => findSpans(query, variant).length > 0);
    if (hit) score += hit.length;
  }
  return score;
}

function clampCount(value: number): number {
  return Math.min(14, Math.max(1, value));
}

function explicitCount(query: string, unit: "night" | "day" | "hour"): number | null {
  const pattern =
    unit === "night" ? /\b(\d{1,2})\s*nights?\b/ : unit === "day" ? /\b(\d{1,2})\s*days?\b/ : /\b(\d{1,2})\s*hours?\b/;
  const match = query.match(pattern);
  if (!match?.[1]) return null;
  return clampCount(Number(match[1]));
}

function parsePartySize(query: string): number | null {
  const patterns = [
    /\b(?:party of|group of)\s+(\d{1,2})\b/,
    /\b(\d{1,2})\s*(?:people|guests|adults|pax|of us)\b/,
    /\bfor\s+(\d{1,2})\b(?!\s*nights?\b)(?!\s*days?\b)(?!\s*hours?\b)/,
  ];
  for (const pattern of patterns) {
    const match = query.match(pattern);
    if (!match?.[1]) continue;
    const value = Number(match[1]);
    if (value >= 1 && value <= 99) return value;
  }
  return null;
}

function parseBudgetCents(query: string): number | null {
  const patterns = [
    /\b(?:budget|under|around|about)\s+\$?\s*(\d{2,6})\b/,
    /\$\s*(\d{2,6})\b/,
  ];
  for (const pattern of patterns) {
    const match = query.match(pattern);
    if (!match?.[1]) continue;
    const dollars = Number(match[1]);
    if (dollars >= 20 && dollars <= 100000) return dollars * 100;
  }
  return null;
}

function titleDay(day: string): string {
  return day.charAt(0).toUpperCase() + day.slice(1);
}

export function parseRequest(query: string): RequestSignals {
  const normalized = normalize(query);
  const nightsNamed = explicitCount(normalized, "night");
  const daysNamed = explicitCount(normalized, "day");
  const weekend = mentions(normalized, "weekend");
  const week = mentions(normalized, "week");
  const named = WEEKDAYS.filter((day) => mentions(normalized, day));
  const monthIndex = MONTHS.findIndex((month) => mentions(normalized, month));
  const month = monthIndex >= 0 ? monthIndex + 1 : null;
  const weekendRate = weekend || named.some((day) => day === "friday" || day === "saturday" || day === "sunday");

  let nights = 1;
  if (nightsNamed !== null) nights = nightsNamed;
  else if (weekend) nights = 2;
  else if (week) nights = 7;

  let tripDays = 1;
  if (weekend) tripDays = 2;
  else if (named.length > 0) tripDays = named.length;
  else if (daysNamed !== null) tripDays = daysNamed;
  else if (week) tripDays = 7;
  if (nights > tripDays) tripDays = Math.min(7, nights);

  const activityDays = named.length === 1 ? 1 : tripDays;
  let dayLabels: string[];
  if (weekend || (named.length === 1 && named[0] === "saturday" && tripDays > 1)) {
    const start = WEEKDAYS.indexOf("saturday");
    dayLabels = Array.from({ length: tripDays }, (_, index) => titleDay(WEEKDAYS[(start + index) % 7] ?? "saturday"));
  } else if (named.length > 0) {
    const start = WEEKDAYS.indexOf(named[0] ?? "monday");
    dayLabels = Array.from({ length: Math.max(named.length, tripDays) }, (_, index) =>
      titleDay(WEEKDAYS[(start + index) % 7] ?? "monday"),
    );
  } else {
    dayLabels = Array.from({ length: tripDays }, (_, index) => `Day ${index + 1}`);
  }

  return {
    partySize: parsePartySize(normalized),
    nights,
    tripDays,
    activityDays,
    month,
    year: month ? inferYear(month) : null,
    budgetCents: parseBudgetCents(normalized),
    weekend,
    weekendRate,
    dayLabels,
    normalized,
  };
}

function copiesForParty(offering: Offering, partySize: number | null): number {
  if (offering.unit === "person" || !partySize || !offering.capacity) return 1;
  return Math.ceil(partySize / offering.capacity);
}

export function quantityFor(offering: Offering, signals: RequestSignals): number {
  const copies = copiesForParty(offering, signals.partySize);
  const hours = explicitCount(signals.normalized, "hour");
  let quantity = copies;
  if (offering.unit === "night") quantity = signals.nights * copies;
  else if (offering.unit === "day") quantity = signals.activityDays * copies;
  else if (offering.unit === "hour") quantity = (hours ?? 1) * copies;
  else if (offering.unit === "person") quantity = signals.partySize ?? 1;
  return Math.max(1, Math.min(MAX_QTY, quantity));
}

function fitness(offering: Offering, partySize: number | null): number {
  if (!partySize || !offering.capacity) return 0;
  if (offering.capacity >= partySize) return 1000 - (offering.capacity - partySize);
  return -1000 - (partySize - offering.capacity);
}

function estimatedCents(offering: Offering, signals: RequestSignals): number | null {
  const price = resolvePrice(offering, signals);
  if (price.cents === null) return null;
  return price.cents * quantityFor(offering, signals);
}

function budgetRank(offering: Offering, signals: RequestSignals): number {
  if (signals.budgetCents === null) return 0;
  const cost = estimatedCents(offering, signals);
  if (cost === null) return 1;
  return cost <= signals.budgetCents ? 0 : 2;
}

function blocked(offering: Offering, signals: RequestSignals): boolean {
  return offering.limited || isOffSeason(offering, signals.month, signals.year).off;
}

function pickGeneric(pool: readonly Offering[], signals: RequestSignals): Offering | null {
  if (pool.length === 0) return null;
  const ranked = pool
    .map((offering, index) => ({ offering, index }))
    .sort((left, right) => {
      const open = Number(blocked(left.offering, signals)) - Number(blocked(right.offering, signals));
      if (open !== 0) return open;
      const budget = budgetRank(left.offering, signals) - budgetRank(right.offering, signals);
      if (budget !== 0) return budget;
      const fit = fitness(right.offering, signals.partySize) - fitness(left.offering, signals.partySize);
      if (fit !== 0) return fit;
      const featured = Number(Boolean(right.offering.featured)) - Number(Boolean(left.offering.featured));
      if (featured !== 0) return featured;
      return left.index - right.index;
    });
  return ranked[0]?.offering ?? null;
}

function categoryMentioned(query: string, category: Category): boolean {
  return CATEGORY_PHRASES[category].some((phrase) => phraseHits(query, phrase));
}

function keywordsDisjoint(query: string, first: Offering, other: Offering): boolean {
  const covered = new Set(matchedKeywords(query, first).map((keyword) => normalize(keyword)));
  return matchedKeywords(query, other).some((keyword) => !covered.has(normalize(keyword)));
}

export function matchKeyword(query: string, catalog: readonly Offering[]): MatchLine[] {
  const signals = parseRequest(query);
  const normalized = signals.normalized;
  if (!normalized) return [];
  const lines: MatchLine[] = [];

  for (const category of CATEGORIES) {
    const pool = catalog.filter((offering) => offering.category === category);
    const ranked = pool
      .map((offering, index) => ({ offering, index, score: keywordScore(normalized, offering) }))
      .filter((item) => item.score > 0)
      .sort((left, right) => {
        const open = Number(blocked(left.offering, signals)) - Number(blocked(right.offering, signals));
        if (open !== 0) return open;
        return right.score - left.score || left.index - right.index;
      });

    let chosen: Offering[] = [];
    if (ranked.length > 0) {
      const first = ranked[0]?.offering;
      if (first) {
        chosen = [first];
        const second = ranked.find((item) => keywordsDisjoint(normalized, first, item.offering));
        if (second) chosen.push(second.offering);
      }
    } else if (categoryMentioned(normalized, category)) {
      const generic = pickGeneric(pool, signals);
      chosen = generic ? [generic] : [];
    }

    for (const offering of chosen) {
      lines.push({ offeringId: offering.id, quantity: quantityFor(offering, signals) });
    }
  }

  return lines;
}

export const keywordTripMatcher: TripMatcher = {
  id: "keyword",
  async match(query, catalog) {
    return matchKeyword(query, catalog);
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseGrokLines(body: unknown, catalog: readonly Offering[]): MatchLine[] {
  if (!isRecord(body) || !Array.isArray(body.lines)) {
    throw new Error("Matcher service returned an unexpected payload.");
  }
  const known = new Set(catalog.map((offering) => offering.id));
  const lines: MatchLine[] = [];
  for (const line of body.lines) {
    if (!isRecord(line) || typeof line.offeringId !== "string" || !known.has(line.offeringId)) continue;
    const quantity = line.quantity;
    if (!Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > MAX_QTY) continue;
    lines.push({ offeringId: line.offeringId, quantity: quantity as number });
  }
  return lines;
}

export function createGrokMatcher(url: string): TripMatcher {
  return {
    id: "grok",
    async match(query, catalog) {
      let response: Response;
      try {
        response = await fetch(url, {
          method: "POST",
          credentials: "omit",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            query,
            offerings: catalog.map((offering) => ({
              id: offering.id,
              name: offering.name,
              category: offering.category,
              area: offering.area,
              description: offering.description,
              unit: offering.unit,
              unitPriceCents: offering.unitPriceCents,
              capacity: offering.capacity,
              keywords: offering.keywords,
            })),
          }),
        });
      } catch {
        throw new Error("Could not reach the matcher service.");
      }
      if (!response.ok) throw new Error(`Matcher service returned ${response.status}.`);
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new Error("Matcher service returned an unreadable payload.");
      }
      return parseGrokLines(body, catalog);
    },
  };
}

export function createMatcher(env: MatcherEnv = {}): TripMatcher {
  const url = env.VITE_MATCHER_URL?.trim();
  if (env.VITE_MATCHER === "grok" && url) return createGrokMatcher(url);
  return keywordTripMatcher;
}

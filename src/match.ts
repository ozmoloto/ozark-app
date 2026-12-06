import { CATEGORIES, type Category, type MatchLine, type Offering } from "./types";

/**
 * TripMatcher is the seam between the text box and the cart.
 * keywordTripMatcher runs locally and needs no API key.
 * Set VITE_MATCHER=grok and VITE_MATCHER_URL to a server you control
 * that calls the xAI API and returns { lines: [{ offeringId, quantity }] }.
 * Keep the API key on that server, not in this app.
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
  boat: ["party barge", "party boat", "jet ski", "jetski", "pontoon", "barge", "boat"],
  dining: ["on the water", "breakfast", "restaurant", "brunch", "dinner", "lunch", "dining", "eat"],
  activity: ["kayaking", "fishing", "kayak", "golf", "activities", "activity"],
  nightlife: [
    "bachelorette",
    "bachelor party",
    "nightlife",
    "night out",
    "bachelor",
    "dance",
    "club",
    "bar",
    "party",
  ],
  ride: ["car service", "transport", "shuttle", "driver", "a ride"],
  event: ["fireworks", "festival", "concert", "tournament", "cruise", "event"],
};

const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

const MAX_QTY = 99;

interface Span {
  start: number;
  end: number;
}

interface Signals {
  partySize: number | null;
  nights: number;
  days: number;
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

function keywordScore(query: string, offering: Offering): number {
  let score = 0;
  for (const keyword of offering.keywords) {
    const options = variants(keyword).sort((a, b) => b.length - a.length);
    const hit = options.find((variant) => findSpans(query, variant).length > 0);
    if (hit) score += hit.length;
  }
  return score;
}

function clampCount(value: number): number {
  return Math.min(14, Math.max(1, value));
}

function explicitCount(query: string, unit: "night" | "day"): number | null {
  const pattern = unit === "night" ? /\b(\d{1,2})\s*nights?\b/ : /\b(\d{1,2})\s*days?\b/;
  const match = query.match(pattern);
  if (!match?.[1]) return null;
  return clampCount(Number(match[1]));
}

function parsePartySize(query: string): number | null {
  const patterns = [
    /\b(?:party of|group of)\s+(\d{1,2})\b/,
    /\b(\d{1,2})\s*(?:people|guests|adults|pax|of us)\b/,
    /\bfor\s+(\d{1,2})\b(?!\s*nights?\b)(?!\s*days?\b)/,
  ];
  for (const pattern of patterns) {
    const match = query.match(pattern);
    if (!match?.[1]) continue;
    const value = Number(match[1]);
    if (value >= 1 && value <= 99) return value;
  }
  return null;
}

function parseSignals(query: string): Signals {
  const nightsNamed = explicitCount(query, "night");
  const daysNamed = explicitCount(query, "day");
  const weekend = mentions(query, "weekend");
  const week = mentions(query, "week");
  const namedDays = WEEKDAYS.filter((day) => mentions(query, day)).length;

  let nights = 1;
  if (nightsNamed !== null) nights = nightsNamed;
  else if (weekend) nights = 2;
  else if (week) nights = 7;

  let days = 1;
  if (daysNamed !== null) days = daysNamed;
  else if (namedDays > 0) days = Math.min(7, namedDays);
  else if (weekend) days = 2;
  else if (week) days = 7;

  return { partySize: parsePartySize(query), nights, days };
}

function copiesForParty(offering: Offering, partySize: number | null): number {
  if (offering.unit === "person" || !partySize || !offering.capacity) return 1;
  return Math.ceil(partySize / offering.capacity);
}

function quantityFor(offering: Offering, signals: Signals): number {
  const copies = copiesForParty(offering, signals.partySize);
  let quantity = copies;
  if (offering.unit === "night") quantity = signals.nights * copies;
  else if (offering.unit === "day") quantity = signals.days * copies;
  else if (offering.unit === "person") quantity = signals.partySize ?? 1;
  return Math.max(1, Math.min(MAX_QTY, quantity));
}

function fitness(offering: Offering, partySize: number | null): number {
  if (!partySize || !offering.capacity) return 0;
  if (offering.capacity >= partySize) return 1000 - (offering.capacity - partySize);
  return -1000 - (partySize - offering.capacity);
}

function pickGeneric(pool: readonly Offering[], partySize: number | null): Offering | null {
  if (pool.length === 0) return null;
  const ranked = pool
    .map((offering, index) => ({ offering, index }))
    .sort((left, right) => {
      const fit = fitness(right.offering, partySize) - fitness(left.offering, partySize);
      if (fit !== 0) return fit;
      const featured =
        Number(Boolean(right.offering.featured)) - Number(Boolean(left.offering.featured));
      if (featured !== 0) return featured;
      return left.index - right.index;
    });
  return ranked[0]?.offering ?? null;
}

function categoryMentioned(query: string, category: Category): boolean {
  return CATEGORY_PHRASES[category].some((phrase) => phraseHits(query, phrase));
}

export function matchKeyword(query: string, catalog: readonly Offering[]): MatchLine[] {
  const normalized = normalize(query);
  if (!normalized) return [];
  const signals = parseSignals(normalized);
  const lines: MatchLine[] = [];

  for (const category of CATEGORIES) {
    const pool = catalog.filter((offering) => offering.category === category);
    const specific = pool
      .map((offering, index) => ({ offering, index, score: keywordScore(normalized, offering) }))
      .filter((item) => item.score > 0)
      .sort((left, right) => right.score - left.score || left.index - right.index)
      .slice(0, 3)
      .map((item) => item.offering);

    let chosen = specific;
    if (chosen.length === 0 && categoryMentioned(normalized, category)) {
      const generic = pickGeneric(pool, signals.partySize);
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
    if (!isRecord(line) || typeof line.offeringId !== "string" || !known.has(line.offeringId)) {
      continue;
    }
    const quantity = line.quantity;
    if (!Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > MAX_QTY) {
      continue;
    }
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

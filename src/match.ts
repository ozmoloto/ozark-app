import { resolvePrice } from "./cart";
import { CATALOG_AS_OF, isOffSeason, inferYear } from "./planner/season";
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
  ride: ["party bus", "limousine", "transport", "shuttle", "driver", "limo", "a ride", "bus"],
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
  adults: number | null;
  kids: number | null;
  ageMin: number | null;
  ageMax: number | null;
  nights: number;
  tripDays: number;
  activityDays: number;
  month: number | null;
  year: number | null;
  /** True when the request did not name a month and the plan uses the catalog month. */
  monthAssumed: boolean;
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

function countInRange(value: number): number | null {
  if (value >= 1 && value <= 99) return value;
  return null;
}

export interface PartyCounts {
  partySize: number | null;
  adults: number | null;
  kids: number | null;
  ageMin: number | null;
  ageMax: number | null;
}

export function parseParty(query: string): PartyCounts {
  const adults = countInRange(Number(query.match(/\b(\d{1,2})\s*adults?\b/)?.[1]));
  const kids = countInRange(Number(query.match(/\b(\d{1,2})\s*(?:kids?|children|child)\b/)?.[1]));
  const ageMatch =
    query.match(/\b(?:ages?|aged)\s+(\d{1,2})\s+to\s+(\d{1,2})\b/) ??
    query.match(/\b(?:kids?|children|child)\s+(\d{1,2})\s+to\s+(\d{1,2})\b/);
  let ageMin = ageMatch?.[1] ? countInRange(Number(ageMatch[1])) : null;
  let ageMax = ageMatch?.[2] ? countInRange(Number(ageMatch[2])) : null;
  if (ageMin === null || ageMax === null) {
    const andAges = query.match(/\b(?:ages?|aged)\s+(\d{1,2})\s+and\s+(\d{1,2})\b/);
    const first = andAges?.[1] ? countInRange(Number(andAges[1])) : null;
    const second = andAges?.[2] ? countInRange(Number(andAges[2])) : null;
    if (first !== null && second !== null) {
      ageMin = Math.min(first, second);
      ageMax = Math.max(first, second);
    }
  }
  if (ageMin === null || ageMax === null) {
    const singleAge = countInRange(Number(query.match(/\bage\s+(\d{1,2})\b/)?.[1]));
    if (singleAge !== null) {
      ageMin = singleAge;
      ageMax = singleAge;
    }
  }
  let partySize: number | null = null;
  if (adults !== null && kids !== null) partySize = Math.min(99, adults + kids);
  else if (adults !== null) partySize = adults;
  else if (kids !== null) partySize = kids;
  else {
    const patterns = [
      /\b(\d{1,2})\s+(?:rowdy\s+)?(?:guys?|men|dudes|buddies)\b/,
      /\b(?:party of|group of)\s+(\d{1,2})\b/,
      /\b(\d{1,2})\s*(?:people|guests|pax|of us)\b/,
      /\bfor\s+(\d{1,2})\b(?!\s*nights?\b)(?!\s*days?\b)(?!\s*hours?\b)(?!\s*adults?\b)(?!\s*kids?\b)(?!\s*children\b)/,
    ];
    for (const pattern of patterns) {
      const match = query.match(pattern);
      const value = match?.[1] ? countInRange(Number(match[1])) : null;
      if (value !== null) {
        partySize = value;
        break;
      }
    }
  }
  return { partySize, adults, kids, ageMin, ageMax };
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
  const monthAssumed = monthIndex < 0;
  const month = monthAssumed ? CATALOG_AS_OF.month : monthIndex + 1;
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

  const party = parseParty(normalized);
  return {
    ...party,
    nights,
    tripDays,
    activityDays,
    month,
    year: inferYear(month),
    monthAssumed,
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

function tooSmallToSleep(offering: Offering, partySize: number | null): boolean {
  return (
    offering.category === "lodging" &&
    partySize !== null &&
    offering.capacity !== undefined &&
    offering.capacity < partySize
  );
}

function tooSmallToCarry(offering: Offering, partySize: number | null): boolean {
  return (
    offering.category === "ride" &&
    partySize !== null &&
    offering.capacity !== undefined &&
    offering.capacity < partySize
  );
}

function hasKeyword(offering: Offering, word: string): boolean {
  return offering.keywords.some((keyword) => normalize(keyword) === word);
}

/** Strip order, then Osage Beach waterfront, then the optional clubs. */
const NIGHT_ROUTE = [
  "roxies-roadhouse",
  "santa-monkey",
  "dog-days",
  "backwater-jacks",
  "club-gq",
  "flirt",
] as const;

const NIGHT_NAMES = ["roxie", "santa monkey", "dog days", "backwater", "club gq", "flirt"] as const;

function routeIndex(offering: Offering): number {
  const byId = NIGHT_ROUTE.findIndex((id) => offering.id === id || offering.id.endsWith(`--${id}`));
  if (byId >= 0) return byId;
  const name = offering.name.toLowerCase();
  const byName = NIGHT_NAMES.findIndex((key) => name.includes(key));
  return byName >= 0 ? byName : NIGHT_ROUTE.length;
}

function nightOut(query: string): boolean {
  if (/\b(rowdy|booze|drinks|nightlife|women|ladies|bachelor|bachelors)\b/.test(query)) return true;
  if (
    query.includes("paint the town") ||
    query.includes("bar crawl") ||
    query.includes("guys night") ||
    query.includes("night out")
  ) {
    return true;
  }
  return /\bbars\b/.test(query);
}

function wantsCrowd(query: string): boolean {
  return /\b(women|ladies|dance|dancing)\b/.test(query);
}

function socialSpot(offering: Offering): boolean {
  const blob = offering.keywords.map((keyword) => normalize(keyword)).join(" ");
  return /\b(dance|dj|crowd)\b/.test(blob);
}

function nightStopRank(offering: Offering | undefined): number {
  if (!offering) return 9;
  if (offering.category === "ride") return 0;
  if (hasKeyword(offering, "optional")) return 2;
  return 1;
}

function pickNightVenues(pool: readonly Offering[], signals: RequestSignals, query: string): Offering[] {
  const bars = pool.filter((offering) => hasKeyword(offering, "crawl"));
  const optional = pool.filter((offering) => hasKeyword(offering, "optional"));
  const crowd = wantsCrowd(query);
  const ranked = [...bars].sort((left, right) => {
    const open = Number(blocked(left, signals)) - Number(blocked(right, signals));
    if (open !== 0) return open;
    if (crowd) {
      const social = Number(socialSpot(right)) - Number(socialSpot(left));
      if (social !== 0) return social;
    }
    return routeIndex(left) - routeIndex(right);
  });
  const chosen: Offering[] = [];
  for (const offering of ranked.filter((item) => !blocked(item, signals))) {
    if (chosen.length >= 4) break;
    chosen.push(offering);
  }
  for (const offering of ranked.filter((item) => blocked(item, signals))) {
    if (chosen.length >= 5) break;
    chosen.push(offering);
  }
  if ((signals.kids ?? 0) > 0) return chosen;
  const extras = [...optional].sort((left, right) => routeIndex(left) - routeIndex(right));
  for (const offering of extras) {
    if (chosen.filter((item) => hasKeyword(item, "optional")).length >= 2) break;
    if (!chosen.includes(offering)) chosen.push(offering);
  }
  return chosen;
}

function kidOuting(query: string): boolean {
  return /\b(kids?|children|child)\b/.test(query);
}

function kidFriendly(offering: Offering): boolean {
  const blob = offering.keywords.map((keyword) => normalize(keyword)).join(" ");
  return /cave|cavern|mini golf|miniature golf|minigolf|go kart|gokart|state park/.test(blob);
}

function activityKind(offering: Offering): string {
  const blob = offering.keywords.map((keyword) => normalize(keyword)).join(" ");
  if (blob.includes("cave") || blob.includes("cavern")) return "cave";
  if (blob.includes("mini golf") || blob.includes("miniature golf") || blob.includes("minigolf")) return "minigolf";
  if (blob.includes("go kart") || blob.includes("gokart") || blob.includes("kart")) return "kart";
  if (blob.includes("state park") || blob.includes("park")) return "park";
  return offering.id;
}

function pickKidActivities(pool: readonly Offering[], signals: RequestSignals): Offering[] {
  const ranked = pool
    .filter((offering) => kidFriendly(offering))
    .map((offering, index) => ({ offering, index }))
    .sort((left, right) => {
      const open = Number(blocked(left.offering, signals)) - Number(blocked(right.offering, signals));
      if (open !== 0) return open;
      const priced = Number(right.offering.unitPriceCents !== null) - Number(left.offering.unitPriceCents !== null);
      if (priced !== 0) return priced;
      const featured = Number(Boolean(right.offering.featured)) - Number(Boolean(left.offering.featured));
      if (featured !== 0) return featured;
      return left.index - right.index;
    });
  const open = ranked.filter((item) => !blocked(item.offering, signals));
  const source = open.length > 0 ? open : ranked.slice(0, 1);
  const chosen: Offering[] = [];
  for (const item of source) {
    if (chosen.length === 0) {
      chosen.push(item.offering);
      continue;
    }
    if (activityKind(item.offering) !== activityKind(chosen[0] as Offering)) {
      chosen.push(item.offering);
      break;
    }
  }
  return chosen;
}

function sleepRank(offering: Offering, partySize: number | null): number {
  if (offering.category !== "lodging" || partySize === null || offering.capacity === undefined) return 1;
  return offering.capacity >= partySize ? 0 : 2;
}

function pickGeneric(pool: readonly Offering[], signals: RequestSignals): Offering | null {
  if (pool.length === 0) return null;
  const ranked = pool
    .map((offering, index) => ({ offering, index }))
    .sort((left, right) => {
      const open = Number(blocked(left.offering, signals)) - Number(blocked(right.offering, signals));
      if (open !== 0) return open;
      const sleep = sleepRank(left.offering, signals.partySize) - sleepRank(right.offering, signals.partySize);
      if (sleep !== 0) return sleep;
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

/** Nightlife stays in a night-out plan. Every other category has to be asked for. */
export function requestWantsCategory(query: string, category: Category): boolean {
  const normalized = normalize(query);
  if (category === "nightlife" && nightOut(normalized)) return true;
  return categoryMentioned(normalized, category);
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
    const pool = catalog.filter(
      (offering) =>
        offering.category === category &&
        !tooSmallToSleep(offering, signals.partySize) &&
        !tooSmallToCarry(offering, signals.partySize),
    );
    const ranked = pool
      .map((offering, index) => ({ offering, index, score: keywordScore(normalized, offering) }))
      .filter((item) => item.score > 0)
      .sort((left, right) => {
        const score = right.score - left.score;
        if (score !== 0) return score;
        const open = Number(blocked(left.offering, signals)) - Number(blocked(right.offering, signals));
        if (open !== 0) return open;
        const sleep = sleepRank(left.offering, signals.partySize) - sleepRank(right.offering, signals.partySize);
        if (sleep !== 0) return sleep;
        return left.index - right.index;
      });

    let chosen: Offering[] = [];
    if (category === "nightlife" && nightOut(normalized)) {
      chosen = pickNightVenues(pool, signals, normalized);
    } else if (ranked.length > 0 && !(category === "dining" && nightOut(normalized) && !categoryMentioned(normalized, "dining"))) {
      const first = ranked[0]?.offering;
      if (first) {
        chosen = [first];
        if (category === "activity") {
          const second = ranked.find((item) => keywordsDisjoint(normalized, first, item.offering));
          if (second) chosen.push(second.offering);
        }
      }
    } else if (category === "activity" && kidOuting(normalized) && !nightOut(normalized)) {
      chosen = pickKidActivities(pool, signals);
    } else if (categoryMentioned(normalized, category)) {
      const generic = pickGeneric(pool, signals);
      chosen = generic ? [generic] : [];
    }

    for (const offering of chosen) {
      lines.push({ offeringId: offering.id, quantity: quantityFor(offering, signals) });
    }
  }

  if (nightOut(normalized)) {
    const byId = new Map(catalog.map((offering) => [offering.id, offering]));
    lines.sort((left, right) => nightStopRank(byId.get(left.offeringId)) - nightStopRank(byId.get(right.offeringId)));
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

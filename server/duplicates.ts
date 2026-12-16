import { writeFileSync } from "node:fs";
import path from "node:path";
import { offerings as appOfferings } from "../src/catalog";
import { coreName, type HubRecord } from "./convert";
import { loadHub } from "./hubFiles";

const APP_CATEGORY: Record<string, string> = {
  eats: "dining",
  marinas: "marina",
  events: "event",
  play: "activity",
  live: "nightlife",
  nights: "nightlife",
  rides: "ride",
  boats: "boat",
  stays: "lodging",
};

/** Directory and marketplace hosts. The same host there is not the same business. */
const AGGREGATORS = new Set([
  "funlake.com",
  "facebook.com",
  "instagram.com",
  "yelp.com",
  "tripadvisor.com",
  "google.com",
  "goo.gl",
  "maps.app.goo.gl",
  "lozlocal.com",
  "bestlakeattractions.com",
  "visitmo.com",
  "youtube.com",
  "tiktok.com",
  "x.com",
  "twitter.com",
  "linkedin.com",
  "opentable.com",
  "eventbrite.com",
  "airbnb.com",
  "vrbo.com",
  "vacasa.com",
  "booking.com",
  "expedia.com",
  "hotels.com",
]);

const GENERIC_NAMES = new Set([
  "bar",
  "grill",
  "restaurant",
  "marina",
  "shuttle",
  "taxi",
  "bus",
  "boat",
  "cruise",
  "club",
  "resort",
  "hotel",
  "cabin",
  "golf",
  "park",
  "lake",
]);

export interface DuplicateSide {
  id: string;
  name: string;
  category: string;
  hub_category: string | null;
  source_url: string | null;
  address: string | null;
  origin: "hub" | "app";
}

export interface DuplicatePair {
  left: DuplicateSide;
  right: DuplicateSide;
  reasons: Array<"normalized name" | "domain" | "address">;
}

export interface DuplicateReport {
  note: string;
  pair_count: number;
  counts_by_category: Record<string, number>;
  counts_by_hub_category: Record<string, number>;
  counts_by_reason: Record<string, number>;
  counts_by_scope: Record<string, number>;
  pairs: DuplicatePair[];
}

export interface Indexed extends DuplicateSide {
  nameKey: string;
  domain: string | null;
  addressKey: string | null;
}

function hostOf(url: string | null): string | null {
  if (!url) return null;
  const first = url.split(/[\s;]/).find((part) => /^https?:\/\//i.test(part));
  if (!first) return null;
  try {
    const host = new URL(first).hostname.replace(/^www\./, "").toLowerCase();
    if (!host || AGGREGATORS.has(host) || host.endsWith(".chambermaster.com")) return null;
    return host;
  } catch {
    return null;
  }
}

function addressKey(value: string | null): string | null {
  if (!value) return null;
  const key = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (key.length < 12 || !/\d/.test(key) || !/[a-z]/.test(key)) return null;
  return key;
}

function usableName(key: string): boolean {
  return key.length >= 4 && !GENERIC_NAMES.has(key);
}

function namesMatch(left: string, right: string): boolean {
  if (!usableName(left) || !usableName(right)) return false;
  if (left === right) return true;
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  return shorter.length >= 8 && (longer === shorter || longer.startsWith(`${shorter} `));
}

function sideOf(record: Indexed): DuplicateSide {
  return {
    id: record.id,
    name: record.name,
    category: record.category,
    hub_category: record.hub_category,
    source_url: record.source_url,
    address: record.address,
    origin: record.origin,
  };
}

export function pairRecords(records: readonly Indexed[]): DuplicatePair[] {
  const domainCount = new Map<string, number>();
  for (const record of records) {
    if (!record.domain) continue;
    domainCount.set(record.domain, (domainCount.get(record.domain) ?? 0) + 1);
  }
  const pairs: DuplicatePair[] = [];
  for (let index = 0; index < records.length; index += 1) {
    for (let other = index + 1; other < records.length; other += 1) {
      const first = records[index];
      const second = records[other];
      if (!first || !second || first.id === second.id) continue;
      const reasons: DuplicatePair["reasons"] = [];
      if (namesMatch(first.nameKey, second.nameKey)) reasons.push("normalized name");
      if (first.addressKey && first.addressKey === second.addressKey) reasons.push("address");
      const sharedDomain = first.domain && first.domain === second.domain ? first.domain : null;
      // A resort or directory host lists many different businesses. Domain alone is a match
      // only when that host has a handful of rows. A shared host still counts when the
      // names or addresses already match.
      if (sharedDomain && ((domainCount.get(sharedDomain) ?? 0) <= 4 || reasons.length > 0)) reasons.push("domain");
      if (reasons.length === 0) continue;
      const [left, right] = first.id < second.id ? [first, second] : [second, first];
      pairs.push({ left: sideOf(left), right: sideOf(right), reasons });
    }
  }
  pairs.sort((left, right) => left.left.id.localeCompare(right.left.id) || left.right.id.localeCompare(right.right.id));
  return pairs;
}

function bump(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1;
}

export function reportFromPairs(pairs: readonly DuplicatePair[]): DuplicateReport {
  const counts_by_category: Record<string, number> = {};
  const counts_by_hub_category: Record<string, number> = {};
  const counts_by_reason: Record<string, number> = {};
  const counts_by_scope: Record<string, number> = {};
  for (const pair of pairs) {
    for (const category of new Set([pair.left.category, pair.right.category])) bump(counts_by_category, category);
    for (const hub of new Set([pair.left.hub_category, pair.right.hub_category])) {
      if (hub) bump(counts_by_hub_category, hub);
    }
    for (const reason of pair.reasons) bump(counts_by_reason, reason);
    const scope =
      pair.left.origin === pair.right.origin ? `${pair.left.origin}-${pair.right.origin}` : "hub-app";
    bump(counts_by_scope, scope);
  }
  return {
    note: "Candidate pairs for a person to merge. This file does not merge or hide any listing.",
    pair_count: pairs.length,
    counts_by_category,
    counts_by_hub_category,
    counts_by_reason,
    counts_by_scope,
    pairs: [...pairs],
  };
}

function hubAddress(record: HubRecord): string | null {
  if (typeof record.address === "string" && record.address.trim()) return record.address.trim();
  const road = record.location?.road?.trim();
  const town = record.location?.town?.trim();
  if (road && town) return `${road}, ${town}`;
  return road ?? null;
}

function indexHub(record: HubRecord): Indexed | null {
  if (!record.id || !record.name) return null;
  const hub = record.category || "hub";
  const address = hubAddress(record);
  const source = (typeof record.source_url === "string" && record.source_url) || (typeof record.website === "string" && record.website) || null;
  return {
    id: `${hub}--${record.id}`,
    name: record.name,
    category: APP_CATEGORY[hub] ?? hub,
    hub_category: hub,
    source_url: source,
    address,
    origin: "hub",
    nameKey: coreName(record.name),
    domain: hostOf(typeof record.website === "string" ? record.website : null) ?? hostOf(source),
    addressKey: addressKey(address),
  };
}

function indexApp(): Indexed[] {
  return appOfferings.map((offering) => ({
    id: offering.id,
    name: offering.name,
    category: offering.category,
    hub_category: null,
    source_url: offering.sourceUrl,
    address: null,
    origin: "app" as const,
    nameKey: coreName(offering.name),
    domain: hostOf(offering.sourceUrl),
    addressKey: null,
  }));
}

export function duplicateReport(root: string): DuplicateReport {
  const records = [...loadHub(root).map(indexHub).filter((row): row is Indexed => row !== null), ...indexApp()];
  return reportFromPairs(pairRecords(records));
}

export function summaryMarkdown(report: DuplicateReport): string {
  const lines = [
    "# Near-duplicate candidates",
    "",
    "These pairs are for a person to review. Nothing in this list is merged, hidden, or dropped from the catalog.",
    "",
    "A pair is counted once for each category it touches. A dining listing paired with a nightlife listing counts in both. A pair can also match for more than one reason, so the reason counts add up to more than the pair total.",
    "",
    "Domain matches from a host with more than four listings (a resort site or a directory) are not pairs by themselves. That host still counts as a reason when the names or the addresses already match.",
    "",
    `Total pairs: ${report.pair_count}`,
    "",
    "## By app category",
    "",
    ...Object.entries(report.counts_by_category)
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .map(([category, count]) => `- ${category}: ${count}`),
    "",
    "## By hub file",
    "",
    ...Object.entries(report.counts_by_hub_category)
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .map(([category, count]) => `- ${category}: ${count}`),
    "",
    "## By why they match",
    "",
    ...Object.entries(report.counts_by_reason)
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .map(([reason, count]) => `- ${reason}: ${count}`),
    "",
    "## By where the two rows live",
    "",
    ...Object.entries(report.counts_by_scope)
      .sort((left, right) => left[0].localeCompare(right[0]))
      .map(([scope, count]) => `- ${scope}: ${count}`),
    "",
    "The full pairs are in `data/duplicate-candidates.json`. Each pair has both ids, names, categories, source URLs, the hub file when the row came from one, and the reasons: normalized name, domain, or address.",
    "",
  ];
  return lines.join("\n");
}

export function writeDuplicateReport(root: string): DuplicateReport {
  const report = duplicateReport(root);
  writeFileSync(path.join(root, "data", "duplicate-candidates.json"), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(path.join(root, "data", "duplicate-candidates.md"), summaryMarkdown(report));
  return report;
}

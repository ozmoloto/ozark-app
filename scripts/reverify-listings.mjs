/**
 * Re-open each listing's sourceUrl and check that the page still contains
 * the business name and, when we stored one, the published price.
 *
 * This is a manual refresh aid. It is not part of `npm test`, and a network
 * failure does not fail the process, so CI does not depend on those sites.
 *
 *   node scripts/reverify-listings.mjs
 *   node scripts/reverify-listings.mjs --sample 15 --seed 20261206
 */
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
function flag(name, fallback) {
  const index = args.indexOf(name);
  if (index < 0) return fallback;
  return args[index + 1] ?? fallback;
}

const sample = Number(flag("--sample", "0"));
const seed = Number(flag("--seed", "20261206"));
const catalog = JSON.parse(readFileSync(new URL("../src/data/offerings.json", import.meta.url), "utf8"));

function mulberry32(start) {
  let state = start >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(items, count, start) {
  const copy = [...items];
  const random = mulberry32(start);
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function fold(value) {
  const visible = value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : " ";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : " ";
    })
    .replace(/&amp;/gi, " and ")
    .replace(/&apos;/gi, "'")
    .replace(/&/g, " and ");
  return visible
    .toLowerCase()
    .replace(/[’‘ʼ]/g, "'")
    .replace(/[^a-z0-9']+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function dollars(cents) {
  const amount = cents / 100;
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

function pricePresent(text, cents) {
  if (cents === 0) return /\bfree\b/i.test(text);
  const amount = dollars(cents);
  const escaped = amount.replace(".", "\\.");
  const pattern = new RegExp(`(?:\\$\\s*)?${escaped}(?:\\.00)?(?!\\d)`, "i");
  return pattern.test(text.replace(/,/g, ""));
}

const chosen =
  sample > 0 ? pick(catalog.offerings, Math.min(sample, catalog.offerings.length), seed) : catalog.offerings;

let mismatches = 0;
for (const offering of chosen) {
  const notes = [];
  let status = 0;
  let text = "";
  try {
    const response = await fetch(offering.sourceUrl, {
      redirect: "follow",
      headers: { "User-Agent": "ozark-app-reverify/1.0", Accept: "text/html" },
      signal: AbortSignal.timeout(20000),
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    notes.push(`fetch failed: ${error instanceof Error ? error.message : "unknown"}`);
  }
  if (status && (status < 200 || status >= 400)) notes.push(`HTTP ${status}`);
  const folded = fold(text);
  const nameOk = folded.includes(fold(offering.name));
  if (!nameOk) notes.push("name not found on the page");
  const priced = offering.unitPriceCents !== null;
  let priceOk = true;
  if (priced && text) {
    priceOk = pricePresent(text, offering.unitPriceCents);
    if (!priceOk) notes.push(`published price ${dollars(offering.unitPriceCents)} not found`);
  }
  const mark = notes.length === 0 ? "ok" : "check";
  if (notes.length > 0) mismatches += 1;
  console.log(
    `${mark}\t${offering.id}\t${offering.category}\tname=${nameOk ? "yes" : "no"}\tprice=${priced ? (priceOk ? "yes" : "no") : "none"}\t${offering.sourceUrl}`,
  );
  for (const note of notes) console.log(`  ${note}`);
}

console.log(`checked ${chosen.length}, flagged ${mismatches}`);
process.exit(0);

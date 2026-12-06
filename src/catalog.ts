import raw from "./data/offerings.json";
import { CATEGORIES, UNITS, type Category, type Offering, type Unit } from "./types";

const ID_PATTERN = /^sample-[a-z0-9-]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseOffering(value: unknown, index: number): Offering {
  if (!isRecord(value)) throw new Error(`Catalog row ${index} is not an object`);
  const id = value.id;
  if (typeof id !== "string" || !ID_PATTERN.test(id)) {
    throw new Error(`Catalog row ${index} needs a sample- id`);
  }
  const name = value.name;
  if (typeof name !== "string" || !name.includes("(demo)")) {
    throw new Error(`${id} name must include (demo)`);
  }
  const description = value.description;
  if (typeof description !== "string" || !description.includes("Placeholder")) {
    throw new Error(`${id} description must say it is a placeholder`);
  }
  if (/@/.test(name + description) || /\d{3}[-.\s]\d{3}[-.\s]\d{4}/.test(name + description)) {
    throw new Error(`${id} must not include contact details`);
  }
  const category = value.category;
  if (typeof category !== "string" || !CATEGORIES.includes(category as Category)) {
    throw new Error(`${id} has an unknown category`);
  }
  const unit = value.unit;
  if (typeof unit !== "string" || !UNITS.includes(unit as Unit)) {
    throw new Error(`${id} has an unknown unit`);
  }
  const unitPriceCents = value.unitPriceCents;
  if (!Number.isInteger(unitPriceCents) || (unitPriceCents as number) <= 0) {
    throw new Error(`${id} needs a positive integer unitPriceCents`);
  }
  if (!Array.isArray(value.keywords) || value.keywords.length === 0) {
    throw new Error(`${id} needs keywords`);
  }
  const keywords = value.keywords.map((keyword) => {
    if (typeof keyword !== "string" || keyword.trim() === "") {
      throw new Error(`${id} has an empty keyword`);
    }
    return keyword;
  });
  const offering: Offering = {
    id,
    name,
    category: category as Category,
    description,
    unitPriceCents: unitPriceCents as number,
    unit: unit as Unit,
    keywords,
  };
  if (value.capacity !== undefined) {
    if (!Number.isInteger(value.capacity) || (value.capacity as number) < 1) {
      throw new Error(`${id} capacity must be a positive integer`);
    }
    offering.capacity = value.capacity as number;
  }
  if (value.featured !== undefined) {
    if (typeof value.featured !== "boolean") throw new Error(`${id} featured must be boolean`);
    offering.featured = value.featured;
  }
  return offering;
}

export function parseCatalog(data: unknown): { notice: string; offerings: Offering[] } {
  if (!isRecord(data)) throw new Error("Catalog must be an object");
  if (data.demo !== true) throw new Error("Catalog must set demo: true");
  if (typeof data.notice !== "string" || data.notice.trim() === "") {
    throw new Error("Catalog needs a notice");
  }
  if (!Array.isArray(data.offerings) || data.offerings.length === 0) {
    throw new Error("Catalog needs offerings");
  }
  const offerings = data.offerings.map((row, index) => parseOffering(row, index));
  const ids = new Set<string>();
  for (const offering of offerings) {
    if (ids.has(offering.id)) throw new Error(`Duplicate catalog id ${offering.id}`);
    ids.add(offering.id);
  }
  return { notice: data.notice, offerings };
}

const catalog = parseCatalog(raw);

export const catalogNotice = catalog.notice;
export const offerings = catalog.offerings;

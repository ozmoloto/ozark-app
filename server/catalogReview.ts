import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { HUB_FILES } from "./convert";

export interface ListingFileReview {
  file: string;
  bytes: number;
  size: number;
  /** True only when the whole file was read and it parses as a list through the last record. */
  complete: boolean;
  records: number;
  lastId: string | null;
}

/** Read every hub file and the app catalog through the last byte, then walk every record. */
export function reviewListingFiles(root: string): ListingFileReview[] {
  const files = [
    ...HUB_FILES.map((name) => path.join(root, "data", "hub", `${name}.json`)),
    path.join(root, "src", "data", "offerings.json"),
  ];
  return files.map((file) => reviewOne(root, file));
}

function reviewOne(root: string, file: string): ListingFileReview {
  const size = statSync(file).size;
  const raw = readFileSync(file);
  const relative = path.relative(root, file);
  if (raw.length !== size) {
    return { file: relative, bytes: raw.length, size, complete: false, records: 0, lastId: null };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString("utf8"));
  } catch {
    return { file: relative, bytes: raw.length, size, complete: false, records: 0, lastId: null };
  }
  const records = listingRecords(parsed);
  if (!records) return { file: relative, bytes: raw.length, size, complete: false, records: 0, lastId: null };
  let lastId: string | null = null;
  for (const record of records) {
    if (!record || typeof record !== "object") {
      return { file: relative, bytes: raw.length, size, complete: false, records: 0, lastId: null };
    }
    lastId = "id" in record && typeof record.id === "string" ? record.id : null;
  }
  return { file: relative, bytes: raw.length, size, complete: true, records: records.length, lastId };
}

function listingRecords(parsed: unknown): unknown[] | null {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === "object" && "offerings" in parsed && Array.isArray(parsed.offerings)) {
    return parsed.offerings;
  }
  return null;
}

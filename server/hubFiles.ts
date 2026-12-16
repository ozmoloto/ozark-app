import { readFileSync } from "node:fs";
import path from "node:path";
import { buildSeedFromRecords, HUB_FILES, type HubRecord, type Seed, chicagoToday } from "./convert";

export function loadHub(root: string): HubRecord[] {
  const records: HubRecord[] = [];
  for (const name of HUB_FILES) {
    const file = path.join(root, "data", "hub", `${name}.json`);
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (!Array.isArray(parsed)) throw new Error(`${name}.json is not a list`);
    for (const record of parsed) {
      if (!record || typeof record !== "object") continue;
      records.push(record as HubRecord);
    }
  }
  return records;
}

export function buildSeed(root: string, today = chicagoToday()): Seed {
  return buildSeedFromRecords(loadHub(root), today);
}

import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { HUB_FILES } from "./convert";
import { reviewListingFiles } from "./catalogReview";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("catalog review", () => {
  it("reads every hub file and the app catalog through the last record", () => {
    const reviews = reviewListingFiles(root);
    expect(reviews.map((review) => review.file).sort()).toEqual(
      [...HUB_FILES.map((name) => path.join("data", "hub", `${name}.json`)), path.join("src", "data", "offerings.json")].sort(),
    );
    for (const review of reviews) {
      expect(review.complete, review.file).toBe(true);
      expect(review.bytes, review.file).toBe(review.size);
      expect(review.records, review.file).toBeGreaterThan(0);
      expect(review.lastId, review.file).toBeTruthy();
    }
    const live = reviews.find((review) => review.file.endsWith(`${path.sep}live.json`));
    const offerings = reviews.find((review) => review.file.endsWith("offerings.json"));
    expect(live?.records).toBeGreaterThan(10);
    expect(offerings?.records).toBeGreaterThan(10);
  });

  it("reports a file that was cut off before the end", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ozark-review-"));
    mkdirSync(path.join(dir, "data", "hub"), { recursive: true });
    mkdirSync(path.join(dir, "src", "data"), { recursive: true });
    const cut = '[{"id":"first","name":"First"},{"id":"last","name":"Never finished"';
    for (const name of HUB_FILES) {
      const body = name === "live" ? cut : '[{"id":"one","name":"One"}]\n';
      writeFileSync(path.join(dir, "data", "hub", `${name}.json`), body);
    }
    writeFileSync(path.join(dir, "src", "data", "offerings.json"), '[{"id":"app","name":"App"}]\n');
    const reviews = reviewListingFiles(dir);
    const live = reviews.find((review) => review.file.endsWith(`${path.sep}live.json`));
    expect(live?.complete).toBe(false);
    expect(live?.records).toBe(0);
    expect(reviews.filter((review) => review.file !== live?.file).every((review) => review.complete)).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });
});
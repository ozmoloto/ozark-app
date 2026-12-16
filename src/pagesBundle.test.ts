import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { planOffline } from "./bundledCatalog";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "dist-pages-check");

const PAGES_REQUESTS = [
  "Night out for 14 adults by party bus",
  "Birthday night out for 20 people by boat and bus",
  "Night out for 8 adults and 2 kids ages 10 and 12 with dinner first",
] as const;

describe("Pages bundle", () => {
  it("builds the Pages site and plans with no API", () => {
    rmSync(outDir, { recursive: true, force: true });
    const env: NodeJS.ProcessEnv = { ...process.env, VITE_BASE: "/ozark-app/", NODE_ENV: "production" };
    delete env.VITEST;
    delete env.VITE_API_BASE;
    const built = spawnSync("npx", ["vite", "build", "--mode", "production", "--outDir", "dist-pages-check", "--emptyOutDir"], {
      cwd: root,
      env,
      encoding: "utf8",
    });
    expect(built.status, built.stderr || built.stdout).toBe(0);

    const files = walk(outDir).filter((file) => file.endsWith(".js") || file.endsWith(".html"));
    expect(files.length).toBeGreaterThan(0);
    const bundled = files.map((file) => readFileSync(file, "utf8")).join("\n");
    expect(bundled).not.toMatch(/fetch\(\s*["'`]\/v1/);
    expect(bundled).not.toContain("Download the React DevTools");
    expect(bundled).not.toContain("ozarks-boats/starter-catalog.json");
    expect(bundled).toContain("dog-days-bar-and-grill");
    expect(readFileSync(path.join(outDir, "index.html"), "utf8")).toContain("/ozark-app/assets/");

    for (const text of PAGES_REQUESTS) {
      const result = planOffline(text, null);
      expect(result.plan.lines.length).toBeGreaterThan(0);
      expect(result.audit).toEqual({
        demoListings: [],
        capacityClaimsWithoutSource: [],
        adultPriceChargedToKid: [],
        unlabeledUnconfirmed: [],
      });
      const keys = result.plan.lines.map((line) => line.offeringId);
      expect(new Set(keys).size).toBe(keys.length);
      for (const line of result.plan.lines) {
        if (line.sourceUrl) expect(line.sourceUrl.startsWith("http")).toBe(true);
        else expect(line.verificationStatus).toBe("unconfirmed");
        if (line.capacity != null) expect(line.fitNote ?? "").not.toMatch(/Capacity unconfirmed/);
      }
    }
    const family = planOffline(PAGES_REQUESTS[2], null);
    expect(family.plan.kids).toBe(2);
    expect(family.plan.lines.some((line) => /club gq|flirt/i.test(line.name))).toBe(false);
    expect(family.plan.lines.some((line) => line.category === "dining")).toBe(true);
  });
});

function walk(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, name.name);
    if (name.isDirectory()) found.push(...walk(file));
    else found.push(file);
  }
  return found;
}

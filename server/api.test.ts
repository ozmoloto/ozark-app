import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate, openMemoryDatabase, type Db } from "./db";
import { handleRequest, refreshCatalog, type AppContext } from "./http";
import { catalogForPlan, planFromCatalog, planVendorKey, seedIfEmpty } from "./store";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const token = "test-admin-token";

let ctx: AppContext;

beforeAll(async () => {
  const db: Db = await openMemoryDatabase();
  await migrate(db, root);
  await seedIfEmpty(db, root);
  ctx = { db, adminToken: token, root, offerings: [] };
  await refreshCatalog(ctx);
}, 120_000);

async function call(pathname: string, init?: RequestInit): Promise<Response> {
  return handleRequest(ctx, new Request(`http://ozarks.test${pathname}`, init));
}

const REQUESTS = [
  "bachelorette night out for 14 adults Saturday, dinner then bars, need a party bus",
  "birthday bar crawl for 20 people by boat and bus",
  "night out for 8 adults and 2 kids ages 10 and 12 with dinner first",
];

describe("catalog API", () => {
  it("answers health, version, and a public catalog with sources", async () => {
    const health = await call("/v1/health");
    expect(health.status).toBe(200);
    const healthBody = (await health.json()) as { ok: boolean; vendors: number };
    expect(healthBody.ok).toBe(true);
    expect(healthBody.vendors).toBeGreaterThan(100);

    const version = await call("/v1/version");
    expect(version.status).toBe(200);
    expect(await version.json()).toMatchObject({ api: "v1" });

    const catalog = await call("/v1/catalog");
    expect(catalog.status).toBe(200);
    const body = (await catalog.json()) as {
      offerings: {
        id: string;
        name: string;
        source_url: string | null;
        last_checked: string | null;
        verificationStatus: string | null;
        unconfirmed: boolean;
        closed: boolean;
      }[];
    };
    expect(body.offerings.length).toBeGreaterThan(100);
    for (const item of body.offerings) {
      if (item.source_url) expect(item.source_url.startsWith("http")).toBe(true);
      else expect(item.unconfirmed).toBe(true);
    }
    expect(body.offerings.every((item) => item.last_checked)).toBe(true);
    expect(body.offerings.some((item) => item.unconfirmed && item.verificationStatus === "unconfirmed")).toBe(true);
    expect(body.offerings.some((item) => item.closed)).toBe(true);
    expect(body.offerings.some((item) => /demo|placeholder|sample listing|test item/i.test(item.name))).toBe(false);
    const unsourced = [
      "eats--branding-iron-restaurant-and-saloon",
      "eats--dry-dockz-bar-and-grill",
      "eats--little-vinny-s-cafe-and-lounge",
      "eats--maggie-s-on-the-lake",
      "eats--the-hideout",
    ];
    for (const id of unsourced) {
      const item = body.offerings.find((row) => row.id === id);
      expect(item?.source_url ?? null).toBeNull();
      expect(item?.unconfirmed).toBe(true);
    }
    expect(body.offerings.some((item) => item.id === "events--masada-on-water-golf-gdg-2026-09-13")).toBe(false);
  });

  it("hides past events and keeps a vendor detail", async () => {
    const past = ctx.offerings.filter((item) => item.past);
    expect(past.length).toBeGreaterThan(0);
    const catalog = (await (await call("/v1/catalog")).json()) as { offerings: { id: string }[] };
    expect(catalog.offerings.some((item) => past.some((row) => row.id === item.id))).toBe(false);
    const sample = catalog.offerings[0];
    expect(sample).toBeTruthy();
    const detail = await call(`/v1/vendors/${encodeURIComponent(ctx.offerings.find((item) => item.id === sample?.id)?.vendorId ?? "")}`);
    expect(detail.status).toBe(200);
  });

  it("rejects admin export without a token and returns the database with one", async () => {
    expect((await call("/admin/export")).status).toBe(401);
    expect((await call("/admin/export", { headers: { authorization: "Bearer wrong" } })).status).toBe(401);
    const allowed = await call("/admin/export", { headers: { authorization: `Bearer ${token}` } });
    expect(allowed.status).toBe(200);
    const dump = (await allowed.json()) as { tables: { vendors: unknown[]; offerings: unknown[] } };
    expect(dump.tables.vendors.length).toBeGreaterThan(100);
    expect(dump.tables.offerings.length).toBeGreaterThan(100);
    const imported = await call("/admin/import", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(dump),
    });
    expect(imported.status).toBe(200);
    expect((await call("/admin/import", { method: "POST", body: "{}" })).status).toBe(401);
  });
});

describe("night-out plans", () => {
  it.each(REQUESTS)("plans %s from real listings", async (text) => {
    const response = await call("/v1/plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      plan: {
        lines: {
          offeringId: string;
          name: string;
          category: string;
          sourceUrl: string;
          lastChecked?: string;
          verificationStatus?: string;
          capacity?: number;
          unit?: string | null;
          unitPriceCents: number | null;
          fitNote: string | null;
        }[];
        kids: number | null;
      };
      audit: {
        demoListings: string[];
        capacityClaimsWithoutSource: string[];
        adultPriceChargedToKid: string[];
        unlabeledUnconfirmed: string[];
      };
    };
    expect(body.plan.lines.length).toBeGreaterThan(0);
    expect(body.audit).toEqual({
      demoListings: [],
      capacityClaimsWithoutSource: [],
      adultPriceChargedToKid: [],
      unlabeledUnconfirmed: [],
    });
    const closed = new Set(ctx.offerings.filter((item) => item.closed).map((item) => item.id));
    const unconfirmed = new Set(
      ctx.offerings.filter((item) => item.verificationStatus === "unconfirmed").map((item) => item.id),
    );
    const vendorKeys = body.plan.lines.map((line) => planVendorKey(line.offeringId, ctx.offerings));
    expect(new Set(vendorKeys).size).toBe(vendorKeys.length);
    for (const line of body.plan.lines) {
      if (line.sourceUrl) expect(line.sourceUrl.startsWith("http")).toBe(true);
      else expect(line.verificationStatus).toBe("unconfirmed");
      expect(line.lastChecked).toBeTruthy();
      expect(closed.has(line.offeringId)).toBe(false);
      if (unconfirmed.has(line.offeringId)) expect(line.verificationStatus).toBe("unconfirmed");
      if (line.fitNote?.includes("Capacity unconfirmed")) expect(line.capacity).toBeUndefined();
    }
    expect(body.plan.lines.some((line) => line.category === "nightlife" || line.category === "dining")).toBe(true);
  });

  it("uses the hub row when an explicit link ties an app row to it", () => {
    const hub = ctx.offerings.find((item) => item.id === "nights--dog-days-bar-and-grill");
    const app = ctx.offerings.find((item) => item.id === "dog-days");
    expect(hub?.origin).toBe("hub");
    expect(app?.origin).toBe("app");
    expect(hub?.winterCaution).toBe(true);
    const linked = ctx.offerings.map((item) =>
      item.id === "dog-days" ? { ...item, sameVendorAs: ["nights--dog-days-bar-and-grill"] } : item,
    );
    expect(catalogForPlan(linked).some((item) => item.id === "dog-days")).toBe(false);
    expect(catalogForPlan(ctx.offerings).some((item) => item.id === "dog-days")).toBe(true);
    const result = planFromCatalog(REQUESTS[0] ?? "", linked);
    const dogDays = result.plan.lines.filter((line) => line.offeringId === "dog-days" || line.offeringId === "nights--dog-days-bar-and-grill");
    expect(dogDays.map((line) => line.offeringId)).toEqual(["nights--dog-days-bar-and-grill"]);
    expect(dogDays[0]?.offSeason).toBe(true);
    const keys = result.plan.lines.map((line) => planVendorKey(line.offeringId, linked));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("keeps Dog Days on a December night out with an off-season label", async () => {
    const response = await call("/v1/plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: REQUESTS[0] }),
    });
    const body = (await response.json()) as {
      plan: { lines: { name: string; offSeason?: boolean }[] };
    };
    const dogDays = body.plan.lines.filter((line) => /dog days/i.test(line.name));
    expect(dogDays.length).toBeGreaterThan(0);
    expect(dogDays.some((line) => line.offSeason)).toBe(true);
  });

  it("includes 21+ clubs for adults and omits them when the party has kids", async () => {
    const adults = (await (
      await call("/v1/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: REQUESTS[0] }),
      })
    ).json()) as { plan: { lines: { name: string }[] } };
    expect(adults.plan.lines.some((line) => /club gq|flirt/i.test(line.name))).toBe(true);
    const family = (await (
      await call("/v1/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: REQUESTS[2] }),
      })
    ).json()) as { plan: { kids: number | null; lines: { name: string; offeringId: string }[] } };
    expect(family.plan.kids).toBe(2);
    const adultOnly = new Set(
      ctx.offerings.filter((item) => item.keywords.some((keyword) => keyword === "optional" || keyword === "gentlemen")).map(
        (item) => item.id,
      ),
    );
    expect(adultOnly.size).toBeGreaterThan(0);
    expect(family.plan.lines.some((line) => adultOnly.has(line.offeringId))).toBe(false);
  });

  it("charges kids a single per-person price and refuses an adult-labeled price", async () => {
    const karts = (await (
      await call("/v1/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "go-karts in December for 2 kids ages 8 to 12" }),
      })
    ).json()) as {
      plan: { lines: { offeringId: string; unitPriceCents: number | null; tierNote: string | null }[] };
      audit: { adultPriceChargedToKid: string[] };
    };
    expect(karts.plan.lines.find((line) => line.offeringId === "gran-rally-go-karts")).toMatchObject({
      unitPriceCents: 1400,
      tierNote: "Per-person price, applies to all ages per source",
    });
    expect(karts.audit.adultPriceChargedToKid).toEqual([]);
    const cruise = (await (
      await call("/v1/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "narrated dinner cruise for 2 adults and 1 kid age 8" }),
      })
    ).json()) as {
      plan: { lines: { priceLabel?: string | null; unit?: string | null; unitPriceCents: number | null; tierNote: string | null }[] };
      audit: { adultPriceChargedToKid: string[] };
    };
    const adultLabeled = cruise.plan.lines.filter(
      (line) => line.unit === "person" && line.priceLabel != null && /\badults?\b/i.test(line.priceLabel),
    );
    expect(adultLabeled.length).toBeGreaterThan(0);
    for (const line of adultLabeled) {
      expect(line.unitPriceCents).toBeNull();
      expect(line.tierNote).toMatch(/Quote needed for kids/);
    }
    expect(cruise.audit.adultPriceChargedToKid).toEqual([]);
  });

  it("asks for a quote for kids and does not bill them an adult rate", async () => {
    const response = await call("/v1/plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text: "night out for 8 adults and 2 kids ages 10 and 12 with dinner first",
        party: { adults: 8, childAges: [10, 12] },
      }),
    });
    const body = (await response.json()) as {
      plan: { kids: number | null; lines: { category: string; tierNote: string | null; unit: string | null; unitPriceCents: number | null }[] };
    };
    expect(body.plan.kids).toBe(2);
    const dinner = body.plan.lines.find((line) => line.category === "dining");
    expect(dinner).toBeTruthy();
    expect(dinner?.unitPriceCents).toBeNull();
    expect(dinner?.tierNote).toMatch(/Quote needed for kids/);
  });

  it("keeps 447 hub vendors and resolves merged ids without folding same-vendor links", async () => {
    const allowed = await call("/admin/export", { headers: { authorization: `Bearer ${token}` } });
    const dump = (await allowed.json()) as {
      tables: { vendors: { origin: string; same_vendor_as?: string[]; merged_from?: string[] }[] };
    };
    expect(dump.tables.vendors.filter((row) => row.origin === "hub")).toHaveLength(447);
    const merged = await call("/v1/vendors/boats--captain-bobs-captained");
    expect(merged.status).toBe(200);
    const mergedBody = (await merged.json()) as { vendorId: string; redirected_from: string | null };
    expect(mergedBody.vendorId).toBe("boats:captain-bobs");
    expect(mergedBody.redirected_from).toBe("boats--captain-bobs-captained");
    const linked = await call("/v1/vendors/nights--landshark");
    const linkedBody = (await linked.json()) as { vendorId: string; same_vendor_as: string[] };
    expect(linkedBody.same_vendor_as.some((id) => id.startsWith("eats--"))).toBe(true);
    const eats = await call("/v1/vendors/eats--landshark-bar-and-grill-margaritaville-lake-resort");
    expect(eats.status).toBe(200);
    const eatsBody = (await eats.json()) as { vendorId: string };
    expect(eatsBody.vendorId).not.toBe(linkedBody.vendorId);
  });

  it("points the replaced app rows at the reviewed hub records", async () => {
    const captain = ctx.offerings.find((item) => item.id === "captain-rons");
    expect(captain?.sourceUrl).toBe("https://captainronsatthelake.com/");
    const paradise = await call("/v1/offerings/paradise-restaurant");
    const paradiseBody = (await paradise.json()) as { id: string; source_url: string | null };
    expect(paradiseBody.id).toBe("eats--paradise-tropical-restaurant-and-bar");
    expect(paradiseBody.source_url).toBe("https://www.paradiseatthelake.com/");
    const shootout = await call("/v1/offerings/shootout");
    const shootoutBody = (await shootout.json()) as { id: string; name: string; past: boolean };
    expect(shootoutBody.id).toBe("events--38th-annual-lake-of-the-ozarks-shootout-race-days");
    expect(shootoutBody.name).toMatch(/Shootout 39/);
    const santa = await call("/v1/offerings/santa-monkey");
    const santaBody = (await santa.json()) as { id: string; source_url: string | null };
    expect(santaBody.id).toBe("eats--malted-monkey-lake-ozark");
    expect(santaBody.source_url).toMatch(/maltedmonkey\.com/);
    const summer = await call("/v1/offerings/hot-summer-nights");
    const summerBody = (await summer.json()) as { id: string; past: boolean };
    expect(summerBody.id).toBe("events--hot-summer-nights-finale-2026-09-11");
    expect(summerBody.past).toBe(true);
    const catalog = (await (await call("/v1/catalog")).json()) as { offerings: { id: string }[] };
    expect(catalog.offerings.some((item) => item.id === summerBody.id || item.id === "hot-summer-nights")).toBe(false);
  });

  it("does not size groups with Captain Bob's unsourced capacity and labels Breezes off-season", async () => {
    const bob = ctx.offerings.find((item) => item.id === "boats--captain-bobs");
    expect(bob?.capacity).toBeUndefined();
    const breezes = ctx.offerings.find((item) => item.id === "eats--breezes-lake-ozark");
    expect(breezes?.winterCaution).toBe(true);
    expect(breezes?.closed).toBe(false);
    const response = await call("/v1/plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "dinner at Breezes for 4 adults this Saturday" }),
    });
    const body = (await response.json()) as { plan: { lines: { name: string; offSeason?: boolean }[] } };
    const line = body.plan.lines.find((item) => /breezes/i.test(item.name));
    expect(line?.offSeason).toBe(true);
  });

  it("plans from a request field and only allows the page origin or GitHub Pages", async () => {
    const planned = await call("/v1/plan", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example" },
      body: JSON.stringify({ request: "Night out for 14 adults by party bus" }),
    });
    expect(planned.status).toBe(200);
    const plan = (await planned.json()) as { plan: { lines: unknown[] } };
    expect(plan.plan.lines.length).toBeGreaterThan(0);
    expect(planned.headers.get("access-control-allow-origin")).toBeNull();

    const pages = await call("/v1/health", { headers: { origin: "https://ozmoloto.github.io" } });
    expect(pages.headers.get("access-control-allow-origin")).toBe("https://ozmoloto.github.io");

    const preflight = await call("/v1/plan", {
      method: "OPTIONS",
      headers: { origin: "https://ozmoloto.github.io", "access-control-request-method": "POST" },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("https://ozmoloto.github.io");

    const adminPreflight = await call("/admin/export", {
      method: "OPTIONS",
      headers: { origin: "https://ozmoloto.github.io", "access-control-request-method": "GET" },
    });
    expect(adminPreflight.headers.get("access-control-allow-origin")).toBeNull();

    const same = await call("/v1/health", { headers: { origin: "http://ozarks.test" } });
    expect(same.headers.get("access-control-allow-origin")).toBe("http://ozarks.test");

    const admin = await call("/admin/export", { headers: { origin: "https://ozmoloto.github.io" } });
    expect(admin.status).toBe(401);
    expect(admin.headers.get("access-control-allow-origin")).toBeNull();

    const evilAdmin = await call("/admin/export", { headers: { origin: "https://evil.example" } });
    expect(evilAdmin.status).toBe(401);
    expect(evilAdmin.headers.get("access-control-allow-origin")).toBeNull();
  });
});

import { timingSafeEqual } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { CatalogOffering } from "./store";
import {
  counts,
  exportDatabase,
  importDatabase,
  findCatalogOffering,
  loadOfferings,
  offeringJson,
  planFromCatalog,
  publicOfferings,
} from "./store";
import type { Db } from "./db";

export const API_VERSION = "v1";

export interface AppContext {
  db: Db;
  adminToken: string | null;
  root: string;
  offerings: CatalogOffering[];
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extra,
    },
  });
}

function tokensMatch(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (match?.[1]) return match[1].trim();
  const alt = request.headers.get("x-admin-token");
  return alt?.trim() || null;
}

export function authorizeAdmin(request: Request, configured: string | null): Response | null {
  const presented = bearer(request);
  if (!presented) return json({ error: "Unauthorized" }, 401);
  if (!configured) return json({ error: "Admin token is not configured" }, 503);
  if (!tokensMatch(presented, configured)) return json({ error: "Unauthorized" }, 401);
  return null;
}

const PAGES_ORIGIN = "https://ozmoloto.github.io";

function isPublicReadOrPlan(pathname: string, method: string): boolean {
  if (pathname === "/v1/plan" && (method === "POST" || method === "OPTIONS")) return true;
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") return false;
  return (
    pathname === "/v1/health" ||
    pathname === "/v1/version" ||
    pathname === "/v1/catalog" ||
    pathname.startsWith("/v1/vendors/") ||
    pathname.startsWith("/v1/offerings/")
  );
}

function cors(request: Request, response: Response): Response {
  const origin = request.headers.get("origin");
  if (!origin) return response;
  let sameOrigin = "";
  try {
    sameOrigin = new URL(request.url).origin;
  } catch {
    return response;
  }
  const pathname = new URL(request.url).pathname;
  const same = origin === sameOrigin;
  const pages = origin === PAGES_ORIGIN && !pathname.startsWith("/admin") && isPublicReadOrPlan(pathname, request.method);
  if (!same && !pages) return response;
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", origin);
  headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
  headers.set("access-control-allow-headers", "content-type, authorization, x-admin-token");
  headers.set("vary", "Origin");
  return new Response(response.body, { status: response.status, headers });
}

function planText(body: unknown): string {
  if (!isRecord(body)) return "";
  if (typeof body.text === "string") return body.text;
  if (typeof body.request === "string") return body.request;
  return "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function partyFrom(value: unknown): { adults?: number; childAges?: (number | null)[] } | undefined {
  if (!isRecord(value)) return undefined;
  const party: { adults?: number; childAges?: (number | null)[] } = {};
  if (value.adults != null) {
    if (!Number.isInteger(value.adults) || (value.adults as number) < 0 || (value.adults as number) > 99) {
      throw new Error("party.adults must be a whole number from 0 to 99.");
    }
    party.adults = value.adults as number;
  }
  if (value.childAges != null) {
    if (!Array.isArray(value.childAges) || value.childAges.length > 30) {
      throw new Error("party.childAges must be a list of ages.");
    }
    party.childAges = value.childAges.map((age) => {
      if (age === null) return null;
      if (!Number.isInteger(age) || (age as number) < 0 || (age as number) > 120) {
        throw new Error("Each child age must be a whole number from 0 to 120, or null.");
      }
      return age as number;
    });
  }
  return party;
}

async function readStatic(root: string, pathname: string): Promise<Response | null> {
  const dist = path.join(root, "dist");
  if (!existsSync(dist)) return null;
  const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const file = path.resolve(dist, relative);
  if (!file.startsWith(dist + path.sep) && file !== path.join(dist, "index.html")) return null;
  let target = file;
  if (!existsSync(target) || !statSync(target).isFile()) {
    if (pathname.startsWith("/v1") || pathname.startsWith("/admin")) return null;
    target = path.join(dist, "index.html");
    if (!existsSync(target)) return null;
  }
  const ext = path.extname(target);
  const body = await readFile(target);
  return new Response(body, {
    headers: {
      "content-type": MIME[ext] ?? "application/octet-stream",
      "cache-control": ext === ".html" ? "no-cache" : "public, max-age=3600",
    },
  });
}

export async function refreshCatalog(ctx: AppContext): Promise<void> {
  ctx.offerings = await loadOfferings(ctx.db);
}

export async function handleRequest(ctx: AppContext, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  if (request.method === "OPTIONS" && (pathname.startsWith("/v1") || pathname.startsWith("/admin"))) {
    return cors(request, new Response(null, { status: 204 }));
  }
  try {
    if (pathname === "/v1/health" && request.method === "GET") {
      await ctx.db.query("SELECT 1 AS ok");
      const tally = await counts(ctx.db);
      return cors(request, json({ ok: true, database: "up", api: API_VERSION, ...tally }));
    }
    if (pathname === "/v1/version" && request.method === "GET") {
      return cors(
        request,
        json({
          api: API_VERSION,
          name: "ozark-app",
          catalogChecked: "2026-12-15",
          staleAfterDays: 30,
        }),
      );
    }
    if (pathname === "/v1/catalog" && request.method === "GET") {
      const since = url.searchParams.get("since");
      let rows = publicOfferings(ctx.offerings);
      if (since && /^\d{4}-\d{2}-\d{2}/.test(since)) {
        rows = rows.filter((row) => !row.lastChecked || row.lastChecked >= since.slice(0, 10));
      }
      const vendors = new Map<string, Record<string, unknown>>();
      for (const row of rows) {
        vendors.set(row.vendorId, {
          id: row.vendorId,
          name: row.name,
          category: row.category,
          source_url: /^https?:\/\//i.test(row.sourceUrl) ? row.sourceUrl : null,
          last_checked: row.lastChecked,
          stale: row.stale === true,
          verification_status: row.verificationStatus,
          closed: row.closed === true,
          town: row.area,
          phone: row.phone ?? null,
        });
      }
      return cors(
        request,
        json({
          asOf: new Date().toISOString(),
          vendors: [...vendors.values()],
          offerings: rows.map(offeringJson),
        }),
      );
    }
    const vendorMatch = pathname.match(/^\/v1\/vendors\/([^/]+)$/);
    if (vendorMatch && request.method === "GET") {
      const id = decodeURIComponent(vendorMatch[1] ?? "");
      const found = findCatalogOffering(ctx.offerings, id);
      if (!found) return cors(request, json({ error: "Not found" }, 404));
      const rows = ctx.offerings.filter((row) => row.vendorId === found.offering.vendorId);
      return cors(
        request,
        json({
          vendorId: found.offering.vendorId,
          redirected_from: found.redirectedFrom,
          same_vendor_as: found.offering.sameVendorAs,
          offerings: rows.map(offeringJson),
        }),
      );
    }
    const offeringMatch = pathname.match(/^\/v1\/offerings\/([^/]+)$/);
    if (offeringMatch && request.method === "GET") {
      const id = decodeURIComponent(offeringMatch[1] ?? "");
      const found = findCatalogOffering(ctx.offerings, id);
      if (!found) return cors(request, json({ error: "Not found" }, 404));
      return cors(
        request,
        json({
          ...offeringJson(found.offering),
          redirected_from: found.redirectedFrom,
          same_vendor_as: found.offering.sameVendorAs,
        }),
      );
    }
    if (pathname === "/v1/plan" && request.method === "POST") {
      const body = (await request.json()) as unknown;
      const text = planText(body);
      if (!isRecord(body) || text.trim() === "") {
        return cors(request, json({ error: "text is required" }, 400));
      }
      if (text.length > 2000) return cors(request, json({ error: "text is too long" }, 400));
      const party = partyFrom(body.party);
      const dates = Array.isArray(body.dates)
        ? body.dates.filter((date): date is string => typeof date === "string" && date.length < 40).slice(0, 14)
        : undefined;
      const result = planFromCatalog(text, ctx.offerings, party, dates);
      return cors(request, json(result));
    }
    if (pathname === "/admin/export" && request.method === "GET") {
      const denied = authorizeAdmin(request, ctx.adminToken);
      if (denied) return denied;
      return json(await exportDatabase(ctx.db));
    }
    if (pathname === "/admin/import" && request.method === "POST") {
      const denied = authorizeAdmin(request, ctx.adminToken);
      if (denied) return denied;
      const body = (await request.json()) as unknown;
      const tally = await importDatabase(ctx.db, body);
      await refreshCatalog(ctx);
      return json({ ok: true, ...tally });
    }
    if (request.method === "GET" || request.method === "HEAD") {
      const file = await readStatic(ctx.root, pathname);
      if (file) return request.method === "HEAD" ? new Response(null, { status: 200, headers: file.headers }) : file;
    }
    if (pathname.startsWith("/v1") || pathname.startsWith("/admin")) return json({ error: "Not found" }, 404);
    return json({ error: "Not found" }, 404);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The server hit a problem.";
    const status = /must be|needs|required|too long/.test(message) ? 400 : 500;
    if (status === 500) console.error(error);
    const response = json({ error: status === 400 ? message : "The server hit a problem." }, status);
    return pathname.startsWith("/v1") ? cors(request, response) : response;
  }
}

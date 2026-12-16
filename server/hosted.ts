import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import initSql from "../migrations/001_init.sql?raw";
import sameVendorSql from "../migrations/002_same_vendor.sql?raw";
import boats from "../data/hub/boats.json" with { type: "json" };
import eats from "../data/hub/eats.json" with { type: "json" };
import events from "../data/hub/events.json" with { type: "json" };
import live from "../data/hub/live.json" with { type: "json" };
import marinas from "../data/hub/marinas.json" with { type: "json" };
import nights from "../data/hub/nights.json" with { type: "json" };
import play from "../data/hub/play.json" with { type: "json" };
import rides from "../data/hub/rides.json" with { type: "json" };
import stays from "../data/hub/stays.json" with { type: "json" };
import weddings from "../data/hub/weddings.json" with { type: "json" };
import { bodyLimitFor, readLimitedWebBody } from "./bodyLimit";
import { buildSeedFromRecords, type HubRecord } from "./convert";
import type { Db } from "./db";
import { handleRequest, refreshCatalog, type AppContext } from "./http";
import { requestUrl } from "./requestUrl";
import { seedIfEmptySeed } from "./store";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrations = [
  ["001_init", initSql],
  ["002_same_vendor", sameVendorSql],
] as const;
const hubRecords = [boats, eats, events, live, marinas, nights, play, rides, stays, weddings].flat() as HubRecord[];

let pending: Promise<AppContext> | undefined;

function database(): Db {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      const result = await pool.query(sql, params);
      return result.rows as T[];
    },
    async exec(sql: string) {
      await pool.query(sql);
    },
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const tx: Db = {
          async query<T>(sql: string, params: unknown[] = []) {
            const result = await client.query(sql, params);
            return result.rows as T[];
          },
          async exec(sql: string) {
            await client.query(sql);
          },
          transaction: () => Promise.reject(new Error("nested")),
          close: async () => undefined,
        };
        const result = await fn(tx);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

async function migrateBundled(db: Db): Promise<void> {
  for (const [id, sql] of migrations) {
    await db.exec(sql);
    await db.query("INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT DO NOTHING", [id]);
  }
}

async function hostedContext(): Promise<AppContext> {
  pending ??= openHosted().catch((error: unknown) => {
    pending = undefined;
    throw error;
  });
  return pending;
}

async function openHosted(): Promise<AppContext> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set. Refusing to start a hosted app on an empty database.");
  }
  const db = database();
  await migrateBundled(db);
  await seedIfEmptySeed(db, () => buildSeedFromRecords(hubRecords));
  const ctx: AppContext = { db, adminToken: process.env.ADMIN_TOKEN?.trim() || null, root, offerings: [] };
  await refreshCatalog(ctx);
  return ctx;
}

function problem(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/** One serverless entry for /v1 and /admin. The URL is the fixed app origin plus the path. */
export async function handleHosted(request: Request): Promise<Response> {
  let pathname = "/";
  let search = "";
  try {
    const incoming = new URL(request.url);
    pathname = incoming.pathname;
    search = incoming.search;
  } catch {
    return problem(400, "The request URL could not be read.");
  }
  const limited = await readLimitedWebBody(request, bodyLimitFor(request.method, pathname));
  if (!limited.ok) {
    return problem(limited.status, limited.status === 413 ? "Request is too large" : "The request body could not be read.");
  }
  const next = new Request(requestUrl(`${pathname}${search}`), {
    method: request.method,
    headers: request.headers,
    body: request.method === "GET" || request.method === "HEAD" || limited.body.length === 0 ? undefined : new Uint8Array(limited.body),
  });
  try {
    return await handleRequest(await hostedContext(), next);
  } catch (error) {
    console.error(error);
    return problem(500, "The server hit a problem.");
  }
}

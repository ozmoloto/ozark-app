import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bodyLimitFor, readLimitedBody } from "./bodyLimit";
import { migrate, openDatabase } from "./db";
import { handleRequest, refreshCatalog, type AppContext } from "./http";
import { seedIfEmpty } from "./store";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function hosted(): boolean {
  return Boolean(process.env.CURSOR_APP_ID) || process.env.NODE_ENV === "production";
}

export function loadAdminToken(dir = root): string | null {
  const fromEnv = process.env.ADMIN_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  if (hosted()) return null;
  const file = path.join(dir, "data", ".admin-token");
  if (existsSync(file)) {
    const token = readFileSync(file, "utf8").trim();
    if (token) return token;
  }
  mkdirSync(path.dirname(file), { recursive: true });
  const token = randomBytes(32).toString("hex");
  writeFileSync(file, `${token}\n`, { mode: 0o600 });
  console.log("Admin token written to data/.admin-token");
  return token;
}

export async function buildContext(databaseUrl = process.env.DATABASE_URL): Promise<AppContext> {
  const dataDir = hosted() ? undefined : path.join(root, "data", "pglite");
  if (!databaseUrl && hosted()) {
    throw new Error("DATABASE_URL is not set. Refusing to start a hosted app on an empty database.");
  }
  if (!databaseUrl && dataDir) mkdirSync(dataDir, { recursive: true });
  const db = await openDatabase(databaseUrl, dataDir ?? "");
  await migrate(db, root);
  const seed = await seedIfEmpty(db, root);
  console.log(
    seed.seeded
      ? `Seeded ${seed.vendors} vendors and ${seed.offerings} offerings`
      : `Database already has ${seed.vendors} vendors and ${seed.offerings} offerings`,
  );
  const ctx: AppContext = { db, adminToken: loadAdminToken(), root, offerings: [] };
  await refreshCatalog(ctx);
  return ctx;
}

const port = Number(process.env.PORT ?? 8787);
const ctx = await buildContext();
const server = createServer(async (req, res) => {
  const host = req.headers.host ?? `127.0.0.1:${port}`;
  const url = `http://${host}${req.url ?? "/"}`;
  const limited = await readLimitedBody(req, bodyLimitFor(req.method ?? "GET", req.url ?? "/"));
  if (!limited.ok) {
    const payload = JSON.stringify({ error: "Request is too large" });
    res.writeHead(413, {
      "content-type": "application/json; charset=utf-8",
      "content-length": Buffer.byteLength(payload),
    });
    res.end(payload);
    return;
  }
  const request = new Request(url, {
    method: req.method,
    headers: req.headers as HeadersInit,
    body: req.method === "GET" || req.method === "HEAD" || limited.body.length === 0 ? undefined : new Uint8Array(limited.body),
  });
  const response = await handleRequest(ctx, request);
  const headers = Object.fromEntries(response.headers.entries());
  res.writeHead(response.status, headers);
  const payload = Buffer.from(await response.arrayBuffer());
  res.end(payload);
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Ozarks API listening on ${port}`);
});

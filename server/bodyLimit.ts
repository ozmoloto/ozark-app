import type { IncomingMessage } from "node:http";

/** A plan body has to hold a 2000-character request plus a small party and date list. */
export const PLAN_BODY_BYTES = 32 * 1024;
/** Admin import carries the catalog. It is still capped. */
export const IMPORT_BODY_BYTES = 12 * 1024 * 1024;
export const DEFAULT_BODY_BYTES = 64 * 1024;

export function bodyLimitFor(method: string, url: string): number {
  const verb = method.toUpperCase();
  if (verb === "GET" || verb === "HEAD" || verb === "OPTIONS") return 0;
  const path = (url.split("?")[0] ?? "/").replace(/\/$/, "") || "/";
  if (path === "/v1/plan") return PLAN_BODY_BYTES;
  if (path === "/admin/import") return IMPORT_BODY_BYTES;
  return DEFAULT_BODY_BYTES;
}

export type BodyRead = { ok: true; body: Buffer } | { ok: false; status: 413 };

/**
 * Stop once the route's byte cap is passed. The extra bytes are not kept,
 * and a Content-Length that is already over the cap is refused before any read.
 */
export async function readLimitedBody(req: IncomingMessage, limit: number): Promise<BodyRead> {
  if (limit <= 0) {
    req.resume();
    return { ok: true, body: Buffer.alloc(0) };
  }
  const declared = headerNumber(req.headers["content-length"]);
  if (declared !== null && declared > limit) {
    req.destroy();
    return { ok: false, status: 413 };
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (total + buf.length > limit) {
      req.destroy();
      return { ok: false, status: 413 };
    }
    chunks.push(buf);
    total += buf.length;
  }
  return { ok: true, body: Buffer.concat(chunks) };
}

function headerNumber(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

import { Readable } from "node:stream";
import type { IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { PLAN_BODY_BYTES, bodyLimitFor, readLimitedBody } from "./bodyLimit";

describe("request body limit", () => {
  it("picks the plan cap from the URL before any body is read", () => {
    expect(bodyLimitFor("POST", "/v1/plan")).toBe(PLAN_BODY_BYTES);
    expect(bodyLimitFor("POST", "/v1/plan?x=1")).toBe(PLAN_BODY_BYTES);
    expect(bodyLimitFor("GET", "/v1/health")).toBe(0);
    expect(bodyLimitFor("POST", "/admin/import")).toBeGreaterThan(PLAN_BODY_BYTES);
  });

  it("refuses a declared Content-Length before reading the stream", async () => {
    let read = false;
    const req = fakeRequest({
      chunks: [Buffer.from("should-not-be-kept")],
      headers: { "content-length": String(PLAN_BODY_BYTES + 1) },
      onRead: () => {
        read = true;
      },
    });
    const result = await readLimitedBody(req, PLAN_BODY_BYTES);
    expect(result).toEqual({ ok: false, status: 413 });
    expect(read).toBe(false);
  });

  it("stops while streaming and does not keep the rest of an oversized body", async () => {
    const kept: Buffer[] = [];
    const chunk = Buffer.alloc(8 * 1024, 1);
    const req = fakeRequest({
      chunks: [chunk, chunk, chunk, chunk, chunk],
      onChunk: (buf) => kept.push(buf),
    });
    const result = await readLimitedBody(req, 10 * 1024);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(413);
    const retained = kept.reduce((sum, buf) => sum + buf.length, 0);
    expect(retained).toBeLessThan(chunk.length * 5);
    expect("body" in result).toBe(false);
  });

  it("returns 400 when the stream errors before it ends", async () => {
    const req = fakeRequest({
      chunks: [],
      failAfter: Buffer.from("partial"),
    });
    const result = await readLimitedBody(req, PLAN_BODY_BYTES);
    expect(result).toEqual({ ok: false, status: 400 });
  });

  it("returns a plan-sized body that fits", async () => {
    const payload = Buffer.from(JSON.stringify({ text: "night out for 14 adults" }));
    const req = fakeRequest({ chunks: [payload] });
    const result = await readLimitedBody(req, PLAN_BODY_BYTES);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.body.toString("utf8")).toBe(payload.toString("utf8"));
  });
});

function fakeRequest(options: {
  chunks: Buffer[];
  headers?: Record<string, string>;
  onRead?: () => void;
  onChunk?: (chunk: Buffer) => void;
  failAfter?: Buffer;
}): IncomingMessage {
  const source = Readable.from(
    (async function* chunks() {
      options.onRead?.();
      for (const chunk of options.chunks) {
        options.onChunk?.(chunk);
        yield chunk;
      }
      if (options.failAfter) {
        yield options.failAfter;
        throw new Error("connection reset");
      }
    })(),
  );
  return Object.assign(source, {
    headers: options.headers ?? {},
    url: "/v1/plan",
    method: "POST",
    destroy: source.destroy.bind(source),
  }) as unknown as IncomingMessage;
}

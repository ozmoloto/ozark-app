import { planOffline } from "./bundledCatalog";
import type { TripPlan } from "./planner/keywordPlanner";

export interface ApiBaseInput {
  configured?: string | null;
  siteBase?: string | null;
  hostname?: string | null;
}

/**
 * Absolute http(s) URLs are the configured API.
 * A same-origin server (site base `/`, and not GitHub Pages) may use a relative `/v1` path.
 * Every other case, including the Pages build, plans from the bundled hub catalog.
 */
export function resolveApiBase(input: ApiBaseInput = {}): string | null {
  const raw = (input.configured ?? "").trim().replace(/\/$/, "");
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw) return null;
  const hostname = (input.hostname ?? "").toLowerCase();
  if (hostname === "github.io" || hostname.endsWith(".github.io")) return null;
  const siteBase = input.siteBase ?? "/";
  if (siteBase === "/") return "";
  return null;
}

export async function postPlan(
  text: string,
  childAges: readonly (number | null)[] | null,
  apiBase: string | null | undefined = import.meta.env.VITE_API_BASE,
  site: { siteBase?: string | null; hostname?: string | null } = {},
): Promise<TripPlan> {
  const base = resolveApiBase({
    configured: apiBase,
    siteBase: site.siteBase ?? import.meta.env.BASE_URL,
    hostname: site.hostname ?? (typeof window === "undefined" ? "" : window.location.hostname),
  });
  if (base === null) return planOffline(text, childAges).plan;
  let response: Response;
  try {
    response = await fetch(`${base}/v1/plan`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        text,
        party: childAges && childAges.length > 0 ? { childAges } : undefined,
      }),
    });
  } catch {
    return planOffline(text, childAges).plan;
  }
  if (response.status === 404 || response.status === 405 || response.status >= 500) {
    return planOffline(text, childAges).plan;
  }
  const body = (await response.json().catch(() => null)) as { error?: string; plan?: TripPlan } | null;
  if (!response.ok) {
    throw new Error(body?.error ?? `The planner returned ${response.status}.`);
  }
  if (!body?.plan) throw new Error("The planner returned an unreadable plan.");
  return body.plan;
}

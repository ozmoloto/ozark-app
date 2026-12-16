import type { TripPlan } from "./planner/keywordPlanner";

const base = (import.meta.env.VITE_API_BASE ?? "").replace(/\/$/, "");

export async function postPlan(text: string, childAges: readonly (number | null)[] | null): Promise<TripPlan> {
  const party = childAges && childAges.length > 0 ? { childAges } : undefined;
  let response: Response;
  try {
    response = await fetch(`${base}/v1/plan`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ text, party }),
    });
  } catch {
    throw new Error("The planner needs a connection. The app can still open offline, and a new plan waits until you are back online.");
  }
  const body = (await response.json().catch(() => null)) as { error?: string; plan?: TripPlan } | null;
  if (!response.ok) {
    throw new Error(body?.error ?? `The planner returned ${response.status}.`);
  }
  if (!body?.plan) throw new Error("The planner returned an unreadable plan.");
  return body.plan;
}

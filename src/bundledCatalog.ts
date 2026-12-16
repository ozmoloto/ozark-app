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
import { buildSeedFromRecords, type HubRecord } from "../server/convert";
import { planFromCatalog, type CatalogOffering, type PlanResult } from "./catalogPlan";
import { catalogFromSeed } from "./catalogFromSeed";

const HUB_LISTS = [boats, eats, events, live, marinas, nights, play, rides, stays, weddings] as const;

let cached: CatalogOffering[] | null = null;

export function bundledOfferings(): CatalogOffering[] {
  if (cached) return cached;
  const records = HUB_LISTS.flat() as HubRecord[];
  cached = catalogFromSeed(buildSeedFromRecords(records));
  return cached;
}

/** A plan from the bundled hub catalog. This does not call the network. */
export function planOffline(text: string, childAges: readonly (number | null)[] | null): PlanResult {
  const party = childAges && childAges.length > 0 ? { childAges: [...childAges] } : undefined;
  return planFromCatalog(text, bundledOfferings(), party);
}

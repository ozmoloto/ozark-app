import offerings from "virtual:public-catalog";
import { planFromCatalog, type CatalogOffering, type PlanResult } from "./catalogPlan";

let cached: CatalogOffering[] | null = null;

export function bundledOfferings(): CatalogOffering[] {
  if (cached) return cached;
  cached = offerings;
  return cached;
}

/** A plan from the public catalog. This does not call the network. */
export function planOffline(text: string, childAges: readonly (number | null)[] | null): PlanResult {
  const party = childAges && childAges.length > 0 ? { childAges: [...childAges] } : undefined;
  return planFromCatalog(text, bundledOfferings(), party);
}

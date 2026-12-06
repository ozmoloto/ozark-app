import type { Offering } from "../types";
import type { TripPlan, TripPlanner } from "./keywordPlanner";

/**
 * NOT WIRED IN. The app never imports this file.
 * There is no API key here, and this function does not call the network.
 *
 * Future setup, when Mark wants live answers instead of the checked catalog:
 *
 * 1. Run a small serverless endpoint on a host in Mark's name (a platform
 *    account he controls). The static GitHub Pages site cannot keep a secret.
 * 2. Put the xAI API key in that host's environment, for example XAI_API_KEY.
 *    Do not put it in any VITE_ variable. Vite would ship it to the browser.
 * 3. The endpoint accepts { query } and calls the xAI API with live web search
 *    enabled, asking for a TripPlan: party size, days, and stops that name
 *    real businesses. It may ground prices in pages it just fetched.
 * 4. The browser would call only that endpoint. This stub shows the shape.
 *
 * Until that host exists, createPlanner() in keywordPlanner.ts stays on the
 * local catalog matcher.
 */
export const liveAiPlanner: TripPlanner = {
  id: "live-ai",
  async plan(_query: string, _catalog: readonly Offering[]): Promise<TripPlan> {
    throw new Error(
      "The live AI planner is not configured. It is a stub with no API key and is not wired to the app.",
    );
  },
};

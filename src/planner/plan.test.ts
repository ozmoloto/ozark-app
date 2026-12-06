import { describe, expect, it } from "vitest";
import { offerings } from "../catalog";
import { EXAMPLE_BACHELORETTE, EXAMPLE_FAMILY, EXAMPLE_FISHING } from "../examples";
import { planTrip } from "./keywordPlanner";

describe("groupItinerary", () => {
  it("puts the bachelorette weekend on Saturday and continues the stay Sunday", () => {
    const plan = planTrip(EXAMPLE_BACHELORETTE, offerings);
    expect(plan.dayPlans.map((day) => day.label)).toEqual(["Saturday", "Sunday"]);
    const saturday = plan.dayPlans[0];
    expect(saturday?.parts.find((part) => part.part === "morning")?.stops).toEqual([]);
    expect(saturday?.parts.find((part) => part.part === "afternoon")?.stops.map((stop) => stop.offeringId)).toEqual([
      "social-barge-tritoon",
    ]);
    expect(saturday?.parts.find((part) => part.part === "evening")?.stops.map((stop) => stop.offeringId)).toEqual([
      "margaritaville-lake-resort",
      "baxters-lakeside-grille",
      "dog-days",
    ]);
    const sunday = plan.dayPlans[1];
    expect(sunday?.parts.find((part) => part.part === "evening")?.stops).toMatchObject([
      { offeringId: "margaritaville-lake-resort", continuation: true },
    ]);
    expect(plan.offSeasonCount).toBe(0);
  });

  it("schedules fishing in the morning and the cabin that night", () => {
    const plan = planTrip(EXAMPLE_FISHING, offerings);
    expect(plan.dayPlans[0]?.label).toBe("Saturday");
    expect(plan.dayPlans[0]?.parts.find((part) => part.part === "morning")?.stops.map((stop) => stop.offeringId)).toEqual([
      "fishin-barge-tritoon",
    ]);
    expect(plan.dayPlans[0]?.parts.find((part) => part.part === "evening")?.stops.map((stop) => stop.offeringId)).toEqual([
      "lake-breeze-resort",
    ]);
    expect(plan.dayPlans[1]?.parts.find((part) => part.part === "evening")?.stops[0]?.continuation).toBe(true);
  });

  it("splits the family weekend into an open cave and an open park", () => {
    const plan = planTrip(EXAMPLE_FAMILY, offerings);
    expect(plan.dayPlans.map((day) => day.label)).toEqual(["Saturday", "Sunday"]);
    expect(plan.dayPlans[0]?.parts.find((part) => part.part === "morning")?.stops.map((stop) => stop.offeringId)).toEqual([
      "bridal-cave",
    ]);
    expect(plan.dayPlans[0]?.parts.find((part) => part.part === "evening")?.stops.map((stop) => stop.name)).toEqual([
      "Lake Breeze Resort",
    ]);
    expect(plan.dayPlans[0]?.parts.find((part) => part.part === "evening")?.stops[0]?.note).toBe("Confirm it sleeps 5.");
    expect(plan.dayPlans[1]?.parts.find((part) => part.part === "morning")?.stops.map((stop) => stop.offeringId)).toEqual([
      "ha-ha-tonka",
    ]);
    expect(plan.dayPlans[1]?.parts.find((part) => part.part === "evening")?.stops[0]?.continuation).toBe(true);
  });
});

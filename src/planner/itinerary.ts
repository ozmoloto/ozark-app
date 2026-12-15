import type { CartLine } from "../types";
import type { RequestSignals } from "../match";

export type DayPartName = "morning" | "afternoon" | "evening";

export interface PlanStop {
  offeringId: string;
  name: string;
  part: DayPartName;
  offSeason: boolean;
  limited: boolean;
  note: string | null;
  continuation: boolean;
}

export interface PlanDay {
  label: string;
  parts: { part: DayPartName; stops: PlanStop[] }[];
}

const PARTS: DayPartName[] = ["morning", "afternoon", "evening"];

function partFor(line: CartLine, query: string): DayPartName {
  const blob = `${line.name} ${line.description}`.toLowerCase();
  const asked = query.toLowerCase();
  switch (line.category) {
    case "lodging":
      return "evening";
    case "nightlife":
      return "evening";
    case "marina":
      return "afternoon";
    case "ride":
      return /bachelorette|nightlife|bar|night|booze|rowdy|paint the town|bar crawl|guys night/.test(asked)
        ? "evening"
        : "afternoon";
    case "event":
      if (/shootout|race/.test(blob)) return "morning";
      if (/music|night|fireworks|new year|cruise/.test(blob)) return "evening";
      return "afternoon";
    case "dining":
      if (/breakfast|brunch/.test(asked)) return "morning";
      if (/\blunch\b/.test(asked)) return "afternoon";
      return "evening";
    case "boat":
      if (/fish/.test(blob) && /fish/.test(asked)) return "morning";
      if (/evening|dinner/.test(blob)) return "evening";
      return "afternoon";
    default:
      if (/mini golf|miniature golf|go-kart|go kart|parasail|trampoline|water park/.test(blob)) return "afternoon";
      return "morning";
  }
}

function dayFor(line: CartLine, query: string, labels: readonly string[]): number {
  const asked = query.toLowerCase();
  const mentioned = labels
    .map((label, index) => ({ index, hit: asked.includes(label.toLowerCase()) }))
    .filter((item) => item.hit);
  if ((line.category === "boat" || line.category === "activity" || line.category === "event") && mentioned.length > 0) {
    return mentioned[0]?.index ?? 0;
  }
  return 0;
}

function stopFrom(line: CartLine, part: DayPartName, continuation: boolean): PlanStop {
  const notes = [
    continuation ? "Stay continues" : null,
    continuation ? null : line.fitNote,
    continuation ? null : line.tierNote,
    continuation ? null : line.offSeasonReason,
    line.limited ? line.seasonalNote : null,
  ];
  return {
    offeringId: line.offeringId,
    name: line.name,
    part,
    offSeason: line.offSeason,
    limited: line.limited,
    note: notes.find((note) => note) ?? null,
    continuation,
  };
}

export function groupItinerary(
  query: string,
  lines: readonly CartLine[],
  signals: RequestSignals,
): PlanDay[] {
  const labels = signals.dayLabels;
  const buckets = labels.map((label) => ({
    label,
    parts: PARTS.map((part) => ({ part, stops: [] as PlanStop[] })),
  }));
  const occupied = new Set<string>();

  for (const line of lines) {
    const part = partFor(line, query);
    let dayIndex = dayFor(line, query, labels);
    if (line.category !== "lodging") {
      while (dayIndex < labels.length - 1 && occupied.has(`${dayIndex}|${part}|${line.category}`)) dayIndex += 1;
      occupied.add(`${dayIndex}|${part}|${line.category}`);
    }
    const partBucket = buckets[dayIndex]?.parts.find((item) => item.part === part);
    partBucket?.stops.push(stopFrom(line, part, false));
  }

  const stay = lines.find((line) => line.category === "lodging");
  if (stay && labels.length > 1) {
    const last = buckets[buckets.length - 1];
    const evening = last?.parts.find((item) => item.part === "evening");
    const already = evening?.stops.some((stop) => stop.offeringId === stay.offeringId);
    if (evening && !already) evening.stops.push(stopFrom(stay, "evening", true));
  }

  return buckets;
}

export function partLabel(part: DayPartName): string {
  if (part === "morning") return "Morning";
  if (part === "afternoon") return "Afternoon";
  return "Evening";
}

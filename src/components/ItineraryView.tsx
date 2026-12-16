import { partLabel, type PlanDay } from "../planner/itinerary";
import type { TripPlan } from "../planner/keywordPlanner";

interface ItineraryViewProps {
  plan: TripPlan | null;
  searched: boolean;
  lineIds: ReadonlySet<string>;
  childAges: readonly (number | null)[];
  onChildAge: (index: number, age: number | null) => void;
}

export function ItineraryView({ plan, searched, lineIds, childAges, onChildAge }: ItineraryViewProps) {
  if (!searched || !plan || plan.lines.length === 0) return null;
  return (
    <section className="itinerary" id="itinerary" data-plan-ready="true" aria-label="Day by day plan">
      <h2>Your plan</h2>
      <p className="plan-meta">{plan.summary}</p>
      {plan.agePrompt ? (
        <div className="age-prompt">
          <p>{plan.agePrompt}</p>
          <div className="age-fields">
            {childAges.map((age, index) => (
              <label key={index}>
                Child {index + 1}
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={120}
                  value={age ?? ""}
                  aria-label={`Age of child ${index + 1}`}
                  onChange={(event) => {
                    const raw = event.target.value;
                    if (raw.trim() === "") {
                      onChildAge(index, null);
                      return;
                    }
                    const value = Number(raw);
                    onChildAge(index, Number.isInteger(value) && value >= 0 && value <= 120 ? value : null);
                  }}
                />
              </label>
            ))}
          </div>
        </div>
      ) : null}
      {plan.budgetNote ? <p className="season-note">{plan.budgetNote}</p> : null}
      {plan.offSeasonCount > 0 ? (
        <p className="season-note">
          {plan.offSeasonCount === 1
            ? "1 stop looks closed or limited for these dates. It is still listed so you can check with the business."
            : `${plan.offSeasonCount} stops look closed or limited for these dates. They are still listed so you can check with the business.`}
        </p>
      ) : null}
      {plan.dayPlans.map((day) => (
        <DayBlock key={day.label} day={day} lineIds={lineIds} plan={plan} />
      ))}
    </section>
  );
}

function DayBlock({
  day,
  lineIds,
  plan,
}: {
  day: PlanDay;
  lineIds: ReadonlySet<string>;
  plan: TripPlan;
}) {
  return (
    <article className="day">
      <h3>{day.label}</h3>
      {day.parts.map((part) => {
        const stops = part.stops.filter((stop) => lineIds.has(stop.offeringId));
        return (
          <div key={part.part} className="day-part">
            <p className="part-label">{partLabel(part.part)}</p>
            {stops.length === 0 ? (
              <p className="open-slot">Nothing requested</p>
            ) : (
              <ul className="stops">
                {stops.map((stop) => {
                  const line = plan.lines.find((item) => item.offeringId === stop.offeringId);
                  return (
                  <li key={`${stop.offeringId}-${stop.continuation ? "again" : "once"}`}>
                    <span className="stop-name">{stop.name}</span>
                    {stop.continuation ? <span className="pill pill-quiet">Stay continues</span> : null}
                    {line?.verificationStatus === "unconfirmed" ? <span className="pill pill-warn">Unconfirmed</span> : null}
                    {line?.stale ? <span className="pill pill-warn">Stale</span> : null}
                    {stop.offSeason ? <span className="pill pill-warn">Off-season</span> : null}
                    {stop.limited ? <span className="pill pill-warn">Limited</span> : null}
                    {stop.note && !stop.continuation ? <span className="stop-note">{stop.note}</span> : null}
                  </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </article>
  );
}

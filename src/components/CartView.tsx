import { cartSummary, lineCharge } from "../cart";
import { capacityLabel, CATEGORY_LABEL, formatUsd, formatUsdSpan, mileLabel } from "../format";
import type { CartLine } from "../types";

interface CartViewProps {
  lines: readonly CartLine[];
  searched: boolean;
  showRequest: boolean;
  locked: boolean;
  onQuantity: (offeringId: string, quantity: number) => void;
  onRemove: (offeringId: string) => void;
  onRequest: () => void;
}

export function CartView({
  lines,
  searched,
  showRequest,
  locked,
  onQuantity,
  onRemove,
  onRequest,
}: CartViewProps) {
  const summary = cartSummary(lines);

  return (
    <section className="cart" id="cart" aria-live="polite">
      <h2>Itemized list</h2>
      {lines.length === 0 ? (
        <p className="empty">
          {searched
            ? "Nothing in the catalog matched that. Try a party barge, a place to stay, dinner, golf, or a cave."
            : "Your list is empty. Describe a day or weekend at the lake and we will build a plan."}
        </p>
      ) : (
        <ul className="lines">
          {lines.map((line) => {
            const charge = lineCharge(line);
            const place = [line.area, mileLabel(line.mileMarker)].filter(Boolean).join(" · ");
            return (
              <li key={line.offeringId} className="line">
                <div className="line-top">
                  <span className="pill">{CATEGORY_LABEL[line.category]}</span>
                  {line.verificationStatus === "unconfirmed" ? <span className="pill pill-warn">Unconfirmed</span> : null}
                  {line.stale ? <span className="pill pill-warn">Stale</span> : null}
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => onRemove(line.offeringId)}
                    disabled={locked}
                  >
                    Remove <span className="sr-only">{line.name}</span>
                  </button>
                </div>
                <h3>{line.name}</h3>
                <p className="place">{place}</p>
                <p className="desc">
                  {line.description}
                  {line.capacity ? ` ${capacityLabel(line.category, line.capacity)}.` : ""}
                </p>
                {line.fitNote ? <p className="season-note">{line.fitNote}</p> : null}
                {line.capacityUnconfirmed && !line.fitNote ? (
                  <p className="season-note">Capacity unconfirmed. This plan does not claim it fits the group.</p>
                ) : null}
                <p className="unit">
                  {/^https?:\/\//i.test(line.sourceUrl) ? (
                    <>
                      Source:{" "}
                      <a href={line.sourceUrl} rel="noreferrer">
                        {line.sourceUrl}
                      </a>
                    </>
                  ) : (
                    "Source: Call to confirm. No source page is published."
                  )}
                  {line.lastChecked ? ` · Checked ${line.lastChecked}` : " · Call to confirm the check date"}
                </p>
                {line.hoursText ? <p className="season-note">{line.hoursText}</p> : null}
                {line.phone ? <p className="unit">Phone {line.phone}. Call to confirm.</p> : null}
                {line.tierNote ? <p className="season-note">{line.tierNote}</p> : null}
                {line.seasonalNote ? <p className="season-note">{line.seasonalNote}</p> : null}
                {line.offSeason ? <p className="season-note">Off-season for the dates in this request.</p> : null}
                <div className="line-bottom">
                  <div className="stepper">
                    <button
                      type="button"
                      aria-label={`Decrease quantity of ${line.name}`}
                      onClick={() => onQuantity(line.offeringId, line.quantity - 1)}
                      disabled={locked || line.quantity <= 1}
                    >
                      −
                    </button>
                    <input
                      aria-label={`Quantity of ${line.name}`}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={99}
                      step={1}
                      value={line.quantity}
                      disabled={locked}
                      onChange={(event) => {
                        const next = event.target.valueAsNumber;
                        if (Number.isInteger(next) && next >= 1 && next <= 99) {
                          onQuantity(line.offeringId, next);
                        }
                      }}
                    />
                    <button
                      type="button"
                      aria-label={`Increase quantity of ${line.name}`}
                      onClick={() => onQuantity(line.offeringId, Math.min(99, line.quantity + 1))}
                      disabled={locked || line.quantity >= 99}
                    >
                      +
                    </button>
                  </div>
                  <div className="money">
                    {charge === null ? (
                      <>
                        <p className="subtotal">Quote needed</p>
                        <p className="unit">
                          Price: check with business.
                          {/^https?:\/\//i.test(line.sourceUrl) ? (
                            <>
                              {" "}
                              <a href={line.sourceUrl} rel="noreferrer">
                                Listing
                              </a>
                            </>
                          ) : (
                            " Call to confirm. No source page is published."
                          )}
                        </p>
                      </>
                    ) : (
                      <>
                        {line.tierSlices && line.tierSlices.length > 0 ? (
                          <ul className="tier-slices">
                            {line.tierSlices.map((slice) => (
                              <li key={slice.label}>
                                {slice.quantity} × {formatUsd(slice.unitPriceCents)} {slice.label}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        <p className="subtotal">
                          {line.priceKind === "starting" && charge.min === charge.max ? "From " : ""}
                          {formatUsdSpan(charge.min, charge.max)}
                        </p>
                        {line.tierSlices && line.tierSlices.length > 0 ? null : (
                          <p className="unit">
                            {line.priceKind === "starting" ? "From " : ""}
                            {formatUsd(line.unitPriceCents ?? 0)} {line.priceLabel ?? "published price"}
                            {line.priceSource ? (
                              <>
                                {" "}
                                ·{" "}
                                <a href={line.priceSource} rel="noreferrer">
                                  Price source
                                </a>
                              </>
                            ) : null}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </div>
                {line.priceNote && !line.description.toLowerCase().includes(line.priceNote.replace(/\s*quote needed\.?$/i, "").trim().toLowerCase()) ? (
                  <p className="season-note">{line.priceNote}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {lines.length > 0 ? (
        <div className="total-bar">
          <div className="total-row">
            <span>Total of known prices</span>
            <strong>{formatUsdSpan(summary.knownCents, summary.knownMaxCents)}</strong>
          </div>
          {summary.quoteCount > 0 ? (
            <p className="unit">
              Total of known prices; {summary.quoteCount} {summary.quoteCount === 1 ? "item needs" : "items need"} a
              quote.
            </p>
          ) : (
            <p className="unit">Every line has a price published on its source page.</p>
          )}
          {summary.startingCount > 0 ? (
            <p className="unit">Some known prices are published starting rates and may be higher.</p>
          ) : null}
          {showRequest ? (
            <button type="button" className="btn" onClick={onRequest}>
              Request this plan
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

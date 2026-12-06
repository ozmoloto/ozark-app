import { cartTotalCents, lineSubtotalCents } from "../cart";
import { capacityLabel, CATEGORY_LABEL, formatUsd, unitLabel } from "../format";
import type { CartLine } from "../types";

interface CartViewProps {
  lines: readonly CartLine[];
  searched: boolean;
  showCheckout: boolean;
  locked: boolean;
  onQuantity: (offeringId: string, quantity: number) => void;
  onRemove: (offeringId: string) => void;
  onCheckout: () => void;
}

export function CartView({
  lines,
  searched,
  showCheckout,
  locked,
  onQuantity,
  onRemove,
  onCheckout,
}: CartViewProps) {
  const total = cartTotalCents(lines);

  return (
    <section className="cart" id="cart" aria-live="polite">
      <h2>Sample cart</h2>
      {lines.length === 0 ? (
        <p className="empty">
          {searched
            ? "Nothing in the sample catalog matched that. Try boats, a place to stay, dinner, or fishing."
            : "Your cart is empty. Describe a day at the lake and we will line up a sample plan."}
        </p>
      ) : (
        <ul className="lines">
          {lines.map((line) => {
            const subtotal = lineSubtotalCents(line.unitPriceCents, line.quantity);
            return (
              <li key={line.offeringId} className="line">
                <div className="line-top">
                  <span className="pill">{CATEGORY_LABEL[line.category]}</span>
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
                <p className="desc">
                  {line.description}
                  {line.capacity ? ` ${capacityLabel(line.category, line.capacity)}.` : ""}
                </p>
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
                      onClick={() => onQuantity(line.offeringId, line.quantity + 1)}
                      disabled={locked || line.quantity >= 99}
                    >
                      +
                    </button>
                  </div>
                  <div className="money">
                    <p className="subtotal">{formatUsd(subtotal)}</p>
                    <p className="unit">
                      Placeholder · {formatUsd(line.unitPriceCents)} {unitLabel(line.unit)}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {lines.length > 0 ? (
        <div className="total-bar">
          <div className="total-row">
            <span>Demo total</span>
            <strong>{formatUsd(total)}</strong>
          </div>
          <p className="unit">Placeholder prices. Nothing in this cart is a real charge.</p>
          {showCheckout ? (
            <button type="button" className="btn" onClick={onCheckout}>
              Checkout
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

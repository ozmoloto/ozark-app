import { useEffect } from "react";
import type { CheckoutResult } from "../checkout";

interface CheckoutPanelProps {
  mode: "demo" | "stripe";
  busy: boolean;
  error: string | null;
  receipt: CheckoutResult | null;
  buyerName: string;
  onSubmit: (contact: { name: string; email: string }) => void;
  onStartOver: () => void;
}

export function CheckoutPanel({
  mode,
  busy,
  error,
  receipt,
  buyerName,
  onSubmit,
  onStartOver,
}: CheckoutPanelProps) {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("checkout")?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
  }, []);

  return (
    <section className="checkout" id="checkout">
      <h2>Request this plan</h2>
      {mode === "demo" ? (
        <p className="mode-note">
          Test/demo only. Request this plan does not book anything, does not charge a card, and does not send this form
          anywhere.
        </p>
      ) : (
        <p className="mode-note">
          Stripe mode. The cart is sent to your checkout server, which can redirect to Stripe. Card handling stays on Stripe.
        </p>
      )}
      {receipt?.status === "demo-accepted" ? (
        <div className="receipt" role="status">
          <p className="thanks">Thanks, {buyerName.trim() || "there"}.</p>
          <p>{receipt.message}</p>
          {receipt.orderId ? (
            <p>
              Reference <code>{receipt.orderId}</code>
            </p>
          ) : null}
          <button type="button" className="btn btn-secondary" onClick={onStartOver}>
            Start over
          </button>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            const data = new FormData(event.currentTarget);
            const name = String(data.get("name") ?? "").trim();
            const email = String(data.get("email") ?? "").trim();
            if (!name || !email) return;
            onSubmit({ name, email });
          }}
        >
          <label>
            Name
            <input name="name" type="text" autoComplete="name" required maxLength={80} />
          </label>
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required maxLength={120} />
          </label>
          <p className="hint">
            {mode === "demo"
              ? "Kept in this browser for the confirmation screen. Demo mode does not send this anywhere."
              : "Sent only to the checkout server you configured."}
          </p>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="btn" disabled={busy}>
            {busy ? "Working…" : mode === "demo" ? "Request this plan" : "Continue to Stripe"}
          </button>
        </form>
      )}
    </section>
  );
}

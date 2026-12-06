import { useMemo, useState } from "react";
import { offerings, catalogNotice } from "./catalog";
import { cartTotalCents, removeLine, setLineQuantity, toCartLines } from "./cart";
import { createCheckoutProvider, type CheckoutResult } from "./checkout";
import { EXAMPLES } from "./examples";
import { createMatcher } from "./match";
import type { CartLine } from "./types";
import { CartView } from "./components/CartView";
import { CheckoutPanel } from "./components/CheckoutPanel";
import { InstallNote } from "./components/InstallNote";
import { PromptBox } from "./components/PromptBox";

const INITIAL_QUERY = EXAMPLES[0];

export function App() {
  const matcher = useMemo(() => createMatcher(import.meta.env), []);
  const checkout = useMemo(
    () =>
      createCheckoutProvider({
        mode: import.meta.env.VITE_CHECKOUT_MODE,
        endpoint: import.meta.env.VITE_CHECKOUT_ENDPOINT,
        publishableKey: import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY,
      }),
    [],
  );

  const [query, setQuery] = useState<string>(INITIAL_QUERY);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [searched, setSearched] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<CheckoutResult | null>(null);
  const [buyerName, setBuyerName] = useState("");

  async function plan(nextQuery: string) {
    const trimmed = nextQuery.trim();
    if (!trimmed) {
      setPlanError("Type what you want to do, then build the cart.");
      return;
    }
    setPlanning(true);
    setPlanError(null);
    setReceipt(null);
    setCheckoutOpen(false);
    setPayError(null);
    try {
      const matches = await matcher.match(trimmed, offerings);
      setLines(toCartLines(matches, offerings));
      setSearched(true);
      requestAnimationFrame(() => {
        if (window.matchMedia("(min-width: 960px)").matches) return;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        document.getElementById("cart")?.scrollIntoView({
          behavior: reduce ? "auto" : "smooth",
          block: "start",
        });
      });
    } catch (error) {
      setPlanError(error instanceof Error ? error.message : "The planner hit a problem. Try again.");
    } finally {
      setPlanning(false);
    }
  }

  function startOver() {
    setQuery(INITIAL_QUERY);
    setLines([]);
    setSearched(false);
    setCheckoutOpen(false);
    setReceipt(null);
    setPayError(null);
    setPlanError(null);
    setBuyerName("");
  }

  return (
    <>
      <a className="skip" href="#plan">
        Skip to the planner
      </a>
      <div className="demo-banner" role="status">
        Sample demo. Listings and prices are placeholders. Checkout is test mode and does not charge a card.
      </div>
      <div className="wrap">
        <header className="hero">
          <div className="brand">
            <Logo />
            <p className="eyebrow">Lake of the Ozarks</p>
          </div>
          <h1 id="plan-title">What do you want to do at the lake?</h1>
          <p className="lede">
            Say it or type it. This demo matches your words to a sample catalog and builds a cart you can edit.
          </p>
        </header>
        <div className="layout">
          <div className="column">
            <PromptBox
              value={query}
              onChange={setQuery}
              onSubmit={() => void plan(query)}
              busy={planning}
              examples={EXAMPLES}
            />
            {planError ? (
              <p className="error" role="alert">
                {planError}
              </p>
            ) : null}
          </div>
          <div className="column">
            <CartView
              lines={lines}
              searched={searched}
              showCheckout={!checkoutOpen}
              locked={receipt !== null}
              onQuantity={(offeringId, quantity) => {
                setLines((current) => setLineQuantity(current, offeringId, quantity));
                setReceipt(null);
              }}
              onRemove={(offeringId) => {
                setLines((current) => removeLine(current, offeringId));
                setReceipt(null);
              }}
              onCheckout={() => {
                setPayError(null);
                setCheckoutOpen(true);
              }}
            />
            {checkoutOpen && lines.length > 0 ? (
              <CheckoutPanel
                mode={checkout.mode}
                busy={paying}
                error={payError}
                receipt={receipt}
                buyerName={buyerName}
                onSubmit={(contact) => {
                  setPaying(true);
                  setPayError(null);
                  void checkout
                    .start({
                      lines: lines.map((line) => ({
                        offeringId: line.offeringId,
                        name: line.name,
                        quantity: line.quantity,
                        unitPriceCents: line.unitPriceCents,
                      })),
                      totalCents: cartTotalCents(lines),
                      contact,
                    })
                    .then((result) => {
                      if (result.status === "redirect" && result.url) {
                        window.location.assign(result.url);
                        return;
                      }
                      setBuyerName(contact.name);
                      setReceipt(result);
                    })
                    .catch((error: unknown) => {
                      setPayError(
                        error instanceof Error
                          ? error.message
                          : "Checkout did not finish. No charge was attempted.",
                      );
                    })
                    .finally(() => setPaying(false));
                }}
                onStartOver={startOver}
              />
            ) : null}
          </div>
        </div>
        <footer className="foot">
          <p>{catalogNotice}</p>
          <p>
            Matching runs in the browser with the{" "}
            {matcher.id === "grok" ? "configured Grok matcher" : "built-in keyword matcher"}. This demo
            ships with no API key.
          </p>
          <InstallNote />
        </footer>
      </div>
    </>
  );
}

function Logo() {
  return (
    <svg className="logo" viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#0f6e68" />
      <circle cx="31" cy="16" r="4.5" fill="#f4e2c4" />
      <path
        d="M6 29.5c3.3 0 3.3-3.4 6.6-3.4s3.3 3.4 6.6 3.4 3.3-3.4 6.6-3.4 3.3 3.4 6.6 3.4 3.3-3.4 6.6-3.4 3.3 3.4 6.6 3.4"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M6 36.5c3.3 0 3.3-2.6 6.6-2.6s3.3 2.6 6.6 2.6 3.3-2.6 6.6-2.6 3.3 2.6 6.6 2.6 3.3-2.6 6.6-2.6 3.3 2.6 6.6 2.6"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

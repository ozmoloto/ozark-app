import { useEffect, useMemo, useState } from "react";

import { offerings, catalogNotice } from "./catalog";
import { cartTotalCents, lineCharge, removeLine, repriceChildAges, setLineQuantity } from "./cart";
import { createCheckoutProvider, type CheckoutResult } from "./checkout";
import { EXAMPLES } from "./examples";
import { createPlanner, type TripPlan } from "./planner/keywordPlanner";
import { applyAppUpdate } from "./pwa";
import { UPDATE_EVENT } from "./pwaPolicy";
import type { CartLine } from "./types";
import { CartView } from "./components/CartView";
import { CheckoutPanel } from "./components/CheckoutPanel";
import { InstallNote } from "./components/InstallNote";
import { ItineraryView } from "./components/ItineraryView";
import { PromptBox } from "./components/PromptBox";

const INITIAL_QUERY = EXAMPLES[0];

export function App() {
  const planner = useMemo(() => createPlanner(), []);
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
  const [plan, setPlan] = useState<TripPlan | null>(null);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [searched, setSearched] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<CheckoutResult | null>(null);
  const [buyerName, setBuyerName] = useState("");
  const [updateReady, setUpdateReady] = useState(false);
  const [childAges, setChildAges] = useState<(number | null)[]>([]);

  useEffect(() => {
    const onUpdate = () => setUpdateReady(true);
    window.addEventListener(UPDATE_EVENT, onUpdate);
    return () => window.removeEventListener(UPDATE_EVENT, onUpdate);
  }, []);

  async function planTrip(nextQuery: string) {
    const trimmed = nextQuery.trim();
    if (!trimmed) {
      setPlanError("Type what you want to do, then build the plan.");
      return;
    }
    setPlanning(true);
    setPlanError(null);
    setReceipt(null);
    setCheckoutOpen(false);
    setPayError(null);
    try {
      const next = await planner.plan(trimmed, offerings);
      setPlan(next);
      setChildAges(Array.from({ length: next.kids ?? 0 }, () => null));
      setLines(next.lines);
      setSearched(true);
      requestAnimationFrame(() => {
        if (window.matchMedia("(min-width: 960px)").matches) return;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        document.getElementById("itinerary")?.scrollIntoView({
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
    setPlan(null);
    setLines([]);
    setSearched(false);
    setCheckoutOpen(false);
    setReceipt(null);
    setPayError(null);
    setPlanError(null);
    setBuyerName("");
    setChildAges([]);
  }

  function updateChildAge(index: number, age: number | null) {
    setChildAges((current) => {
      const next = current.slice();
      next[index] = age;
      return next;
    });
  }

  useEffect(() => {
    if (!plan) return;
    setLines((current) => repriceChildAges(current.length > 0 ? current : plan.lines, offerings, plan, childAges));
  }, [childAges, plan]);

  return (
    <>
      <a className="skip" href="#plan">
        Skip to the planner
      </a>
      {updateReady ? (
        <div className="update-banner" role="status">
          <p>A new version is ready.</p>
          <button type="button" onClick={applyAppUpdate}>
            New version, tap to update
          </button>
        </div>
      ) : null}
      <div className="demo-banner" role="status">
        Real businesses, checked Dec 6, 2026. Prices only when a source page published one. Request this plan is a demo
        and does not book or charge anything.
      </div>
      <div className="wrap">
        <header className="hero">
          <div className="brand">
            <Logo />
            <p className="eyebrow">Lake of the Ozarks</p>
          </div>
          <h1 id="plan-title">What do you want to do at the lake?</h1>
          <p className="lede">{catalogNotice}</p>
        </header>
        <div className="layout">
          <div className="column">
            <PromptBox
              value={query}
              onChange={setQuery}
              onSubmit={() => void planTrip(query)}
              busy={planning}
              examples={EXAMPLES}
            />
            {planError ? (
              <p className="error" role="alert">
                {planError}
              </p>
            ) : null}
            <ItineraryView
              plan={plan}
              searched={searched}
              lineIds={new Set(lines.map((line) => line.offeringId))}
              childAges={childAges}
              onChildAge={updateChildAge}
            />
          </div>
          <div className="column">
            <CartView
              lines={lines}
              searched={searched}
              showRequest={!checkoutOpen}
              locked={receipt !== null}
              onQuantity={(offeringId, quantity) => {
                setLines((current) => setLineQuantity(current, offeringId, quantity));
                setReceipt(null);
              }}
              onRemove={(offeringId) => {
                setLines((current) => removeLine(current, offeringId));
                setReceipt(null);
              }}
              onRequest={() => {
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
                      lines: lines.map((line) => {
                        const charge = lineCharge(line);
                        const exact = charge != null && charge.min === charge.max;
                        return {
                          offeringId: line.offeringId,
                          name: line.name,
                          quantity: exact && line.tierSlices ? 1 : line.quantity,
                          unitPriceCents: exact ? charge.min : line.unitPriceCents,
                        };
                      }),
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
                        error instanceof Error ? error.message : "The request did not finish. Nothing was sent.",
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
          <p>
            Listings checked {offerings[0]?.verifiedOn ?? "2026-12-06"} against each business source. This site does not
            take bookings. Plans are built in the browser from the checked catalog. A live AI planner is stubbed in
            the source and is not connected.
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

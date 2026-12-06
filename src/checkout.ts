import { cartTotalCents } from "./cart";

export interface CheckoutLine {
  offeringId: string;
  name: string;
  quantity: number;
  /** Null when the business has not published a price. Those lines are left out of totalCents. */
  unitPriceCents: number | null;
}

export interface CheckoutContact {
  name: string;
  email: string;
}

export interface CheckoutRequest {
  lines: CheckoutLine[];
  totalCents: number;
  contact: CheckoutContact;
}

export interface CheckoutResult {
  mode: "demo" | "stripe";
  status: "demo-accepted" | "redirect";
  orderId?: string;
  url?: string;
  message: string;
}

export interface CheckoutEnv {
  mode?: string;
  endpoint?: string;
  publishableKey?: string;
}

export interface CheckoutProvider {
  mode: "demo" | "stripe";
  /** Present only when configured. The Stripe secret key never belongs in this app. */
  publishableKey?: string;
  start(request: CheckoutRequest): Promise<CheckoutResult>;
}

export const DEMO_CHECKOUT_MESSAGE =
  "Demo only. This request stays on this device. Nothing was sent, booked, or charged.";

export const STRIPE_ENDPOINT_ERROR =
  "Stripe Checkout is not configured. Set VITE_CHECKOUT_ENDPOINT to your server that creates a Checkout Session. No charge was attempted.";

function demoOrderId(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `demo-${hex}`;
}

function assertRequest(request: CheckoutRequest): void {
  if (request.lines.length === 0) throw new Error("Cart is empty.");
  const total = cartTotalCents(request.lines);
  if (total !== request.totalCents) {
    throw new Error("Cart total did not match the line items.");
  }
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

async function startDemoCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
  assertRequest(request);
  return {
    mode: "demo",
    status: "demo-accepted",
    orderId: demoOrderId(),
    message: DEMO_CHECKOUT_MESSAGE,
  };
}

async function startStripeCheckout(
  request: CheckoutRequest,
  endpoint: string | undefined,
): Promise<CheckoutResult> {
  assertRequest(request);
  if (!endpoint) throw new Error(STRIPE_ENDPOINT_ERROR);
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(request),
    });
  } catch {
    throw new Error("Could not reach the checkout server. No charge was attempted.");
  }
  if (!response.ok) {
    throw new Error(`Checkout server returned ${response.status}. No charge was attempted.`);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("Checkout server returned an unreadable response. No charge was attempted.");
  }
  const url = isRecord(body) ? body.url : undefined;
  if (!isHttpUrl(url)) {
    throw new Error("Checkout server did not return a url. No charge was attempted.");
  }
  return {
    mode: "stripe",
    status: "redirect",
    url,
    message: "Redirecting to Stripe Checkout.",
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function createCheckoutProvider(env: CheckoutEnv = {}): CheckoutProvider {
  if (env.mode === "stripe") {
    return {
      mode: "stripe",
      publishableKey: env.publishableKey || undefined,
      start: (request) => startStripeCheckout(request, env.endpoint?.trim() || undefined),
    };
  }
  return {
    mode: "demo",
    start: (request) => startDemoCheckout(request),
  };
}

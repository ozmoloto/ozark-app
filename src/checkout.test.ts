import { afterEach, describe, expect, it } from "vitest";
import { DEMO_CHECKOUT_MESSAGE, createCheckoutProvider, type CheckoutRequest } from "./checkout";

const originalFetch = globalThis.fetch;

function request(totalCents = 1000): CheckoutRequest {
  return {
    lines: [{ offeringId: "sample-x", name: "Sample X (demo)", quantity: 1, unitPriceCents: totalCents }],
    totalCents,
    contact: { name: "Ada", email: "ada@example.com" },
  };
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("demo checkout", () => {
  it("accepts an order locally and does not call the network", async () => {
    let called = false;
    globalThis.fetch = async () => {
      called = true;
      throw new Error("network should not be used");
    };
    const provider = createCheckoutProvider({ mode: "demo", endpoint: "https://example.test/pay" });
    expect(provider.mode).toBe("demo");
    const result = await provider.start(request());
    expect(called).toBe(false);
    expect(result.mode).toBe("demo");
    expect(result.status).toBe("demo-accepted");
    expect(result.orderId).toMatch(/^demo-[0-9a-f]{8}$/);
    expect(result.message).toBe(DEMO_CHECKOUT_MESSAGE);
  });

  it("refuses an empty cart and a total that does not match", async () => {
    const provider = createCheckoutProvider();
    await expect(provider.start({ ...request(), lines: [] })).rejects.toThrow(/empty/i);
    await expect(provider.start({ ...request(1000), totalCents: 50 })).rejects.toThrow(/total/i);
  });

  it("accepts a cart whose only prices are unpublished", async () => {
    const provider = createCheckoutProvider();
    const result = await provider.start({
      lines: [{ offeringId: "stay", name: "A resort", quantity: 2, unitPriceCents: null }],
      totalCents: 0,
      contact: { name: "Ada", email: "ada@example.com" },
    });
    expect(result.status).toBe("demo-accepted");
  });
});

describe("stripe checkout seam", () => {
  it("stays on the keyword-free demo provider until stripe mode is set", () => {
    expect(createCheckoutProvider({}).mode).toBe("demo");
    expect(createCheckoutProvider({ mode: "stripe" }).mode).toBe("stripe");
  });

  it("does not charge when the endpoint is missing", async () => {
    const provider = createCheckoutProvider({ mode: "stripe" });
    await expect(provider.start(request())).rejects.toThrow(/No charge was attempted/);
  });

  it("redirects to the https url returned by the configured server", async () => {
    const provider = createCheckoutProvider({
      mode: "stripe",
      endpoint: "https://example.test/checkout",
    });
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ url: "https://checkout.stripe.com/c/pay/cs_test_demo" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    const result = await provider.start(request());
    expect(result).toMatchObject({
      mode: "stripe",
      status: "redirect",
      url: "https://checkout.stripe.com/c/pay/cs_test_demo",
    });
  });

  it("refuses a non-http redirect", async () => {
    const provider = createCheckoutProvider({
      mode: "stripe",
      endpoint: "https://example.test/checkout",
    });
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ url: "javascript:alert(1)" }), { status: 200 });
    await expect(provider.start(request())).rejects.toThrow(/did not return a url/);
  });
});

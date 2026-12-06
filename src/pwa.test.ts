import { describe, expect, it } from "vitest";
import { updateAction } from "./pwaPolicy";

describe("service worker updates", () => {
  it("reloads once when a new version activates", () => {
    expect(updateAction(false)).toBe("reload");
  });

  it("shows the update banner instead of reloading again in the same visit", () => {
    expect(updateAction(true)).toBe("banner");
  });
});
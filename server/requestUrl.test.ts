import { describe, expect, it } from "vitest";
import { requestUrl } from "./requestUrl";

describe("request URL", () => {
  it("uses the fixed app origin and ignores a host header", () => {
    expect(requestUrl("/v1/health")).toBe("https://ozark-app.apps.grok.bot/v1/health");
    expect(requestUrl("/v1/plan?x=1")).toBe("https://ozark-app.apps.grok.bot/v1/plan?x=1");
    expect(requestUrl("admin/export")).toBe("https://ozark-app.apps.grok.bot/admin/export");
  });
});
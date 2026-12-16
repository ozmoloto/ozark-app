import { describe, expect, it, vi } from "vitest";
import { postPlan, resolveApiBase } from "./api";

describe("API base", () => {
  it("ignores a missing or relative base so Pages never calls /v1", () => {
    expect(resolveApiBase({ configured: undefined, siteBase: "/ozark-app/", hostname: "ozmoloto.github.io" })).toBeNull();
    expect(resolveApiBase({ configured: "", siteBase: "/ozark-app/", hostname: "localhost" })).toBeNull();
    expect(resolveApiBase({ configured: "/v1", siteBase: "/", hostname: "localhost" })).toBeNull();
    expect(resolveApiBase({ configured: "", siteBase: "/", hostname: "ozmoloto.github.io" })).toBeNull();
    expect(resolveApiBase({ configured: "", siteBase: "/", hostname: "localhost" })).toBe("");
    expect(resolveApiBase({ configured: "https://api.example.test/ozarks", siteBase: "/ozark-app/" })).toBe(
      "https://api.example.test/ozarks",
    );
  });

  it("builds a plan without calling fetch when no API is configured", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const plan = await postPlan("night out for 8 adults and 2 kids ages 10 and 12 with dinner first", null, "", {
      siteBase: "/ozark-app/",
      hostname: "ozmoloto.github.io",
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(plan.lines.length).toBeGreaterThan(0);
    expect(plan.kids).toBe(2);
    expect(plan.lines.some((line) => /club gq|flirt/i.test(line.name))).toBe(false);
    vi.unstubAllGlobals();
  });
});

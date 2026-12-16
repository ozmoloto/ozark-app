import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("Grok Build app config", () => {
  it("builds the root front end and Nitro server routes", () => {
    const config = JSON.parse(readFileSync(path.join(root, "cursor-app.json"), "utf8")) as {
      build?: string;
      outputDirectory?: string;
      database?: string;
    };
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    const nitro = readFileSync(path.join(root, "nitro.config.ts"), "utf8");
    expect(config.database).toBe("postgres");
    expect(config.build).toBe("npm run build");
    expect(config.outputDirectory).toBeUndefined();
    expect(pkg.scripts.build).toContain("NITRO=1");
    expect(pkg.scripts.build).toContain("VITE_BASE=/");
    expect(pkg.scripts["build:pages"]).toContain("VITE_BASE=/ozark-app/");
    expect(pkg.scripts["build:host"]).not.toContain("NITRO=1");
    expect(nitro).toContain('preset: "vercel"');
    expect(nitro).toContain('serverDir: "./host"');
    expect(readFileSync(path.join(root, "host/routes/v1/[...].ts"), "utf8")).toContain("handleHosted");
    expect(readFileSync(path.join(root, "host/routes/admin/[...].ts"), "utf8")).toContain("handleHosted");
    expect(readFileSync(path.join(root, "src/bundledCatalog.ts"), "utf8")).not.toContain("data/hub");
  });
});
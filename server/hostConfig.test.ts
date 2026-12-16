import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("Grok Build app config", () => {
  it("builds the root front end and starts the Node server", () => {
    const config = JSON.parse(readFileSync(path.join(root, "cursor-app.json"), "utf8")) as {
      build?: string;
      start?: string;
      outputDirectory?: string;
      database?: string;
    };
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(config.database).toBe("postgres");
    expect(config.build).toBe("npm run build:host");
    expect(config.start).toBe("npm start");
    expect(config.outputDirectory).toBeUndefined();
    expect(pkg.scripts["build:host"]).toContain("VITE_BASE=/");
    expect(pkg.scripts.start).toBe("tsx server/index.ts");
    expect(pkg.scripts.prestart).toBe("npm run build:host");
    expect(pkg.scripts.build).not.toContain("VITE_BASE=/");
  });
});
/// <reference types="vitest/config" />
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nitro } from "nitro/vite";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { catalogFromSeed } from "./src/catalogFromSeed";
import { buildSeed } from "./server/hubFiles";

const repoRoot = path.dirname(fileURLToPath(import.meta.url));

function publicCatalogPlugin(): Plugin {
  const virtual = "virtual:public-catalog";
  const resolved = "\0public-catalog";
  const source = `export default ${JSON.stringify(catalogFromSeed(buildSeed(repoRoot)))}`;
  return {
    name: "public-catalog",
    resolveId(id) {
      if (id === virtual) return resolved;
    },
    load(id) {
      if (id === resolved) return source;
    },
  };
}

// GitHub Pages stays at /ozark-app/. The hosted app sets VITE_BASE=/.
const base = process.env.VITE_BASE ?? "/ozark-app/";
const htmlPattern =
  base === "/"
    ? /^\/(?:index\.html)?(?:\?.*)?$/
    : new RegExp(`${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}?(?:index\\.html)?(?:\\?.*)?$`);

export default defineConfig({
  base,
  plugins: [
    ...(process.env.NITRO === "1" && !process.env.VITEST ? [nitro()] : []),
    publicCatalogPlugin(),
    react(),
    ...(process.env.VITEST
      ? []
      : [
          VitePWA({
            registerType: "autoUpdate",
            injectRegister: null,
            manifest: {
              id: base,
              name: "Lake of the Ozarks Trip Planner",
              short_name: "Ozark Planner",
              description:
                "Plan a Lake of the Ozarks trip from real public listings. Requesting a plan is a demo and does not book anything.",
              theme_color: "#0f6e68",
              background_color: "#f3efe6",
              display: "standalone",
              start_url: base,
              scope: base,
              lang: "en",
              icons: [
                { src: "pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
                { src: "pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
                {
                  src: "pwa-maskable-512.png",
                  sizes: "512x512",
                  type: "image/png",
                  purpose: "maskable",
                },
              ],
            },
            workbox: {
              // Hashed JS and CSS stay in the precache. index.html is NetworkFirst
              // below so a phone does not keep serving the previous document.
              globPatterns: ["**/*.{js,css,svg,png,ico,webmanifest}"],
              navigateFallback: undefined,
              cleanupOutdatedCaches: true,
              skipWaiting: true,
              clientsClaim: true,
              runtimeCaching: [
                {
                  urlPattern: htmlPattern,
                  handler: "NetworkFirst",
                  options: {
                    cacheName: "html-pages",
                    expiration: { maxEntries: 4, maxAgeSeconds: 7 * 24 * 60 * 60 },
                  },
                },
                {
                  urlPattern: /\/v1\/(?:catalog|version|health|vendors|offerings)\b/,
                  handler: "NetworkFirst",
                  options: {
                    cacheName: "ozark-api",
                    expiration: { maxEntries: 32, maxAgeSeconds: 7 * 24 * 60 * 60 },
                    networkTimeoutSeconds: 4,
                  },
                },
              ],
            },
          }),
        ]),
  ],
  server: {
    proxy: {
      "/v1": "http://127.0.0.1:8787",
      "/admin": "http://127.0.0.1:8787",
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "server/**/*.test.ts"],
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});

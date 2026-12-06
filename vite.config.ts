/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// Project site: https://ozmoloto.github.io/ozark-app/
const base = "/ozark-app/";

export default defineConfig({
  base,
  plugins: [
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
                "Demo trip planner. Describe a Lake of the Ozarks day and get a sample cart of placeholder listings.",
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
              globPatterns: ["**/*.{js,css,html,svg,png,ico,webmanifest}"],
              navigateFallback: "index.html",
            },
          }),
        ]),
  ],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});

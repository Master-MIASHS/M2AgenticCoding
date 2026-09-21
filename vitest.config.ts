import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    // Vitest résout node_modules avec les conditions Node (pas 'browser'),
    // ce qui chargerait le build SSR de Svelte (pas de mount()). On ajoute
    // la condition 'browser' pour obtenir le build client.
    conditions: ["browser"],
  },
  test: {
    globals: true,
  },
});

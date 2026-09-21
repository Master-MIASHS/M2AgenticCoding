import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

// NOTE (Testing/Integration/CI) : config minimale pour tester les composants
// Svelte 5 sous Vitest (plugin svelte + DOM + résolution client de `svelte`).
// Ajoutée par le lot `feat/home-shell` faute de config existante ; à reprendre /
// étendre par l'équipe Testing/CI si besoin (setup files, coverage, projects...).
export default defineConfig({
  plugins: [svelte()],
  resolve: {
    conditions: ['browser'],
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.{test,spec}.ts', 'tests/**/*.{test,spec}.ts'],
  },
})

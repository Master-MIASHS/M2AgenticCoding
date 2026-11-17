import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

/**
 * Test de non-régression pour eslint.config.js (voir issue #120, #42, PR #75).
 *
 * Sans la délégation du parsing TypeScript aux <script lang="ts"> dans
 * eslint-plugin-svelte, toute syntaxe TS réelle (type, interface,
 * génériques...) dans un .svelte fait planter le parsing avec
 * "Unexpected token" — ce bug a été découvert indépendamment plusieurs
 * fois avant d'être corrigé. Ce test linte un extrait minimal mais
 * représentatif (type + interface + $props()) directement via l'API
 * Node d'ESLint, sans dépendre d'un fichier .svelte réel du repo, pour
 * qu'une régression de config soit attrapée par `npm test` plutôt que
 * redécouverte au hasard sur une future PR Svelte.
 */
const SVELTE_COMPONENT_WITH_REAL_TS = `<script lang="ts">
  type CanaryValue = number;

  interface CanaryProps {
    value: CanaryValue;
  }

  let { value }: CanaryProps = $props();
</script>

<div>{value}</div>
`;

describe('eslint.config.js — TypeScript dans les <script lang="ts"> des .svelte', () => {
  it('parse un type et une interface sans erreur fatale', async () => {
    const eslint = new ESLint({ cwd: process.cwd() });

    const results = await eslint.lintText(SVELTE_COMPONENT_WITH_REAL_TS, {
      filePath: 'canary.svelte',
    });

    const fatalErrors = results.flatMap((result) => result.messages).filter((m) => m.fatal);

    expect(fatalErrors).toEqual([]);
  });
});

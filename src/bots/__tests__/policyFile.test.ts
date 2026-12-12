/**
 * Tests du générateur de politiques RL (src/bots/rl/policyFile.ts).
 *
 * Le générateur doit produire EXACTEMENT le format des fichiers committés :
 * sinon `npm run rl:regen` réécrirait les six politiques à chaque passage,
 * et le diff d'une vraie régénération serait noyé dans du bruit de format.
 * Ces tests ne réentraînent rien (c'est le rôle de rl.test.ts) : ils
 * rendent la politique committée et comparent au fichier sur disque.
 */

import { describe, expect, it } from 'vitest'

import { renderPolicyFile } from '../rl/policyFile'
import { RL_STRATEGIES } from '../rl/definitions'
import { TRAINING_PLAN } from '../rl/trainingPlan'

/** Texte brut des fichiers committés, par nom de module (Vite `?raw`). */
const FICHIERS: Record<string, string> = import.meta.glob('../rl/policies/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
})

describe.each(TRAINING_PLAN.map((entry) => [entry.bot, entry] as const))(
  'fichier de politique — %s',
  (_nom, entry) => {
    it('est rendu à l’octet près par le générateur', () => {
      const strategy = Object.values(RL_STRATEGIES).find((s) => s.policy.bot === entry.bot)
      expect(strategy, `aucune stratégie pour ${entry.bot}`).toBeDefined()

      const surDisque = FICHIERS[`../rl/policies/${entry.module}.ts`]
      expect(surDisque, `fichier ${entry.module}.ts introuvable`).toBeDefined()

      expect(renderPolicyFile(entry, strategy!.policy)).toBe(surDisque)
    })
  },
)

/**
 * ============================================================
 * Génération des fichiers de politiques RL (src/bots/rl/policies/)
 * ------------------------------------------------------------
 * Les politiques sont des fichiers GÉNÉRÉS : le test de
 * reproductibilité (`rl.test.ts`) réentraîne chaque entrée du plan
 * (`TRAINING_PLAN`) et compare à la politique committée. Il échoue
 * dès qu'une récompense, un scénario, la discrétisation OU UNE RÈGLE
 * DU CORE change — il faut alors régénérer :
 *
 *   npm run rl:regen
 *
 * (script `regeneratePolicies.mjs`, qui charge ce module via Vite et
 * réécrit les six fichiers). L'entraînement est déterministe : sans
 * changement de code, la commande réécrit les fichiers à l'octet près.
 *
 * Ce module est pur (aucun accès disque) : `trainEntry` rejoue
 * l'entraînement exact du test, `renderPolicyFile` produit le texte du
 * fichier, au format historique des politiques committées.
 * ============================================================
 */

import { trainPolicy } from './train'
import { MAX_TICKS, TRAINING_PLAN } from './trainingPlan'
import type { TrainingEntry } from './trainingPlan'
import type { RLPolicy } from './types'

/** Rejoue l'entraînement d'une entrée du plan — le même que le test. */
export function trainEntry(entry: TrainingEntry): RLPolicy {
  return trainPolicy({
    bot: entry.bot,
    reward: entry.definition.reward,
    actions: entry.definition.actions,
    episodes: entry.episodes,
    maxTicks: MAX_TICKS,
    makeEpisode: entry.makeEpisode,
    opponents: entry.opponents,
    seed: entry.seed,
  }).policy
}

/** Chemin du fichier de politique d'une entrée, relatif à la racine du dépôt. */
export function policyFilePath(entry: TrainingEntry): string {
  return `src/bots/rl/policies/${entry.module}.ts`
}

/** Texte complet du fichier de politique d'une entrée. */
export function renderPolicyFile(entry: TrainingEntry, policy: RLPolicy): string {
  const states = Object.keys(policy.q).sort()
  const rows = states.map(
    (state) => `    ${JSON.stringify(state)}: [${policy.q[state].map(String).join(', ')}],`,
  )

  return [
    '/**',
    ' * ============================================================',
    ' * Politique figée — FICHIER GÉNÉRÉ, ne pas éditer à la main',
    ' * ------------------------------------------------------------',
    ` * Bot : ${policy.bot}`,
    ` * Clés d'état : ${states.length}  ·  graine : ${policy.seed}  ·  épisodes : ${policy.episodes}`,
    ' *',
    ' * Entraîné sur la vue du contrat partagé, avec :',
    ' *  - un adversaire scripté MOBILE, au temps de réaction imparfait ;',
    ' *  - de VRAIES cartes du jeu (`generateMap`, graine fixe) en plus des',
    ' *    cartes jouets, des couloirs et des culs-de-sac ;',
    ' *  - une exploration GUIDÉE : sous un souffle, l\'agent emprunte',
    ' *    l\'heuristique de fuite au lieu d\'un tourniquet aveugle.',
    ' *',
    ' * Le test de reproductibilité réentraîne et compare : il échoue si',
    ' * une récompense, la discrétisation, un scénario OU LES RÈGLES DU',
    ' * CORE changent — auquel cas il faut régénérer ce fichier.',
    ' * ============================================================',
    ' */',
    '',
    "import type { RLPolicy } from '../types'",
    '',
    `export const ${entry.constant}: RLPolicy = {`,
    `  bot: ${JSON.stringify(policy.bot)},`,
    `  seed: ${policy.seed},`,
    `  episodes: ${policy.episodes},`,
    `  actions: ${JSON.stringify(policy.actions)},`,
    '  q: {',
    ...rows,
    '  },',
    '}',
    '',
  ].join('\n')
}

/** Toutes les politiques du plan, prêtes à écrire : `[chemin, contenu]`. */
export function renderAllPolicyFiles(
  plan: readonly TrainingEntry[] = TRAINING_PLAN,
): [path: string, content: string][] {
  return plan.map((entry) => [policyFilePath(entry), renderPolicyFile(entry, trainEntry(entry))])
}

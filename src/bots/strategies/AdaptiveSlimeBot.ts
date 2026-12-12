/**
 * Adaptive AI — Slime Adaptatif
 * ------------------------------------------------------------
 * Le même ennemi que slimeBot.ts, en mode adaptatif : le slime ajuste
 * son comportement en fonction du joueur, de son environnement et de
 * l'évolution de la partie.
 *
 * Comportement de base (slimeBot.ts) :
 *   - errance aléatoire : garde sa direction jusqu'au mur, puis choisit
 *     une nouvelle direction aléatoire (changeDirection).
 *   - pas de bombe, pas d'intelligence : pure déambulation.
 *
 * Adaptations :
 *   A1 — Proximité du joueur : le slime ne réagit que si le joueur est
 *        à moins de AGGRO_RANGE (6 cases, distance de Manhattan).
 *        Au-delà, il déambule comme le slime de base.
 *   A2 — Comportement du joueur : si le joueur fuit en ligne droite
 *        (predictable), le slime vise sa position PRÉDITE — le lead
 *        est proportionnel à la vitesse mesurée (predictLead) : ça
 *        fonctionne que le joueur clique (1 case/tick) ou maintienne
 *        une touche (2-3 cases/tick). Sinon : position actuelle.
 *   A3 — Environnement : si aucune direction franchissable ne le
 *        rapproche du joueur (murs tout autour), le slime garde sa
 *        direction actuelle au lieu de buter contre le mur.
 *
 * Contrat (même règle que le slime de base) : le bot décide UNIQUEMENT
 * de la direction. L'avance, la validation (Deplacement_valide) et la
 * mort sont gérées par le contrôleur / le Core. La fonction
 * `changeDirection` de slimeBot.ts reste utilisable telle quelle
 * (AdaptiveSlimeState extends SlimeState).
 *
 * La mémoire d'observation vit dans le brain du slime (state.brain) :
 * elle meurt avec le slime, aucun état global. Le pilote crée le
 * brain dans l'OrchestratedStore (src/bots/deps.ts) au premier tick
 * — jamais dans le GameState. Les stats et la création de l'ennemi
 * relèvent de l'équipe Characters (src/characters/enemyConfig.ts) —
 * ce fichier n'en définit aucune.
 *
 * Aucune dépendance Phaser / Svelte.
 */

import type { SlimeAction, SlimeState } from './slimeBot'
import { manhattan } from '../shared'
import {
  createAdaptiveMemory,
  observePlayer,
  predictLead,
  predictPosition,
  type AdaptiveMemory,
} from './adaptive/observation'

/** Portée (cases, distance de Manhattan) dans laquelle le slime réagit au joueur. */
const AGGRO_RANGE = 6

/** Le joueur observé (du point de vue du slime). */
export interface AdaptiveSlimePlayer {
  x: number
  y: number
  alive: boolean
}

/** Les informations dont le slime a besoin pour décider. */
export interface AdaptiveSlimeWorld {
  /** Le joueur observé, ou null s'il n'y en a aucun. */
  player: AdaptiveSlimePlayer | null
  /**
   * Optionnel : la case est-elle franchissable (Deplacement_valide du
   * contrôleur). S'il est absent, le slime décide sans connaître les
   * murs — le contrôleur validera le déplacement (comme le slime de base).
   */
  isWalkable?: (pos: { x: number; y: number }) => boolean
}

/** Cerveau du slime adaptatif : mémoire d'observation. */
export interface AdaptiveSlimeBrain {
  player: AdaptiveMemory
}

/** Crée un brain de slime adaptatif (porté par l'entité du magasin orchestré). */
export function createAdaptiveSlimeBrain(): AdaptiveSlimeBrain {
  return { player: createAdaptiveMemory() }
}

/** Slime adaptatif : slime de base + brain. */
export interface AdaptiveSlimeState extends SlimeState {
  brain: AdaptiveSlimeBrain
  /** Marqueur de la version adaptative (#256), miroir de `BotEntity.variant`. */
  variant: 'adaptative'
}

const CANDIDATES: { dx: number; dy: number }[] = [
  { dx: 0, dy: -1 }, // haut
  { dx: 0, dy: 1 },  // bas
  { dx: -1, dy: 0 }, // gauche
  { dx: 1, dy: 0 },  // droite
]

/**
 * Décide la direction du slime adaptatif pour ce tick.
 *
 * - mort → reste immobile ;
 * - pas de joueur vivant, ou joueur à plus de AGGRO_RANGE → garde sa
 *   direction actuelle (comportement de base) ;
 * - sinon → prend la direction franchissable qui le rapproche le plus du
 *   joueur (prédictif si le joueur fuit en ligne droite) ;
 *   si aucune, garde sa direction (A3).
 */
export function decideAdaptiveSlimeAction(
  state: AdaptiveSlimeState,
  world: AdaptiveSlimeWorld,
): SlimeAction {
  if (state.is_dead) {
    return { type: 'idle' }
  }

  const player = world.player
  if (!player || !player.alive) {
    return { type: 'move', direction: state.direction ?? { dx: 0, dy: 0 } }
  }

  const dist = manhattan(state.position, player)
  if (dist > AGGRO_RANGE) {
    // A1 : joueur hors de portée → comportement de base (déambulation).
    return { type: 'move', direction: state.direction ?? { dx: 0, dy: 0 } }
  }

  const obs = observePlayer(state.brain.player, player, state.position)

  // A2 : viser la position prédite si le joueur fuit en ligne droite
  // (lead ∝ vitesse mesurée — touche cliquée ou maintenue).
  const target = predictPosition(
    player,
    obs.dominantDirection,
    predictLead(obs),
  )

  const dx = target.x - state.position.x
  const dy = target.y - state.position.y
  const dominantHorizontal = Math.abs(dx) >= Math.abs(dy)

  let best: { dx: number; dy: number } | null = null
  let bestDist = Infinity
  for (const c of CANDIDATES) {
    const next = { x: state.position.x + c.dx, y: state.position.y + c.dy }
    if (world.isWalkable && !world.isWalkable(next)) continue

    const d = manhattan(next, target)
    if (best === null) {
      best = c
      bestDist = d
      continue
    }
    if (d < bestDist) {
      best = c
      bestDist = d
      continue
    }
    // Égalité : on privilégie l'axe le plus écarté vers la cible
    // (pas glouton standard, déterministe).
    if (d === bestDist) {
      const cOnDominant = dominantHorizontal ? c.dx !== 0 : c.dy !== 0
      const bestOnDominant = dominantHorizontal ? best.dx !== 0 : best.dy !== 0
      if (cOnDominant && !bestOnDominant) best = c
    }
  }

  // A3 : si aucune direction ne rapproche du joueur (murs autour),
  // on garde la direction actuelle.
  if (best === null) {
    return { type: 'move', direction: state.direction ?? { dx: 0, dy: 0 } }
  }
  const next = { x: state.position.x + best.dx, y: state.position.y + best.dy }
  if (manhattan(next, player) >= dist) {
    return { type: 'move', direction: state.direction ?? { dx: 0, dy: 0 } }
  }

  state.direction = best
  return { type: 'move', direction: best }
}

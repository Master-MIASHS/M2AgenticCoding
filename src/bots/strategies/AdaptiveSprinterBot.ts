/**
 * Adaptive AI — Sprinter Adaptatif
 * ------------------------------------------------------------
 * Le même ennemi que sprinterBot.ts, en mode adaptatif : le fonceur
 * ajuste son comportement en fonction du joueur, de son environnement
 * et de l'évolution de la partie.
 *
 * Comportement de base (sprinterBot.ts) :
 *   - machine à états patrol / charging / stunned,
 *   - charge uniquement quand le joueur est ALIGNÉ (même ligne ou
 *     colonne) ET visible, direction verrouillée pendant la charge,
 *   - détruit les blocs destructibles sur sa route, reste sonné
 *     après un choc contre un obstacle infranchissable.
 *
 * Adaptations :
 *   P1 — Alignement actif : en patrouille, au lieu d'errer sans
 *        but, le Sprinter file sur la RANGÉE ou la COLONNE du joueur
 *        (l'axe le plus proche) — il prépare sa charge au lieu de
 *        l'attendre par hasard. Nécessite le nouveau dep
 *        `moveTowards` (voir AdaptiveSprinterDeps).
 *   P2 — Feinte : en début de partie (FEINT_MS), la
 *        charge n'est déclenchée que si l'alignement + ligne de vue
 *        est SOUTENU sur FEINT_ALIGNED_TICKS ticks consécutifs —
 *        un joueur qui traverse la rangée ne gaspille plus une
 *        charge. Pendant l'attente, le Sprinter patrouille
 *        normalement : rien ne le trahit. Après la phase, retour
 *        au déclenchement immédiat (comportement de base).
 *   P3 — Mur mémorisé : après un choc, la direction du mur est
 *        mémorisée ; le Sprinter ne recharge PAS dans cette
 *        direction tant que la case est encore bloquée (le bloc a
 *        pu être détruit par une autre source, auquel cas la
 *        re-charge est réautorisée au tick suivant).
 *
 * `moveTowards`, le nouveau dep d'AdaptiveSprinterDeps, est
 * implémenté dans src/bots/deps.ts (BFS partagé + déplacement Core,
 * même recette que `BomberDeps.moveTowards`) — la dépendance Core
 * #226 est couverte depuis le périmètre Bots, à valider par
 * Core/Rules. Les autres deps restent ceux de SprinterDeps, aucun
 * n'est redéfini ici.
 *
 * Contrat (même que sprinterBot.ts) : `updateAdaptiveSprinter` est
 * appelé à chaque tick du Game Core, mutue le Sprinter en place et
 * délègue le reste via les deps. Le brain est porté par l'entité
 * (`AdaptiveSprinter.brain`) : le pilote le crée dans
 * l'OrchestratedStore (src/bots/deps.ts) au premier tick — jamais
 * dans le GameState.
 *
 * Les stats et la création du monstre relèvent de l'équipe
 * Characters — ce fichier n'en définit aucune.
 *
 * Aucune dépendance Phaser / Svelte.
 */

import type { Sprinter, SprinterDeps } from './sprinterBot'
import type { BotGameState } from '../../../types/BotStrategy'
import type { Direction } from '../../../types/Direction'
import type { Position } from '../../../types/Position'
import {
  createAdaptiveMemory,
  observePlayer,
  type AdaptiveMemory,
} from './adaptive/observation'

// Mêmes types que sprinterBot.ts (qui ne les exporte pas) : la vue
// bots partagée de l'état du jeu (types/BotStrategy.ts).
type GameState = BotGameState

/* ============================================================
 * 1. CONSTANTES DE COMPORTEMENT
 * ============================================================ */

/** Durée (ms) de la phase de feinte (P2). */
const FEINT_MS = 10_000
/** Ticks consécutifs d'alignement + LOS requis pour charger pendant la feinte (P2). */
const FEINT_ALIGNED_TICKS = 3

/* ============================================================
 * 2. DEPS (SprinterDeps + moveTowards)
 * ============================================================ */

/**
 * Deps du Sprinter adaptatif : SprinterDeps inchangé + `moveTowards`.
 *
 * `moveTowards` (P1) : avance le Sprinter vers `target` en
 * contournant les obstacles (même rôle que
 * `BomberDeps.moveTowards`) — implémenté dans src/bots/deps.ts.
 */
export interface AdaptiveSprinterDeps extends SprinterDeps {
  /** Avance le Sprinter vers `target` en contournant les obstacles (P1). */
  moveTowards(
    sprinter: Sprinter,
    state: GameState,
    target: Position,
    dt: number,
  ): void
}

/* ============================================================
 * 3. BRAIN (mémoire portée par l'entité)
 * ============================================================ */

/** Cerveau du fonceur adaptatif. */
export interface AdaptiveSprinterBrain {
  /** Observation du joueur (fenêtre glissante). */
  player: AdaptiveMemory
  /** Temps de partie écoulé (ms) — pilote la phase de feinte (P2). */
  time: number
  /** Ticks consécutifs d'alignement + ligne de vue (P2). */
  alignedTicks: number
  /** Direction du dernier choc contre un obstacle (P3). */
  lastWallDir: Direction | null
}

/** Crée un brain de fonceur adaptatif (porté par l'entité du magasin orchestré). */
export function createAdaptiveSprinterBrain(): AdaptiveSprinterBrain {
  return {
    player: createAdaptiveMemory(),
    time: 0,
    alignedTicks: 0,
    lastWallDir: null,
  }
}

/** Fonceur adaptatif : sprinter de base + brain. */
export interface AdaptiveSprinter extends Sprinter {
  brain: AdaptiveSprinterBrain
  /** Marqueur de la version adaptative (#256), miroir de `BotEntity.variant`. */
  variant: 'adaptative'
}

/* ============================================================
 * 4. AIDES LOCALES
 * ============================================================ */

/**
 * P1 : position d'alignement — la case partageant la RANGÉE ou la
 * COLONNE du joueur, selon l'axe le plus proche (à égalité : la
 * rangée). C'est vers cette case que le Sprinter file en patrouille.
 */
function alignmentTarget(from: Position, player: Position): Position {
  const rowDist = Math.abs(player.y - from.y) // aller sur la même ligne
  const colDist = Math.abs(player.x - from.x) // aller sur la même colonne
  return rowDist <= colDist
    ? { x: from.x, y: player.y }
    : { x: player.x, y: from.y }
}

/**
 * Une étape de charge : direction verrouillée (comme la base), blocs
 * destructibles détruits sur la route — mais le choc contre un
 * obstacle infranchissable mémorise la direction du mur (P3).
 */
function chargeAdaptive(
  sprinter: AdaptiveSprinter,
  state: GameState,
  dt: number,
  deps: SprinterDeps,
): void {
  const next = deps.nextCell(sprinter.position, sprinter.direction)

  if (sprinter.canDestroyBlocks && deps.isDestructibleBlock(state, next)) {
    deps.destroyBlock(state, next)
  }

  if (deps.isBlocked(state, next)) {
    // P3 : mémoriser la direction du choc — pas de re-charge dans ce
    // sens tant que la case est bloquée (vérifiée au tick suivant).
    sprinter.brain.lastWallDir = sprinter.direction
    deps.stopOnWallCollision(sprinter)
    sprinter.mode = 'stunned'
    return
  }

  deps.chargeStraightLine(sprinter, state, dt)
}

/* ============================================================
 * 5. ALGORITHME
 * ============================================================ */

/**
 * Appelée à chaque tick du Game Core pour chaque Sprinter adaptatif.
 *
 * - stunned : récupération (comme la base), compteur de feinte remis
 *   à zéro à la reprise ;
 * - charging : charge verrouillée, le choc mémorise le mur (P3) ;
 * - patrol : file vers la rangée/colonne du joueur (P1), charge
 *   seulement après un alignement soutenu pendant la feinte (P2) et
 *   jamais vers un mur encore là (P3).
 */
export function updateAdaptiveSprinter(
  sprinter: AdaptiveSprinter,
  state: GameState,
  dt: number,
  deps: AdaptiveSprinterDeps,
): void {
  if (!sprinter.alive) return

  sprinter.brain.time += dt

  switch (sprinter.mode) {
    case 'stunned':
      if (deps.updateStun(sprinter, dt)) {
        sprinter.mode = 'patrol'
        sprinter.brain.alignedTicks = 0
      }
      return

    case 'charging':
      chargeAdaptive(sprinter, state, dt, deps)
      return

    case 'patrol': {
      const target = deps.findNearestPlayer(state, sprinter.position)

      // Pas de joueur vivant → patrouille de base.
      if (!target) {
        sprinter.brain.alignedTicks = 0
        deps.patrol(sprinter, state, dt)
        return
      }

      // L'observation alimente le brain (utile aux évolutions
      // ultérieures ; P1–P3 reposent sur l'alignement, pas la vitesse).
      observePlayer(sprinter.brain.player, target.position, sprinter.position)

      const aligned =
        deps.isAligned(sprinter.position, target.position) &&
        deps.hasLineOfSight(
          state,
          sprinter.position,
          target.position,
          sprinter.canDestroyBlocks,
        )

      // P1 : pas encore aligné → file sur la rangée/colonne du
      // joueur au lieu d'errer (l'alignement viendra).
      if (!aligned) {
        sprinter.brain.alignedTicks = 0
        deps.moveTowards(
          sprinter,
          state,
          alignmentTarget(sprinter.position, target.position),
          dt,
        )
        return
      }

      // P2 : en début de partie, l'alignement doit être SOUTENU
      // (feinte) ; pendant l'attente, le Sprinter patrouille
      // normalement — rien ne le trahit.
      sprinter.brain.alignedTicks++
      const requiredTicks =
        sprinter.brain.time < FEINT_MS ? FEINT_ALIGNED_TICKS : 1
      if (sprinter.brain.alignedTicks < requiredTicks) {
        deps.patrol(sprinter, state, dt)
        return
      }

      // P3 : pas de re-charge dans la direction d'un obstacle encore
      // là (le bloc a pu être détruit depuis → la case n'est plus
      // bloquée → la charge est réautorisée).
      const dir = deps.directionTowards(sprinter.position, target.position)
      if (
        sprinter.brain.lastWallDir === dir &&
        deps.isBlocked(state, deps.nextCell(sprinter.position, dir))
      ) {
        deps.moveTowards(
          sprinter,
          state,
          alignmentTarget(sprinter.position, target.position),
          dt,
        )
        return
      }

      // Charge (même déclenchement que la base une fois validée).
      sprinter.direction = dir
      sprinter.mode = 'charging'
      chargeAdaptive(sprinter, state, dt, deps)
      return
    }
  }
}

/**
 * Adaptive AI — Bomber Adaptatif
 * ------------------------------------------------------------
 * Le même ennemi que bomberBot.ts, en mode adaptatif : l'artificier
 * ajuste son comportement en fonction du joueur, de son environnement
 * et de l'évolution de la partie.
 *
 * Comportement de base (bomberBot.ts) :
 *   - machine à états hunting / retreating,
 *   - pose une bombe uniquement si le joueur serait touché
 *     (alignement + aucun mur entre les deux), puis s'écarte,
 *   - immunisé contre ses propres explosions
 *     (is_immune_to_own_explosion — isHurtByExplosion de bomberBot.ts
 *     reste utilisable telle quelle sur AdaptiveBomber).
 *
 * Adaptations :
 *   B1 — Bombe anticipée : si le joueur fuit en ligne droite
 *        (predictable, via l'observation partagée), le Bomber pose
 *        sa bombe quand la position PRÉDITE du joueur serait touchée
 *        — lead proportionnel à la vitesse mesurée, horizon 2 ticks
 *        (sa bombe a une mèche) — pas seulement sa position
 *        actuelle : il coupe la fuite au lieu de la subir.
 *   B2 — Joueur campé : un joueur immobile est une cible garantie,
 *        inutile de le harceler. Dès qu'il est à portée de bombe,
 *        le Bomber STOPPE son approche et laisse la bombe posée
 *        travailler, au lieu de boucler sans fin
 *        (approche → bombe → retrait → approche…).
 *   B3 — Rampe d'agression : la prudence diminue au fil du temps.
 *        Pendant RAMP_MS, le Bomber évite ses bombes comme la
 *        base ; ensuite, il est immunisé de toute façon, donc il ne
 *        perd plus de temps en retraite et reprend la chasse même
 *        à proximité de ses bombes.
 *
 * Contrat (même que bomberBot.ts) : `updateAdaptiveBomber` est
 * appelé à chaque tick du Game Core, mutue le Bomber en place et
 * délègue tout le reste via `BomberDeps` (implémentés dans
 * src/bots/deps.ts — aucun n'est redéfini ici). Le brain est porté
 * par l'entité (`AdaptiveBomber.brain`) : le pilote le crée dans
 * l'OrchestratedStore (src/bots/deps.ts) au premier tick — jamais
 * dans le GameState.
 *
 * Les stats et la création du monstre relèvent de l'équipe
 * Characters — ce fichier n'en définit aucune.
 *
 * Aucune dépendance Phaser / Svelte.
 */

import type { Bomber, BomberDeps } from './bomberBot'
import type { BotGameState } from '../../../types/BotStrategy'
import type { Position } from '../../../types/Position'
import {
  createAdaptiveMemory,
  observePlayer,
  predictLead,
  predictPosition,
  type AdaptiveMemory,
} from './adaptive/observation'

// Mêmes types que bomberBot.ts (qui ne les exporte pas) : la vue
// bots partagée de l'état du jeu (types/BotStrategy.ts).
type GameState = BotGameState

/* ============================================================
 * 1. CONSTANTES DE COMPORTEMENT
 * ============================================================ */

/** Temps de partie (ms) après lequel le Bomber n'évite plus ses bombes (B3). */
const RAMP_MS = 60_000

/* ============================================================
 * 2. BRAIN (mémoire portée par l'entité)
 * ============================================================ */

/** Cerveau de l'artificier adaptatif : observation du joueur + horloge. */
export interface AdaptiveBomberBrain {
  player: AdaptiveMemory
  /** Temps de partie écoulé (ms) — pilote la rampe d'agression (B3). */
  time: number
}

/** Crée un brain d'artificier adaptatif (porté par l'entité du magasin orchestré). */
export function createAdaptiveBomberBrain(): AdaptiveBomberBrain {
  return {
    player: createAdaptiveMemory(),
    time: 0,
  }
}

/** Artificier adaptatif : bomber de base + brain. */
export interface AdaptiveBomber extends Bomber {
  brain: AdaptiveBomberBrain
  /** Marqueur de la version adaptative (#256), miroir de `BotEntity.variant`. */
  variant: 'adaptative'
}

/* ============================================================
 * 3. ALGORITHME
 * ============================================================ */

/**
 * Appelée à chaque tick du Game Core pour chaque Bomber adaptatif.
 *
 * - hunting : vise le joueur le plus proche, pose une bombe si le
 *   joueur (prédictif, B1) serait touché, s'approche sinon — mais
 *   s'arrête à portée face à un joueur campé (B2) ;
 * - retreating : s'écarte de ses bombes… tant que la rampe
 *   d'agression (B3) ne l'a pas rendu assez sûr de lui.
 */
export function updateAdaptiveBomber(
  bomber: AdaptiveBomber,
  state: GameState,
  dt: number,
  deps: BomberDeps,
): void {
  if (!bomber.alive) return

  // B3 : l'horloge de la rampe d'agression tourne avec la partie.
  bomber.brain.time += dt

  switch (bomber.mode) {
    case 'retreating': {
      // B3 : après RAMP_MS, le Bomber est immunisé de toute
      // façon — il ne perd plus de temps en retraite.
      if (
        deps.isNearOwnBombs(state, bomber) &&
        bomber.brain.time < RAMP_MS
      ) {
        deps.avoidOwnBombs(bomber, state, dt)
      } else {
        bomber.mode = 'hunting'
      }
      return
    }

    case 'hunting': {
      const target = deps.findNearestPlayer(state, bomber.position)
      if (!target) {
        deps.patrol(bomber, state, dt)
        return
      }

      const obs = observePlayer(
        bomber.brain.player,
        target.position,
        bomber.position,
      )

      // B1 : viser la position prédite pour la bombe (le joueur
      // prévisible fuit en ligne droite : on coupe sa trajectoire ;
      // lead ∝ vitesse mesurée, horizon 2 ticks : mèche de la bombe).
      const bombTarget = predictPosition(
        target.position,
        obs.dominantDirection,
        predictLead(obs, 2),
      )

      if (tryPlaceAdaptiveBomb(bomber, state, bombTarget, deps)) {
        bomber.mode = 'retreating'
        deps.avoidOwnBombs(bomber, state, dt)
        return
      }

      // B2 : joueur campé déjà à portée → on stoppe l'approche et on
      // laisse la bombe posée travailler (pas de harcèlement en boucle).
      if (
        obs.camping &&
        deps.isInBlastRange(state, bomber.position, bombTarget, bomber.range)
      ) {
        return
      }

      deps.moveTowards(bomber, state, target.position, dt)
      return
    }
  }
}

/**
 * Le Bomber adaptatif pose une bombe seulement si le joueur serait
 * touché à sa position de VISEE (réelle, ou prédite en B1).
 */
function tryPlaceAdaptiveBomb(
  bomber: AdaptiveBomber,
  state: GameState,
  bombTarget: Position,
  deps: BomberDeps,
): boolean {
  if (!bomber.canPlaceBomb) return false
  if (!deps.isInBlastRange(state, bomber.position, bombTarget, bomber.range)) {
    return false
  }
  if (!deps.canPlaceBombNow(state, bomber)) return false

  deps.placeBomb(state, bomber.id, bomber.position, bomber.range)
  return true
}

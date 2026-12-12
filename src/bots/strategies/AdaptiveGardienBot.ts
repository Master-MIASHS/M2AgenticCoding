/**
 * Adaptive AI — Gardien Adaptatif
 * ------------------------------------------------------------
 * Le même ennemi que gardienBot.ts, en mode adaptatif : le gardien
 * ajuste son comportement en fonction du joueur, de son environnement
 * et de l'évolution de la partie.
 *
 * Comportement de base (gardienBot.ts) :
 *   - tank : avance vers le joueur en gardant le bouclier face à lui
 *     (pivot d'abord, puis déplacement),
 *   - bouclier de 2 PV (fiche Characters), encaisse les coups
 *     frontaux, se régénère après un cooldown.
 *
 * Adaptations :
 *   S1 — Discipline selon l'état du bouclier :
 *        - bouclier PLEIN → avance vers le joueur (comportement de
 *          base, le tank fait pression) ;
 *        - bouclier ENDOMMAGÉ (0 < pv < max) → TIENS POSITION
 *          (idle, bouclier toujours face au joueur) au lieu de
 *          continuer à avancer endommagé ;
 *        - bouclier CASSÉ (0) → recule (voir S3).
 *   S2 — Joueur fonceur : si le joueur s'approche VITE
 *        (obs.closing && speed ≥ FAST_PLAYER_SPEED, via
 *        l'observation partagée), le gardien recule PLUS TÔT : dès
 *        que le bouclier est endommagé (plutôt qu'attendre la casse)
 *        — il ne se fait pas briser le bouclier de près.
 *   S3 — Recul opposé : le recul s'effectue dans la direction
 *        OPPOSÉE au joueur (le bouclier reste face à lui grâce au
 *        pivot prioritaire). Le contrôleur valide le déplacement
 *        (Deplacement_valide) ; s'il est impossible, il appelle
 *        changeDirection comme pour le gardien de base.
 *
 * Contrat (même que gardienBot.ts) : `decideAdaptiveGuardianAction`
 * ne retourne que l'action (move / rotate / idle) — l'avance, la
 * validation et les dégâts sont gérés par le contrôleur / le Core.
 * Le brain est porté par l'entité (`AdaptiveGuardianState.brain`) :
 * le pilote le crée dans l'OrchestratedStore (src/bots/deps.ts) au
 * premier tick — jamais dans le GameState.
 * Toutes les fonctions de gestion du bouclier de gardienBot.ts
 * (takeShieldHit, manageShield, tickShieldCooldown, isExplosionBlocked)
 * restent utilisables telles quelles (AdaptiveGuardianState extends).
 *
 * Les stats et la création du monstre relèvent de l'équipe
 * Characters — ce fichier n'en définit aucune.
 *
 * Aucune dépendance Phaser / Svelte.
 */

import type { GuardianAction, GuardianState } from './gardienBot'
import {
  createAdaptiveMemory,
  observePlayer,
  FAST_PLAYER_SPEED,
  type AdaptiveMemory,
} from './adaptive/observation'

/* ============================================================
 * 1. BRAIN (mémoire portée par l'entité)
 * ============================================================ */

/** Cerveau du gardien adaptatif : mémoire d'observation du joueur. */
export interface AdaptiveGuardianBrain {
  player: AdaptiveMemory
}

/** Crée un brain de gardien adaptatif (porté par l'entité du magasin orchestré). */
export function createAdaptiveGuardianBrain(): AdaptiveGuardianBrain {
  return { player: createAdaptiveMemory() }
}

/** Gardien adaptatif : gardien de base + brain. */
export interface AdaptiveGuardianState extends GuardianState {
  brain: AdaptiveGuardianBrain
  /** Marqueur de la version adaptative (#256), miroir de `BotEntity.variant`. */
  variant: 'adaptative'
}

/* ============================================================
 * 2. AIDES LOCALES
 * ------------------------------------------------------------
 * gardienBot.ts n'exporte pas ses helpers vectoriels : on les
 * redéfinit ici à l'identique (mêmes valeurs, mêmes règles).
 * ============================================================ */

/** Produit scalaire entre deux vecteurs {x,y} ou {dx,dy} (comme la base). */
function vectorDot(
  a: { x?: number; y?: number; dx?: number; dy?: number },
  b: { x?: number; y?: number; dx?: number; dy?: number },
): number {
  return (a.x ?? a.dx ?? 0) * (b.x ?? b.dx ?? 0) + (a.y ?? a.dy ?? 0) * (b.y ?? b.dy ?? 0)
}

/** Direction cardinale la plus proche du segment `from` → `to`. */
function dirToward(
  from: { x: number; y: number },
  to: { x: number; y: number },
): { dx: number; dy: number } {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { dx: Math.sign(dx), dy: 0 }
  }
  return { dx: 0, dy: Math.sign(dy) }
}

/** S3 : direction du recul — l'opposée de celle qui mène au joueur. */
function awayFromPlayer(
  from: { x: number; y: number },
  player: { x: number; y: number },
): { dx: number; dy: number } {
  const toward = dirToward(from, player)
  // Le négatif d'un composant nul est -0 : `+ 0` le ramène à 0, un
  // vecteur de direction ne doit pas exposer de composant « -0 ».
  return { dx: -toward.dx + 0, dy: -toward.dy + 0 }
}

/* ============================================================
 * 3. DÉCISION
 * ============================================================ */

/**
 * Décide l'action du gardien adaptatif pour ce tick.
 *
 * - mort → idle ;
 * - bouclier pas face au joueur → pivot (priorité absolue, comme la
 *   base — le bouclier doit couvrir même pendant un recul) ;
 * - S3 : bouclier cassé → recul en direction opposée au joueur ;
 * - S1 : bouclier plein → avance vers le joueur ;
 * - S2 + S1 : bouclier endommagé → tient position, SAUUF joueur
 *   fonceur → recul anticipé.
 */
export function decideAdaptiveGuardianAction(
  state: AdaptiveGuardianState,
  player: { x: number; y: number },
): GuardianAction {
  if (state.isDead) {
    return { type: 'idle' }
  }

  // S2 : observe le joueur — fonce-t-il vite sur le gardien ?
  const obs = observePlayer(state.brain.player, player, state.position)
  const playerChargingFast =
    obs.closing && obs.speed >= FAST_PLAYER_SPEED

  // Face au joueur ? Sinon, pivoter (le bouclier suit) — comme la base.
  const toPlayer = {
    x: player.x - state.position.x,
    y: player.y - state.position.y,
  }
  if (vectorDot(state.direction, toPlayer) <= 0) {
    return { type: 'rotate', direction: dirToward(state.position, player) }
  }

  // S3 : bouclier cassé → recule en direction opposée au joueur.
  if (state.shieldHealth <= 0) {
    return { type: 'move', direction: awayFromPlayer(state.position, player) }
  }

  // S1 : bouclier plein → avance vers le joueur (pression du tank).
  if (state.shieldHealth >= state.maxShieldHealth) {
    return { type: 'move', direction: state.direction }
  }

  // Bouclier endommagé (0 < pv < max) :
  if (playerChargingFast) {
    // S2 : joueur fonceur → on recule PLUS TÔT, avant la casse.
    return { type: 'move', direction: awayFromPlayer(state.position, player) }
  }

  // S1 : sinon → tient position (bouclier face au joueur, on attend
  // la régénération du bouclier gérée par manageShield).
  return { type: 'idle' }
}

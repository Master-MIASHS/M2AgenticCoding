/**
 * Adaptive AI — observation du joueur (module partagé)
 * ------------------------------------------------------------
 * Utilisé par tous les ennemis « Adaptatif » de src/bots/strategies/.
 * TypeScript pur — aucune dépendance Phaser / Svelte.
 *
 * Un ennemi adaptatif ne réagit pas seulement à l'endroit où est le
 * joueur : il l'observe sur plusieurs ticks (historique de positions)
 * et estime son comportement :
 *
 *   - speed             : vitesse estimée (cases/tick, fenêtre glissante)
 *   - fleeing / closing : s'éloigne de / s'approche de l'ennemi
 *   - camping           : ne bouge presque plus (il campe)
 *   - predictable       : fuit en ligne droite (direction constante)
 *
 * Chaque ennemi utilise cette observation pour ajuster sa stratégie de
 * base (interception, kiting, charge, etc.) — les règles d'adaptation
 * sont documentées dans chaque fichier Adaptatif*.
 *
 * Chaque ennemi garde sa propre mémoire (`AdaptiveMemory`) dans son
 * « brain » (voir chaque fichier) : il n'y a AUCUN état global ici.
 */

import type { Position } from '../../../../types/Position'

/** Directions cardinales (mêmes valeurs que les autres bots). */
export type CardinalDirection = 'up' | 'down' | 'left' | 'right'

/** Nombre de positions du joueur conservées dans la fenêtre d'observation. */
export const HISTORY_WINDOW = 12

/**
 * Vitesse (cases/tick) au-delà de laquelle le joueur est considéré
 * comme « rapide » (fuyard). Seuil partagé des ennemis adaptatifs.
 */
export const FAST_PLAYER_SPEED = 0.75

/**
 * Déplacement maximal (en cases) qu'un joueur peut légitimement
 * effectuer entre deux ticks. Un saut au-delà est une «
 * téléportation » (respawn, changement de joueur observé) : la
 * fenêtre est vidée pour que le saut ne pollue pas la vitesse.
 *
 * ⚠️ Hypothèse : le joueur ne se déplace pas de plus de ~7 cases par
 * tick, même en maintenant une touche enfoncée (déplacement de
 * plusieurs cases/tick). À valider / ajuster avec la vitesse réelle
 * du joueur (Characters).
 */
const MAX_JUMP = 8

/** Snapshot du comportement estimé du joueur observé. */
export interface PlayerObservation {
  /** Vitesse estimée, en cases/tick (moyenne sur la fenêtre). */
  speed: number
  /** Le joueur s'éloigne de l'ennemi. */
  fleeing: boolean
  /** Le joueur s'approche de l'ennemi. */
  closing: boolean
  /** Le joueur a à peine bougé sur la fenêtre (camp). */
  camping: boolean
  /**
   * Le joueur bouge, a fait au moins 2 pas dans la fenêtre, n'a jamais
   * changé de direction et est assez rapide : sa trajectoire est
   * prévisible (fuite en ligne droite).
   */
  predictable: boolean
  /** Dernière direction de déplacement (null s'il n'a pas bougé au dernier pas). */
  dominantDirection: CardinalDirection | null
  /** Nombre de changements de direction dans la fenêtre (0 = parfaitement droit). */
  directionChanges: number
  /** Nombre de pas où le joueur a bougé (dans la fenêtre). */
  movedInWindow: number
}

/**
 * Mémoire d'observation : les dernières positions du joueur (ancien → récent).
 * Elle vit dans le brain de chaque ennemi adaptatif — elle meurt avec
 * l'ennemi, aucun état partagé entre ennemis ni entre parties.
 */
export interface AdaptiveMemory {
  samples: Position[]
}

/** Crée une mémoire d'observation vide. */
export function createAdaptiveMemory(): AdaptiveMemory {
  return { samples: [] }
}

/** Distance de Manhattan entre deux positions. */
export function manhattan(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

const DIR_VECTORS: Record<CardinalDirection, Position> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}

/**
 * Ajoute la position actuelle du joueur à la mémoire et calcule l'observation.
 *
 * @param memory    Mémoire d'observation de l'ennemi (modifiée en place).
 * @param playerPos Position du joueur observé, ou null si aucun joueur vivant.
 * @param selfPos   Position de l'ennemi (pour fleeing / closing).
 *
 * Déterministe : même historique → même observation.
 */
export function observePlayer(
  memory: AdaptiveMemory,
  playerPos: Position | null,
  selfPos: Position,
): PlayerObservation {
  const empty: PlayerObservation = {
    speed: 0,
    fleeing: false,
    closing: false,
    camping: false,
    predictable: false,
    dominantDirection: null,
    directionChanges: 0,
    movedInWindow: 0,
  }

  if (playerPos === null) return empty

  // « Téléportation » (changement de joueur observé, reset de position) :
  // on repart d'une fenêtre vide, sinon le saut polluerait la vitesse.
  const lastSample = memory.samples[memory.samples.length - 1]
  if (lastSample && manhattan(lastSample, playerPos) > MAX_JUMP) {
    memory.samples = []
  }

  memory.samples.push({ ...playerPos })
  if (memory.samples.length > HISTORY_WINDOW) memory.samples.shift()

  const s = memory.samples
  if (s.length < 2) return { ...empty }

  let totalMove = 0
  let movedInWindow = 0
  let directionChanges = 0
  let lastDir: CardinalDirection | null = null
  let lastMoved = false

  for (let i = 1; i < s.length; i++) {
    totalMove += manhattan(s[i - 1], s[i])
    const dx = s[i].x - s[i - 1].x
    const dy = s[i].y - s[i - 1].y
    if (dx === 0 && dy === 0) {
      lastMoved = false
      continue
    }
    movedInWindow++
    const step: CardinalDirection =
      Math.abs(dx) >= Math.abs(dy)
        ? dx > 0
          ? 'right'
          : 'left'
        : dy > 0
          ? 'down'
          : 'up'
    if (lastDir !== null && lastDir !== step) directionChanges++
    lastDir = step
    lastMoved = true
  }

  const speed = totalMove / (s.length - 1)

  // fleeing / closing : signe du produit scalaire entre le déplacement du
  // joueur sur la fenêtre et le vecteur ennemi → joueur.
  const first = s[0]
  const last = s[s.length - 1]
  const dot =
    (last.x - first.x) * (last.x - selfPos.x) +
    (last.y - first.y) * (last.y - selfPos.y)

  return {
    speed,
    fleeing: dot > 0,
    closing: dot < 0,
    camping: s.length >= 4 && totalMove <= 1,
    predictable:
      lastMoved &&
      movedInWindow >= 2 &&
      directionChanges === 0 &&
      speed >= FAST_PLAYER_SPEED,
    dominantDirection: lastDir,
    directionChanges,
    movedInWindow,
  }
}

/**
 * Position prédite du joueur : `lead` cases devant le long de `dir`.
 * Renvoie la position inchangée s'il n'y a pas de direction ni de lead.
 */
export function predictPosition(
  pos: Position,
  dir: CardinalDirection | null,
  lead: number,
): Position {
  if (dir === null || lead <= 0) return { ...pos }
  const v = DIR_VECTORS[dir]
  return { x: pos.x + v.x * lead, y: pos.y + v.y * lead }
}

/**
 * Lead de prédiction (en cases) recommandé à partir de l'observation.
 *
 * Le lead est proportionnel à la VITESSE MESURÉE du joueur : un
 * joueur qui maintient une touche enfoncée parcourt 2-3 cases/tick,
 * un joueur qui clique parcourt ~1 — un lead fixe (1-2 cases)
 * sous-visait systématiquement le joueur rapide et l'interception
 * touchait la trajectoire déjà quittée.
 *
 * @param obs           Observation (lead 0 si le joueur n'est pas prévisible).
 * @param reactionTicks Horizon d'anticipation en ticks : 1 pour un
 *                      ennemi rapide, 2 pour un ennemi lent ou une
 *                      action différée (ex. Bomber : sa bombe a une mèche).
 * @param maxLead       Plafond pour garder la visée près du joueur (et sur la carte).
 */
export function predictLead(
  obs: PlayerObservation,
  reactionTicks = 1,
  maxLead = 6,
): number {
  if (!obs.predictable) return 0
  const lead = Math.round(obs.speed * reactionTicks)
  return Math.min(maxLead, Math.max(1, lead))
}

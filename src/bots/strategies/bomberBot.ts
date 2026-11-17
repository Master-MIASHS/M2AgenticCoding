// Bots — Ennemi "Bomber / Artificier" (difficulté : Moyen)
//
// Ce fichier contient UNIQUEMENT l'algorithme (l'orchestration) du Bomber.
// Toutes les fonctions appelées sont déclarées dans `BomberDeps` et restent
// à implémenter (par Bots, Characters, Core ou Bombs/Objects selon le périmètre).
// Aucune dépendance Phaser / Svelte.

// Types issus du contrat partagé : plus rien n'est redéfini ici.
// `GameState` était `unknown`, ce qui privait les dépendances ci-dessous
// de tout typage ; c'est désormais la vue bots de l'état du jeu.
import type { BotGameState, BotPlayerRef } from '../../../types/BotStrategy'
import type { Direction } from '../../../types/Direction'
import type { Position } from '../../../types/Position'

type GameState = BotGameState
type PlayerRef = BotPlayerRef

// ─── Fiche de l'ennemi (tableau "Les 6 ennemis sélectionnés") ────────────────

export const BOMBER_STATS = {
  speed: 1.0,
  hp: 1,
  damage: 1,
  range: 2, // portée de ses bombes
  canPlaceBomb: true, // capacité (attribut) : can_place_bomb
  isImmuneToOwnExplosion: true, // capacité (attribut) : is_immune_to_own_explosion
} as const

/** Machine à états du Bomber : il traque un joueur, pose une bombe, puis s'écarte de ses bombes. */
export type BomberMode = 'hunting' | 'retreating'

export interface Bomber {
  id: string
  position: Position
  direction: Direction
  speed: number
  hp: number
  alive: boolean
  range: number
  canPlaceBomb: boolean
  isImmuneToOwnExplosion: boolean
  mode: BomberMode
}

// ─── Fonctions appelées par l'algorithme (déclarées, NON implémentées) ───────

export interface BomberDeps {
  /** Renvoie le joueur vivant le plus proche, ou null s'il n'en reste aucun. */
  findNearestPlayer(state: GameState, from: Position): PlayerRef | null
  /** Vrai si `target` serait touché par une bombe posée en `from` avec cette portée (alignement + aucun mur entre les deux). */
  isInBlastRange(state: GameState, from: Position, target: Position, range: number): boolean
  /** Vrai si le Bomber peut poser maintenant : pas déjà de bombe sur la case, limite de bombes actives non atteinte. */
  canPlaceBombNow(state: GameState, bomber: Bomber): boolean
  /** Action Core : pose une bombe appartenant au Bomber (ownerId = bomber.id). */
  placeBomb(state: GameState, ownerId: string, position: Position, range: number): void

  /** Vrai si le Bomber est encore à portée d'une de ses propres bombes actives. */
  isNearOwnBombs(state: GameState, bomber: Bomber): boolean
  /** Comportement propre : s'éloigne de ses bombes sans se laisser enfermer par elles. */
  avoidOwnBombs(bomber: Bomber, state: GameState, dt: number): void

  /** Avance vers la cible en contournant les obstacles (ses propres bombes comprises). */
  moveTowards(bomber: Bomber, state: GameState, target: Position, dt: number): void
  /** Déplacement de patrouille quand aucun joueur n'est vivant / atteignable. */
  patrol(bomber: Bomber, state: GameState, dt: number): void
}

// ─── Algorithme ─────────────────────────────────────────────────────────────

/** Appelée à chaque tick du Game Core pour chaque Bomber. */
export function updateBomber(bomber: Bomber, state: GameState, dt: number, deps: BomberDeps): void {
  if (!bomber.alive) return

  switch (bomber.mode) {
    case 'retreating':
      if (deps.isNearOwnBombs(state, bomber)) {
        deps.avoidOwnBombs(bomber, state, dt)
      } else {
        bomber.mode = 'hunting'
      }
      return

    case 'hunting': {
      const target = deps.findNearestPlayer(state, bomber.position)
      if (!target) {
        deps.patrol(bomber, state, dt)
        return
      }

      if (tryPlaceBomb(bomber, state, target, deps)) {
        bomber.mode = 'retreating'
        deps.avoidOwnBombs(bomber, state, dt)
        return
      }

      deps.moveTowards(bomber, state, target.position, dt)
      return
    }
  }
}

/** Le Bomber pose une bombe seulement si le joueur serait dans l'explosion. */
function tryPlaceBomb(bomber: Bomber, state: GameState, target: PlayerRef, deps: BomberDeps): boolean {
  if (!bomber.canPlaceBomb) return false
  if (!deps.isInBlastRange(state, bomber.position, target.position, bomber.range)) return false
  if (!deps.canPlaceBombNow(state, bomber)) return false

  deps.placeBomb(state, bomber.id, bomber.position, bomber.range)
  return true
}

/**
 * Capacité is_immune_to_own_explosion : à appeler par Core (resolveExplosion)
 * pour savoir si une explosion blesse ce Bomber.
 */
export function isHurtByExplosion(bomber: Bomber, explosionOwnerId: string): boolean {
  return !(bomber.isImmuneToOwnExplosion && explosionOwnerId === bomber.id)
}

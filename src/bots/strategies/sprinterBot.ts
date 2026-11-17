// Bots — Ennemi "Sprinter / Fonceur" (difficulté : Difficile)
//
// Ce fichier contient UNIQUEMENT l'algorithme (l'orchestration) du Sprinter.
// Toutes les fonctions appelées sont déclarées dans `SprinterDeps` et restent
// à implémenter (par Bots, Characters ou Core selon le périmètre de chacune).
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

export const SPRINTER_STATS = {
  speed: 2.0,
  hp: 1,
  damage: 1,
  range: 0,
  canDestroyBlocks: true, // capacité (attribut) : can_destroy_blocks
} as const

/** Machine à états du Sprinter : il patrouille, fonce, puis reste sonné après un choc. */
export type SprinterMode = 'patrol' | 'charging' | 'stunned'

export interface Sprinter {
  id: string
  position: Position
  direction: Direction
  speed: number
  hp: number
  alive: boolean
  canDestroyBlocks: boolean
  mode: SprinterMode
}

// ─── Fonctions appelées par l'algorithme (déclarées, NON implémentées) ───────

export interface SprinterDeps {
  /** Renvoie le joueur vivant le plus proche, ou null s'il n'en reste aucun. */
  findNearestPlayer(state: GameState, from: Position): PlayerRef | null
  /** Vrai si les deux positions sont sur la même ligne ou la même colonne. */
  isAligned(a: Position, b: Position): boolean
  /** Vrai si aucun obstacle ne sépare a et b (les blocs destructibles sont ignorés si ignoreDestructible). */
  hasLineOfSight(state: GameState, a: Position, b: Position, ignoreDestructible: boolean): boolean
  /** Direction cardinale qui va de `from` vers `to` (positions alignées). */
  directionTowards(from: Position, to: Position): Direction
  /** Case adjacente dans la direction donnée. */
  nextCell(from: Position, direction: Direction): Position

  /** Vrai si la case contient un bloc destructible. */
  isDestructibleBlock(state: GameState, cell: Position): boolean
  /** Détruit le bloc destructible de la case (Bombs/Objects : peut faire apparaître un bonus). */
  destroyBlock(state: GameState, cell: Position): void
  /** Vrai si la case est infranchissable : mur, bloc encore présent, bord de carte ou bombe. */
  isBlocked(state: GameState, cell: Position): boolean

  /** Comportement propre : avance en ligne droite dans `sprinter.direction` à `sprinter.speed`. */
  chargeStraightLine(sprinter: Sprinter, state: GameState, dt: number): void
  /** Comportement propre : arrête la charge au contact d'un mur et lance le temps de récupération. */
  stopOnWallCollision(sprinter: Sprinter): void
  /** Fait avancer le temps de récupération ; renvoie true quand le Sprinter peut repartir. */
  updateStun(sprinter: Sprinter, dt: number): boolean
  /** Déplacement de patrouille quand aucun joueur n'est en vue (aléatoire ou le long des couloirs). */
  patrol(sprinter: Sprinter, state: GameState, dt: number): void
}

// ─── Algorithme ─────────────────────────────────────────────────────────────

/** Appelée à chaque tick du Game Core pour chaque Sprinter. */
export function updateSprinter(sprinter: Sprinter, state: GameState, dt: number, deps: SprinterDeps): void {
  if (!sprinter.alive) return

  switch (sprinter.mode) {
    case 'stunned':
      if (deps.updateStun(sprinter, dt)) sprinter.mode = 'patrol'
      return

    case 'charging':
      charge(sprinter, state, dt, deps)
      return

    case 'patrol':
      if (tryStartCharge(sprinter, state, deps)) {
        charge(sprinter, state, dt, deps)
      } else {
        deps.patrol(sprinter, state, dt)
      }
      return
  }
}

/** Le Sprinter repère un joueur aligné et visible : il verrouille la direction et passe en charge. */
function tryStartCharge(sprinter: Sprinter, state: GameState, deps: SprinterDeps): boolean {
  const target = deps.findNearestPlayer(state, sprinter.position)
  if (!target) return false
  if (!deps.isAligned(sprinter.position, target.position)) return false
  if (!deps.hasLineOfSight(state, sprinter.position, target.position, sprinter.canDestroyBlocks)) return false

  sprinter.direction = deps.directionTowards(sprinter.position, target.position)
  sprinter.mode = 'charging'
  return true
}

/**
 * Une étape de charge : la direction est verrouillée, le Sprinter ne suit plus le joueur.
 * Il détruit les blocs destructibles sur sa route et s'arrête contre un obstacle infranchissable.
 */
function charge(sprinter: Sprinter, state: GameState, dt: number, deps: SprinterDeps): void {
  const next = deps.nextCell(sprinter.position, sprinter.direction)

  if (sprinter.canDestroyBlocks && deps.isDestructibleBlock(state, next)) {
    deps.destroyBlock(state, next)
  }

  if (deps.isBlocked(state, next)) {
    deps.stopOnWallCollision(sprinter)
    sprinter.mode = 'stunned'
    return
  }

  deps.chargeStraightLine(sprinter, state, dt)
}

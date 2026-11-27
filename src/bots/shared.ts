/**
 * ============================================================
 * Utilitaires partagés des stratégies de bots
 * ------------------------------------------------------------
 * Avant ce fichier, `manhattan` et `isInsideMap` existaient en
 * double (GhostBot et trackerBot), et `randomDir` en double aussi
 * (gardienBot et slimeBot) — avec le risque que deux copies
 * divergent sans que rien ne le signale.
 *
 * Les règles de JEU ne sont volontairement PAS réimplémentées ici :
 * la collision et le souffle appartiennent à `src/core/rules.ts`
 * (`canMoveTo`, `isHitByExplosion`). Ce fichier ne contient que de
 * la géométrie de grille et la lecture de l'état.
 *
 * Note : `src/core/rules.ts` possède un `isInBounds` équivalent,
 * mais il n'est pas exporté. D'où `isInsideMap` ici — à remplacer
 * par l'import du Core le jour où celui-ci l'exposera.
 * ============================================================
 */

import type {
  BotDirection,
  BotEntity,
  BotGameState,
  BotPlayerRef,
  BotRandom,
} from '../../types/BotStrategy'
import type { Direction } from '../../types/Direction'
import type { GameMap } from '../../types/Map'
import { TileType } from '../../types/Map'
import type { Position } from '../../types/Position'

/** Les 4 directions dans un ordre canonique, et leur décalage de case. */
export const DIRECTION_OFFSETS: readonly { dir: Direction; dx: number; dy: number }[] = [
  { dir: 'up', dx: 0, dy: -1 },
  { dir: 'right', dx: 1, dy: 0 },
  { dir: 'down', dx: 0, dy: 1 },
  { dir: 'left', dx: -1, dy: 0 },
]

/** Distance de Manhattan entre deux cases. */
export function manhattan(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

/** La case est-elle dans les limites de la carte ? */
export function isInsideMap(map: GameMap, position: Position): boolean {
  return (
    position.x >= 0 && position.x < map.width && position.y >= 0 && position.y < map.height
  )
}

/** Case voisine dans une direction donnée. */
export function neighbour(from: Position, direction: Direction): Position {
  const offset = DIRECTION_OFFSETS.find((candidate) => candidate.dir === direction)
  if (!offset) return { ...from }
  return { x: from.x + offset.dx, y: from.y + offset.dy }
}

/**
 * Tuile d'une case, ou `undefined` hors carte. Le contrat de
 * `GameMap` autorise une grille partielle, d'où l'accès prudent.
 */
export function tileAt(map: GameMap, position: Position): TileType | undefined {
  return map.tiles[position.y]?.[position.x]
}

/**
 * La case est-elle franchissable pour cet ennemi ?
 *
 * `passThroughDestructible` rend la capacité
 * `can_pass_through_destructible_wall` explicite à l'appel, puisque
 * le Core ne la connaît pas (voir `BotAbility`).
 */
export function canEnterTile(
  map: GameMap,
  position: Position,
  options: { passThroughDestructible?: boolean } = {},
): boolean {
  if (!isInsideMap(map, position)) return false

  const tile = tileAt(map, position)
  if (tile === TileType.WALL) return false
  if (tile === TileType.WALL_DESTRUCTIBLE) return options.passThroughDestructible === true

  return true
}

/**
 * Joueur vivant le plus proche, ou `null` s'il n'en reste aucun.
 * En cas d'égalité, le premier dans l'ordre de `state.players` :
 * déterministe, donc reproductible en test.
 */
export function findNearestPlayer(state: BotGameState, from: Position): BotPlayerRef | null {
  let best: BotPlayerRef | null = null
  let bestDistance = Number.POSITIVE_INFINITY

  for (const player of state.players) {
    if (!player.alive) continue
    const distance = manhattan(from, player.position)
    if (distance < bestDistance) {
      best = player
      bestDistance = distance
    }
  }

  return best
}

/** Ennemi de l'état par son identifiant. */
export function monsterById(state: BotGameState, monsterId: string): BotEntity | undefined {
  return state.monsters.find((monster) => monster.id === monsterId)
}

/** L'ennemi possède-t-il cette capacité ? */
export function hasAbility(monster: BotEntity, ability: string): boolean {
  return monster.abilities.some((candidate) => candidate === ability)
}

/**
 * Directions franchissables depuis une case, dans l'ordre canonique.
 */
export function walkableDirections(
  state: BotGameState,
  from: Position,
  options: { passThroughDestructible?: boolean } = {},
): Direction[] {
  return DIRECTION_OFFSETS.filter((offset) =>
    canEnterTile(state.map, { x: from.x + offset.dx, y: from.y + offset.dy }, options),
  ).map((offset) => offset.dir)
}

/**
 * Choisit une direction au hasard parmi celles proposées.
 *
 * L'aléa est INJECTÉ (`random`), jamais `Math.random()` appelé en
 * dur : voir `BotRandom`. Par défaut on retombe sur `Math.random`
 * pour ne rien casser en jeu, mais les tests passent leur propre
 * source et obtiennent un comportement déterministe.
 */
export function pickDirection(
  directions: readonly Direction[],
  random: BotRandom = Math.random,
): BotDirection {
  if (directions.length === 0) return 'none'
  const index = Math.min(directions.length - 1, Math.floor(random() * directions.length))
  return directions[index]
}

/**
 * Les 4 directions sous forme de vecteurs `{dx, dy}`.
 *
 * `gardienBot` et `slimeBot` raisonnent en vecteurs plutôt qu'avec le
 * type `Direction`, et déclaraient chacun sa propre copie de cette
 * liste et de son tirage aléatoire.
 */
export const DIRECTION_VECTORS: readonly { dx: number; dy: number }[] =
  DIRECTION_OFFSETS.map(({ dx, dy }) => ({ dx, dy }))

/**
 * Tire un vecteur de direction, avec un aléa INJECTÉ.
 *
 * Remplace les `randomDir()` locaux qui appelaient `Math.random()` en
 * dur : `AGENT.md` réserve l'aléatoire à `createRng`, et un appel en
 * dur rendait de surcroît ces bots intestables. Le défaut reste
 * `Math.random` pour ne rien changer en jeu ; les tests passent leur
 * propre source et obtiennent un comportement déterministe.
 */
export function pickVector(
  random: BotRandom = Math.random,
  vectors: readonly { dx: number; dy: number }[] = DIRECTION_VECTORS,
): { dx: number; dy: number } {
  const index = Math.min(vectors.length - 1, Math.floor(random() * vectors.length))
  return { ...vectors[index] }
}

/**
 * Premier pas d'un plus court chemin de `from` vers `target`, murs
 * contournés.
 *
 * Extrait de `trackerBot.ts`, où il vivait en fonction locale non
 * exportée. Le skill `conventions-projet-boom` demande de réutiliser un
 * utilitaire existant plutôt que d'en écrire un second : `BomberDeps` et
 * `SprinterDeps` avaient besoin du même BFS, il est donc remonté ici
 * plutôt que recopié. Centralisation a posteriori, dans le dossier où le
 * besoin est partagé.
 *
 * Un gradient de distance ne suffit pas : il fait avancer l'ennemi droit
 * sur un mur et l'y colle. D'où le parcours en largeur, qui explore les
 * voisins dans l'ordre de `DIRECTION_OFFSETS` pour rester déterministe à
 * distance égale.
 *
 * `passThroughDestructible` suit la capacité de l'ennemi — mais le Core ne
 * l'honore pas encore, voir `CAPACITES_NON_HONOREES_PAR_LE_CORE`.
 *
 * @returns la direction du premier pas, `'none'` si on est déjà sur la
 *          cible, ou `null` si elle est injoignable.
 */
export function firstStepTowards(
  map: GameMap,
  from: Position,
  target: Position,
  options: { passThroughDestructible?: boolean } = {},
): BotDirection | null {
  if (from.x === target.x && from.y === target.y) return 'none'

  const cle = (p: Position) => `${p.x},${p.y}`
  const vus = new Set<string>([cle(from)])
  const file: { pos: Position; premier: Direction }[] = []

  // Amorce : chaque voisin accessible porte la direction du premier pas.
  for (const { dir, dx, dy } of DIRECTION_OFFSETS) {
    const suivant = { x: from.x + dx, y: from.y + dy }
    if (!canEnterTile(map, suivant, options)) continue
    if (suivant.x === target.x && suivant.y === target.y) return dir
    vus.add(cle(suivant))
    file.push({ pos: suivant, premier: dir })
  }

  while (file.length > 0) {
    const courant = file.shift()!
    for (const { dx, dy } of DIRECTION_OFFSETS) {
      const suivant = { x: courant.pos.x + dx, y: courant.pos.y + dy }
      if (!canEnterTile(map, suivant, options)) continue
      if (suivant.x === target.x && suivant.y === target.y) return courant.premier
      const k = cle(suivant)
      if (vus.has(k)) continue
      vus.add(k)
      file.push({ pos: suivant, premier: courant.premier })
    }
  }

  return null
}

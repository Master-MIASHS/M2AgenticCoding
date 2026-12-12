// TEMP : adaptateur provisoire choix du Lobby → (map, players), en attendant que
// Generation/Maps et Characters/Core disent qui doit le fournir.
// Cf. https://github.com/maximiliense/M2AgenticCoding/pull/95#issuecomment-6913035723
import { TileType, type GameMap } from '../../types/Map'
import type { Position } from '../../types/Position'
import type { Player } from '../../types/Player'
import type { BotEntity } from '../../types/BotStrategy'
import { enemyTypeFor, spawnBot, spawnableBotTypes, type BaseEnemyType } from '../bots/registry'
import { manhattan } from '../bots/shared'
import { getTile, reachableCells, setTile } from '../generation/grid'
import { generateMap, type Difficulty } from '../generation/generateMap'
import { BOMB_DEFAULT_RANGE, BOMB_MAX_PER_PLAYER, DEFAULT_SUDDEN_DEATH, PLAYER_MAX_HEALTH } from '../objects/config'
import { planCrateContents } from '../objects/itemDrop'
import type { InitialStateOptions } from '../core/state'
import { LEVELS, findLevel, type EnemyMode, type GameConfig } from './levels'

// Level.difficulty est un libellé d'affichage ('Facile', 'Moyen', 'Difficile'), pas une
// valeur du type Difficulty de generateMap.ts : la correspondance est faite ici.
// Facile → automate cellulaire, Moyen → Prim, Difficile → labyrinthe DFS ; un niveau inconnu → 'random'.
const LEVEL_GENERATORS: Record<string, Difficulty> = {
  'training-ground': 'cellular',
  'abandoned-factory': 'prim',
  'volcanic-labyrinth': 'dfs',
}

/** Carte brute du niveau. Sans `seed`, generateMap en tire une de `Date.now()`. */
export function createMapForLevel(levelId: string, seed?: number): GameMap {
  const level = findLevel(levelId) ?? LEVELS[0]
  return generateMap({ ...level.size, difficulty: LEVEL_GENERATORS[level.id] ?? 'random', seed })
}

/**
 * Libère les départs : chaque mur cassable orthogonalement collé à une
 * position de `starts` devient du sol, pour que le joueur ait de quoi s'abriter
 * de sa première bombe. Les murs indestructibles ne bougent pas. Mute la carte.
 */
export function clearStartArea(map: GameMap, starts: readonly Position[]): void {
  for (const { x, y } of starts) {
    for (const neighbour of [
      { x: x + 1, y },
      { x: x - 1, y },
      { x, y: y + 1 },
      { x, y: y - 1 },
    ]) {
      if (getTile(map.tiles, neighbour) === TileType.WALL_DESTRUCTIBLE) {
        setTile(map.tiles, neighbour, TileType.FLOOR)
      }
    }
  }
}

/**
 * Joueurs sur les premiers spawns, avec les stats de départ de la config
 * Bombs/Objects : 3 PV dans tous les modes, portée et capacité de bombe par
 * défaut. Posées ici et non dans `createInitialState` (Core) pour ne pas changer
 * l'état vu par les politiques RL déjà entraînées.
 */
export function createPlayers(map: GameMap, playerCount: number): Player[] {
  return map.spawnPoints.slice(0, playerCount).map((position, index) => ({
    id: `p${index + 1}`,
    position: { ...position },
    direction: 'down',
    speed: 1,
    alive: true,
    health: PLAYER_MAX_HEALTH,
    maxHealth: PLAYER_MAX_HEALTH,
    bombRange: BOMB_DEFAULT_RANGE,
    bombCapacity: BOMB_MAX_PER_PLAYER,
  }))
}

/**
 * Distance minimale (Manhattan, en cases) entre un ennemi et un joueur au
 * départ : juste hors de portée d'une bombe par défaut.
 */
export const MIN_ENEMY_DISTANCE = BOMB_DEFAULT_RANGE + 1

/**
 * Type à passer à `spawnBot` pour un ennemi de base dans un mode donné :
 * `<mode>-<base>` si spawnBot sait le créer, sinon le type de base.
 */
export function resolveEnemyType(
  base: string,
  mode: EnemyMode,
  spawnable: readonly string[] = spawnableBotTypes(),
): string {
  // `enemyTypeFor` (registre des bots) est le seul point de traduction mode → clé ;
  // le repli reste ici, au cas où une variante ne serait pas instanciable.
  const variant = enemyTypeFor(base as BaseEnemyType, mode)
  return spawnable.includes(variant) ? variant : base
}

/**
 * Positions de départ des ennemis : d'abord les spawns laissés libres par les
 * joueurs (s'ils sont à au moins MIN_ENEMY_DISTANCE cases), puis, comme une carte n'en a que 4, des cases de sol accessibles à
 * au moins MIN_ENEMY_DISTANCE cases des joueurs. Chaque nouvelle case est la
 * plus éloignée des positions déjà prises, pour étaler les ennemis.
 * Déterministe : même carte, mêmes positions. Sur une petite carte, il peut y
 * avoir moins de positions que d'ennemis : on en place moins plutôt que trop près.
 */
function enemyStartPositions(map: GameMap, playerPositions: readonly Position[], count: number): Position[] {
  // Les spawns libres ne servent que s'ils sont assez loin : avec l'automate cellulaire,
  // ils ne sont plus forcément dans les coins et peuvent être collés au joueur.
  const farEnough = (p: Position) => playerPositions.every((player) => manhattan(p, player) >= MIN_ENEMY_DISTANCE)
  const chosen = map.spawnPoints
    .slice(playerPositions.length)
    .filter(farEnough)
    .slice(0, count)
    .map((p) => ({ ...p }))
  const taken = (p: Position) => [...playerPositions, ...chosen].some((q) => q.x === p.x && q.y === p.y)

  // `reachableCells` (Generation/Maps, grid.ts) : cases FLOOR/SPAWN atteignables
  // sans traverser de mur, même critère que la validité des cartes générées.
  const candidates = reachableCells(map.tiles, playerPositions).filter(farEnough)

  while (chosen.length < count) {
    let best: Position | null = null
    let bestDistance = -1
    for (const cell of candidates) {
      if (taken(cell)) continue
      const distance = Math.min(...[...playerPositions, ...chosen].map((q) => manhattan(cell, q)))
      if (distance > bestDistance) {
        best = cell
        bestDistance = distance
      }
    }
    if (!best) break
    chosen.push({ ...best })
  }
  return chosen
}

/**
 * Place les ennemis `types` (types de base, dans l'ordre), loin du joueur.
 * Seulement en solo : à deux, la partie reste un duel entre joueurs.
 * Suppose, comme createPlayers, que les joueurs occupent les premiers spawns.
 */
export function createEnemies(
  map: GameMap,
  playerCount: number,
  types: readonly string[],
  mode: EnemyMode = 'base',
): BotEntity[] {
  if (playerCount !== 1) return []
  const playerPositions = map.spawnPoints.slice(0, playerCount)
  const positions = enemyStartPositions(map, playerPositions, types.length)
  return positions.map((position, index) => {
    const type = resolveEnemyType(types[index], mode)
    return spawnBot(type, `enemy-${type}-${index + 1}`, position)
  })
}

/** Partie prête à jouer, avec la seed effectivement utilisée (à afficher/partager). */
export interface CreatedGame {
  map: GameMap
  players: Player[]
  enemies: BotEntity[]
  seed: number
  /** Règles optionnelles du Core à passer au GameController (`rules`). */
  rules: InitialStateOptions
}

/**
 * Règles de toute partie de l'app, solo ou multi : mort subite par défaut,
 * caisses spéciales (bonus garanti au centre, caisses piégées loin des départs
 * réels des joueurs) et statistiques de fin de partie. Le contenu des caisses
 * dépend de la carte finale (départs déjà libérés) et de la seed : même seed,
 * mêmes caisses.
 */
export function createRules(map: GameMap, seed: number, players: readonly Player[]): InitialStateOptions {
  return {
    suddenDeath: DEFAULT_SUDDEN_DEATH,
    crateContents: planCrateContents(map, seed, { playerStarts: players.map((p) => ({ ...p.position })) }),
    trackStats: true,
  }
}

/**
 * Crée une partie depuis la config du Lobby : carte du niveau (seed donnée ou
 * `Date.now()`), départs des joueurs libérés de leurs murs cassables, joueurs,
 * ennemis du niveau, puis règles de la partie (`createRules`). Même config avec
 * la même seed → même partie.
 */
export function createGame(config: GameConfig): CreatedGame {
  const level = findLevel(config.levelId) ?? LEVELS[0]
  const seed = config.seed ?? Date.now()
  const map = createMapForLevel(level.id, seed)
  clearStartArea(map, map.spawnPoints.slice(0, config.playerCount))
  const players = createPlayers(map, config.playerCount)
  return {
    map,
    players,
    enemies: createEnemies(map, config.playerCount, level.enemies, config.enemyMode),
    seed,
    rules: createRules(map, seed, players),
  }
}

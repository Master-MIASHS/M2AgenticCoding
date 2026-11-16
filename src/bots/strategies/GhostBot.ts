/**
 * ============================================================
 * Ghost.ts
 * ------------------------------------------------------------
 * Tout ce qu'il faut pour le monstre "Ghost / Fantôme" dans un
 * seul fichier : types de support, entité, collision (mur
 * destructible traversable), stratégie de bot, et enregistrement
 * dans le registre de monstres.
 *
 * Stats (d'après la table de design) :
 *   Difficulté : Facile
 *   Vitesse    : 0.5
 *   Vie        : 1
 *   Dégâts     : 1
 *   Drop       : 0 (aucun)
 *   Capacité   : can_pass_through_destructible_wall
 *
 * ⚠️ Hypothèses restantes (à corriger si l'existant diffère) :
 * - Ce fichier suppose qu'il vit dans src/core/monsters/, d'où
 *   les imports '../../types/Map' et '../../types/Position'.
 *   Si tu le places ailleurs, ajuste ces deux lignes.
 * - Les types Monster / BotStrategy / GameState (section 1)
 *   sont une hypothèse de travail. Si Game Core les définit
 *   déjà ailleurs, supprime la section 1 et importe-les à la
 *   place.
 * ============================================================
 */

import { TileType } from "../../../types/Map";
import type { GameMap, Tile } from "../../../types/Map";
import type { Position } from "../../../types/Position";

/* ============================================================
 * 1. TYPES DE SUPPORT (hypothèse Game Core)
 * ============================================================ */

/** Difficulté affichée dans la table de design (col. 2) */
export type Difficulty = "Facile" | "Moyen" | "Difficile";

/** Capacités spéciales connues (extensible sans casser le typage). */
export type SpecialAbility =
  | "can_pass_through_destructible_wall"
  | "none";

export interface MonsterStats {
  /** vitesse en cases/tick (ou cases/s selon la boucle de jeu) */
  speed: number;
  /** points de vie */
  hp: number;
  /** dégâts infligés au contact du joueur */
  damage: number;
  /** taux de drop d'objet à la mort (0 = aucun) */
  dropRate: number;
}

/**
 * Représentation minimale d'un monstre dans le Game Core.
 * GAME CORE fait vivre cette entité ; Phaser ne fait que LIRE
 * ces champs pour l'affichage/l'animation.
 */
export interface Monster {
  id: string;
  type: string; // ex: "ghost"
  difficulty: Difficulty;
  position: Position;
  stats: MonsterStats;
  abilities: SpecialAbility[];
  alive: boolean;
}

/** État du jeu lu par les BotStrategy, sans dépendance Phaser. */
export interface GameState {
  map: GameMap;
  monsters: Monster[];
  players: { id: string; position: Position; alive: boolean }[];
  tick: number;
}

export type Direction = "up" | "down" | "left" | "right" | "none";

export interface MonsterAction {
  monsterId: string;
  direction: Direction;
}

export interface BotStrategy {
  /** decide(state, monsterId), zéro dépendance Phaser. */
  decide(state: GameState, monsterId: string): MonsterAction;
}

/* ============================================================
 * 2. ENTITÉ GHOST
 * ============================================================ */

export const GHOST_TYPE = "ghost" as const;

export const GHOST_STATS = {
  speed: 0.5,
  hp: 1,
  damage: 1,
  dropRate: 0,
} as const;

/** Fabrique un Ghost à une position donnée. */
export function createGhost(id: string, position: Position): Monster {
  return {
    id,
    type: GHOST_TYPE,
    difficulty: "Facile",
    position: { ...position },
    stats: { ...GHOST_STATS },
    abilities: ["can_pass_through_destructible_wall"],
    alive: true,
  };
}

/** Le monstre a-t-il la capacité de traverser les murs destructibles ? */
export function canPassThroughDestructibleWalls(monster: Monster): boolean {
  return monster.abilities.includes("can_pass_through_destructible_wall");
}

/* ============================================================
 * 3. COLLISION (respecte can_pass_through_destructible_wall)
 * ============================================================ */

function isInsideMap(map: GameMap, pos: Position): boolean {
  return pos.x >= 0 && pos.x < map.width && pos.y >= 0 && pos.y < map.height;
}

/**
 * Détermine si `monster` peut entrer sur la case `pos` de `map`.
 * - hors carte → non
 * - WALL → jamais franchissable, même par un Ghost
 * - DESTRUCTIBLE → franchissable uniquement avec la capacité spéciale
 * - FLOOR / SPAWN → toujours franchissable
 */
export function canMonsterEnterTile(
  map: GameMap,
  pos: Position,
  monster: Pick<Monster, "abilities">
): boolean {
  if (!isInsideMap(map, pos)) return false;

  const tile: Tile = map.tiles[pos.y][pos.x];

  switch (tile) {
    case TileType.WALL:
      return false;
    case TileType.WALL_DESTRUCTIBLE:
      return canPassThroughDestructibleWalls(monster as Monster);
    case TileType.FLOOR:
    case TileType.SPAWN:
    default:
      return true;
  }
}

/* ============================================================
 * 4. STRATÉGIE DE BOT (chasse le joueur le plus proche)
 * ============================================================ */

const DIRECTIONS: { dir: Direction; dx: number; dy: number }[] = [
  { dir: "up", dx: 0, dy: -1 },
  { dir: "down", dx: 0, dy: 1 },
  { dir: "left", dx: -1, dy: 0 },
  { dir: "right", dx: 1, dy: 0 },
];

function manhattan(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function findNearestAlivePlayer(
  state: GameState,
  from: Position
): Position | null {
  const alivePlayers = state.players.filter((p) => p.alive);
  if (alivePlayers.length === 0) return null;

  return alivePlayers.reduce((closest, p) =>
    manhattan(from, p.position) < manhattan(from, closest.position)
      ? p
      : closest
  ).position;
}

function getMonster(state: GameState, monsterId: string): Monster | undefined {
  return state.monsters.find((m) => m.id === monsterId);
}

export const GhostBotStrategy: BotStrategy = {
  decide(state: GameState, monsterId: string): MonsterAction {
    const monster = getMonster(state, monsterId);

    if (!monster || !monster.alive) {
      return { monsterId, direction: "none" };
    }

    const target = findNearestAlivePlayer(state, monster.position);

    const walkable = DIRECTIONS.filter(({ dx, dy }) =>
      canMonsterEnterTile(
        state.map,
        { x: monster.position.x + dx, y: monster.position.y + dy },
        monster
      )
    );

    if (walkable.length === 0) {
      return { monsterId, direction: "none" };
    }

    if (!target) {
      const random = walkable[Math.floor(Math.random() * walkable.length)];
      return { monsterId, direction: random.dir };
    }

    const best = walkable.reduce((bestSoFar, candidate) => {
      const candidatePos = {
        x: monster.position.x + candidate.dx,
        y: monster.position.y + candidate.dy,
      };
      const bestPos = {
        x: monster.position.x + bestSoFar.dx,
        y: monster.position.y + bestSoFar.dy,
      };
      return manhattan(candidatePos, target) < manhattan(bestPos, target)
        ? candidate
        : bestSoFar;
    });

    return { monsterId, direction: best.dir };
  },
};

/* ============================================================
 * 5. ENREGISTREMENT DANS LE REGISTRE DE MONSTRES
 * ============================================================ */

export interface MonsterDefinition {
  type: string;
  create: (id: string, position: Position) => Monster;
  strategy: BotStrategy;
}

/**
 * ⚠️ Si un registre de monstres existe déjà côté Game Core,
 * n'importe pas celui-ci : ajoute juste l'entrée `ghost`
 * ci-dessous dans le registre existant.
 */
export const MONSTER_REGISTRY: Record<string, MonsterDefinition> = {
  [GHOST_TYPE]: {
    type: GHOST_TYPE,
    create: createGhost,
    strategy: GhostBotStrategy,
  },
  // ... autres monstres (ex: "balloon", "slime", etc.) à ajouter ici
};

/** Exemple d'utilisation côté spawner du Game Core. */
export function spawnMonster(
  type: string,
  id: string,
  position: Position
): Monster {
  const definition = MONSTER_REGISTRY[type];
  if (!definition) {
    throw new Error(`Type de monstre inconnu : ${type}`);
  }
  return definition.create(id, position);
}

/** Exemple d'utilisation côté BOTS pour résoudre la stratégie d'un monstre. */
export function getStrategyFor(monsterType: string): BotStrategy {
  const definition = MONSTER_REGISTRY[monsterType];
  if (!definition) {
    throw new Error(`Aucune stratégie pour le type : ${monsterType}`);
  }
  return definition.strategy;
}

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

import type {
  BotAbility,
  BotAction,
  BotDefinition,
  BotDirection,
  BotEntity,
  BotGameState,
  BotRandom,
  BotStats,
  BotStrategy,
  Difficulty,
} from "../../../types/BotStrategy";
import type { GameMap } from "../../../types/Map";
import { TileType } from "../../../types/Map";
import type { Position } from "../../../types/Position";
import {
  DIRECTION_OFFSETS,
  canEnterTile,
  findNearestPlayer,
  firstStepTowards,
  hasAbility,
  manhattan,
  monsterById,
  pickDirection,
} from "../shared";

/* ============================================================
 * 1. TYPES — tous issus de types/BotStrategy.ts
 *    Plus aucun GameState, Direction, BotStrategy ni
 *    MonsterDefinition redéfini localement : c'est le contrat
 *    partagé qui fait foi.
 * ============================================================ */

export type { Difficulty };
/** Capacités spéciales : alias historique de BotAbility. */
export type SpecialAbility = BotAbility;
export type MonsterStats = BotStats;
export type Monster = BotEntity;
export type GameState = BotGameState;
export type Direction = BotDirection;
export type MonsterAction = BotAction;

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

/**
 * Détermine si `monster` peut entrer sur la case `pos` de `map`.
 * - hors carte → non
 * - WALL → jamais franchissable, même par un Ghost
 * - WALL_DESTRUCTIBLE → franchissable uniquement avec la capacité
 * - FLOOR / SPAWN → toujours franchissable
 *
 * La géométrie et la lecture des tuiles viennent de `../shared` :
 * ce fichier n'en garde que la règle propre au Ghost.
 */
export function canMonsterEnterTile(
  map: GameMap,
  pos: Position,
  monster: Pick<Monster, "abilities">
): boolean {
  return canEnterTile(map, pos, {
    passThroughDestructible: hasAbility(
      monster as Monster,
      "can_pass_through_destructible_wall"
    ),
  });
}

/* ============================================================
 * 4. STRATÉGIE DE BOT (chasse le joueur le plus proche)
 * ============================================================ */


export const GhostBotStrategy: BotStrategy = {
  decide(state: GameState, monsterId: string, random: BotRandom = Math.random): MonsterAction {
    const monster = monsterById(state, monsterId);

    if (!monster || !monster.alive) {
      return { monsterId, direction: "none" };
    }

    const target = findNearestPlayer(state, monster.position);

    if (!target) {
      const walkable = DIRECTION_OFFSETS.filter(({ dx, dy }) =>
        canMonsterEnterTile(
          state.map,
          { x: monster.position.x + dx, y: monster.position.y + dy },
          monster
        )
      );
      // Aléa injecté (voir BotRandom), plus de Math.random() en dur.
      return { monsterId, direction: pickDirection(walkable.map((w) => w.dir), random) };
    }

    return { monsterId, direction: ghostChaseStep(state, monster, target.position) };
  },
};

/**
 * Carte vue par le Ghost pour planifier : le terrain, plus les obstacles
 * MOBILES que le Core lui oppose — bombes et autres ennemis vivants —
 * marqués comme murs pleins. La case visée reste libre (c'est celle du
 * joueur, où l'ennemi a le droit d'entrer pour le contact).
 */
function mapWithMobileObstacles(
  state: GameState,
  monster: Monster,
  target: Position
): GameMap {
  const obstacles = [
    ...(state.bombs ?? []).map((b) => b.position),
    ...state.monsters
      .filter((m) => m.alive && m.id !== monster.id)
      .map((m) => m.position),
  ].filter((p) => p.x !== target.x || p.y !== target.y);
  if (obstacles.length === 0) return state.map;

  const tiles = state.map.tiles.map((row) => [...row]);
  for (const { x, y } of obstacles) {
    if (tiles[y]?.[x] !== undefined) tiles[y][x] = TileType.WALL;
  }
  return { ...state.map, tiles };
}

/**
 * Pas de poursuite du Ghost vers `target`.
 *
 * Le caractère du Ghost reste le même : il fonce droit vers le joueur, en
 * passant à travers les caisses. Il prend le premier pas du plus court
 * chemin partagé (`firstStepTowards`, caisses traversables, bombes et
 * autres ennemis bloquants). En terrain dégagé, ce pas EST le pas glouton
 * historique (la case qui réduit le plus la distance de Manhattan) : le
 * BFS explore les directions dans l'ordre canonique, comme le glouton
 * départage ses égalités — le Ghost va donc droit au but comme avant.
 *
 * Les deux ne diffèrent que quand le pas glouton est bloqué — mur plein,
 * bombe, autre ennemi. Le glouton sans mémoire choisissait alors à chaque
 * tick la case la plus proche à vol d'oiseau, et oscillait indéfiniment
 * devant le mur (A→B→A→B) ; le plus court chemin, lui, contourne.
 *
 * Si le joueur est injoignable, on retombe sur le pas glouton parmi les
 * cases libres ; `'none'` s'il n'y en a aucune.
 *
 * Exportée pour le Ghost adaptatif, qui l'appelle avec sa visée prédite.
 */
export function ghostChaseStep(
  state: GameState,
  monster: Monster,
  target: Position
): Direction {
  const map = mapWithMobileObstacles(state, monster, target);
  const passThroughDestructible = canPassThroughDestructibleWalls(monster);

  const route = firstStepTowards(map, monster.position, target, {
    passThroughDestructible,
  });
  if (route !== null) return route;

  // Injoignable : pas glouton parmi les cases libres, comme historiquement.
  let best: Direction = "none";
  let bestDist = Infinity;
  for (const { dir, dx, dy } of DIRECTION_OFFSETS) {
    const next = { x: monster.position.x + dx, y: monster.position.y + dy };
    if (!canEnterTile(map, next, { passThroughDestructible })) continue;
    const d = manhattan(next, target);
    if (d < bestDist) {
      best = dir;
      bestDist = d;
    }
  }
  return best;
}

/* ============================================================
 * 5. ENREGISTREMENT DANS LE REGISTRE DE MONSTRES
 * ============================================================ */

/**
 * Définition du Ghost, consommée par le registre partagé
 * (src/bots/registry.ts). Le registre et le spawner vivaient ici et
 * ne connaissaient que le Ghost : ils sont désormais centralisés,
 * pour qu'aucun appelant n'ait à importer un fichier de bot
 * particulier pour en résoudre un autre.
 */
export const GHOST_DEFINITION: BotDefinition = {
  type: GHOST_TYPE,
  create: createGhost,
  strategy: GhostBotStrategy,
};

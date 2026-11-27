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
import type { Position } from "../../../types/Position";
import {
  DIRECTION_OFFSETS,
  canEnterTile,
  findNearestPlayer,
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

    const walkable = DIRECTION_OFFSETS.filter(({ dx, dy }) =>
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
      // Aléa injecté (voir BotRandom), plus de Math.random() en dur.
      return { monsterId, direction: pickDirection(walkable.map((w) => w.dir), random) };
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
      return manhattan(candidatePos, target.position) < manhattan(bestPos, target.position)
        ? candidate
        : bestSoFar;
    });

    return { monsterId, direction: best.dir };
  },
};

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

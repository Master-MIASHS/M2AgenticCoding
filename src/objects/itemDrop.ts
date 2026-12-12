/**
 * Apparition d'items à la destruction d'un mur (tâche 3.2, issue #93).
 *
 * Quand un `WALL_DESTRUCTIBLE` passe en `FLOOR`, on tire :
 * 1. Est-ce qu'un item tombe ? (ITEM_DROP_CHANCE, config)
 * 2. Quel type ? (boost ou heart, pondéré par ITEM_DROP_WEIGHTS)
 * 3. Quel boost ? (tirage uniforme dans le catalogue BOOST_EFFECTS)
 *
 * Fonctions pures — le Core appelle `maybeDropItem` dans `detonate`
 * et ajoute l'item retourné à `GameState.items` (intégration Core : PR #261).
 */

import type { CrateContent } from '../../types/GameState';
import type { Item } from '../../types/Item';
import type { GameMap } from '../../types/Map';
import { TileType } from '../../types/Map';
import type { Position } from '../../types/Position';
import { ITEM_DROP_CHANCE, ITEM_DROP_WEIGHTS, TRAP_CRATE_RATIO } from './config';
import { BOOST_EFFECTS, createBoostItem, createHeartItem, type BoostType } from './items';
import { createRng, type Rng } from '../generation/rng';

/** Valeurs de heal pour les cœurs (points de vie restaurés). */
const HEAL_AMOUNTS = [1, 2] as const;

/** Liste des types de boost, dérivée du catalogue (source de vérité). */
const BOOST_TYPES = Object.keys(BOOST_EFFECTS) as BoostType[];

/**
 * Tire un booléen : `true` si un item doit tomber.
 * `rng()` doit retourner un nombre dans [0, 1).
 */
export function rollItemDrop(rng: Rng): boolean {
  return rng() < ITEM_DROP_CHANCE;
}

/**
 * Tire le type d'item (boost ou heart) selon les poids de la config.
 * `ITEM_DROP_WEIGHTS` = { boost: 3, heart: 1 } → boost 75 %, heart 25 %.
 */
export function rollItemType(rng: Rng): Item['itemType'] {
  const total = ITEM_DROP_WEIGHTS.boost + ITEM_DROP_WEIGHTS.heart;
  return rng() * total < ITEM_DROP_WEIGHTS.boost ? 'boost' : 'heart';
}

/**
 * Tire un type de boost uniformément dans le catalogue.
 */
export function pickBoostType(rng: Rng): BoostType {
  return BOOST_TYPES[Math.floor(rng() * BOOST_TYPES.length)];
}

/**
 * Point d'entrée : à appeler quand un bloc `WALL_DESTRUCTIBLE` est détruit.
 *
 * @param id       ID unique pour l'item (ex. `crypto.randomUUID()`)
 * @param position Case du bloc détruit (l'item tombe à cet endroit)
 * @param rng      PRNG (createRng) — injectable pour les tests
 * @returns        L'item créé, ou `undefined` si le tirage a échoué
 */
export function maybeDropItem(
  id: string,
  position: Position,
  rng: Rng,
): Item | undefined {
  if (!rollItemDrop(rng)) {
    return undefined;
  }
  return dropGuaranteedItem(id, position, rng);
}

/**
 * Lâche TOUJOURS un item (type puis boost/soin tirés comme `maybeDropItem`,
 * sans le tirage de chance) : caisse spéciale `'item'` (`GameState.crateContents`).
 */
export function dropGuaranteedItem(id: string, position: Position, rng: Rng): Item {
  const itemType = rollItemType(rng);

  if (itemType === 'heart') {
    const heal = HEAL_AMOUNTS[Math.floor(rng() * HEAL_AMOUNTS.length)];
    return createHeartItem(id, position, heal);
  }

  const boostType = pickBoostType(rng);
  return createBoostItem(id, position, boostType);
}

/** Options de `planCrateContents`. */
export interface PlanCrateContentsOptions {
  /** Proportion de caisses piégées (défaut : `TRAP_CRATE_RATIO`). */
  trapRatio?: number;
  /** Départs des joueurs à protéger (défaut : `map.spawnPoints`). */
  playerStarts?: Position[];
}

/**
 * Choisit le contenu caché des caisses d'une carte, à passer à
 * `createInitialState(..., { crateContents })`. Fonction pure, déterministe
 * pour une même carte et une même graine (`createRng(seed)`) :
 *
 * - une caisse `'item'` garantie : la caisse la plus proche du centre de la
 *   carte (distance euclidienne ; à égalité, la première en ordre de
 *   lecture, ligne puis colonne) ;
 * - `round(nombreDeCaisses * trapRatio)` caisses `'trap'`, tirées au hasard
 *   parmi les caisses éligibles : ni la caisse `'item'`, ni une caisse au
 *   contact d'un départ de joueur (8 cases voisines, diagonales comprises).
 *   Moins de caisses éligibles que demandé = toutes les éligibles.
 *
 * Clés `"x,y"`. Carte sans caisse = `{}`.
 */
export function planCrateContents(
  map: GameMap,
  seed: number,
  options: PlanCrateContentsOptions = {},
): Record<string, CrateContent> {
  const crates: Position[] = [];
  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      if (map.tiles[y]?.[x] === TileType.WALL_DESTRUCTIBLE) {
        crates.push({ x, y });
      }
    }
  }
  if (crates.length === 0) {
    return {};
  }

  const centerX = (map.width - 1) / 2;
  const centerY = (map.height - 1) / 2;
  const distance = ({ x, y }: Position) => (x - centerX) ** 2 + (y - centerY) ** 2;
  let itemCrate = crates[0];
  for (const crate of crates) {
    if (distance(crate) < distance(itemCrate)) {
      itemCrate = crate;
    }
  }

  const starts = options.playerStarts ?? map.spawnPoints;
  const nearStart = (crate: Position) =>
    starts.some((start) => Math.max(Math.abs(start.x - crate.x), Math.abs(start.y - crate.y)) <= 1);
  const eligible = crates.filter((crate) => crate !== itemCrate && !nearStart(crate));

  // Mélange de Fisher-Yates seedé, puis on garde les premières.
  const rng = createRng(seed);
  for (let index = eligible.length - 1; index > 0; index -= 1) {
    const other = Math.floor(rng() * (index + 1));
    [eligible[index], eligible[other]] = [eligible[other], eligible[index]];
  }
  const trapCount = Math.round(crates.length * (options.trapRatio ?? TRAP_CRATE_RATIO));

  const contents: Record<string, CrateContent> = { [`${itemCrate.x},${itemCrate.y}`]: 'item' };
  for (const crate of eligible.slice(0, Math.max(0, trapCount))) {
    contents[`${crate.x},${crate.y}`] = 'trap';
  }
  return contents;
}

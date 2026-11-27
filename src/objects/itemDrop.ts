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

import type { Item } from '../../types/Item';
import type { Position } from '../../types/Position';
import { ITEM_DROP_CHANCE, ITEM_DROP_WEIGHTS } from './config';
import { BOOST_EFFECTS, createBoostItem, createHeartItem, type BoostType } from './items';
import type { Rng } from '../generation/rng';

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

  const itemType = rollItemType(rng);

  if (itemType === 'heart') {
    const heal = HEAL_AMOUNTS[Math.floor(rng() * HEAL_AMOUNTS.length)];
    return createHeartItem(id, position, heal);
  }

  const boostType = pickBoostType(rng);
  return createBoostItem(id, position, boostType);
}

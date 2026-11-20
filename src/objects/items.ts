// Bombs/Objects — catalogue de boosts (3.1) et ramassage (3.3).
//
// Comme pour explosion.ts : fonctions pures. Au ramassage, Bombs/Objects
// n'écrit jamais directement `character.speed += 1` — `applyEffect` (côté
// Characters) est injecté par l'appelant pour rester découplé de
// `characterModel.ts` (cf. discussion #6 et PR #153).
//
// NOTE : les durées des effets temporaires viendront de `EFFECT_DURATIONS`
// dans la config centrale `objects/config.ts` (PR #160, pas encore mergée).
// En attendant, les constantes locales ci-dessous reprennent les mêmes
// valeurs (speed: 15, shield: 15 ticks) ; bombCapacity et bombRange sont
// permanents (décision d'équipe, revue de #160).

import type { Effect } from '../../types/Effect';
import type { Item } from '../../types/Item';
import type { Position } from '../../types/Position';
import { samePosition } from '../shared/position';

/** Boosts retenus pour la V1 (cf. discussion #6) — kick/wall-pass/détonateur à distance reportés. */
export type BoostType = 'bomb_up' | 'range_up' | 'speed_up' | 'shield';

/** TODO(#160): remplacer par `EFFECT_DURATIONS.shield` une fois la config centrale mergée. */
export const DEFAULT_SHIELD_DURATION = 15;

/** TODO(#160): remplacer par `EFFECT_DURATIONS.speed` une fois la config centrale mergée. */
export const DEFAULT_SPEED_DURATION = 15;

/** Catalogue des boosts ramassables : quel `Effect` chacun applique au personnage. */
export const BOOST_EFFECTS: Readonly<Record<BoostType, Readonly<Effect>>> = {
  bomb_up: { stat: 'bombCapacity', value: 1 },
  range_up: { stat: 'bombRange', value: 1 },
  speed_up: { stat: 'speed', value: 0.5, duration: DEFAULT_SPEED_DURATION },
  shield: { stat: 'shield', value: 2, duration: DEFAULT_SHIELD_DURATION },
};

/**
 * Crée un item boost à ramasser, à partir du catalogue. L'effet est copié :
 * modifier `item.effect` ne touche ni le catalogue ni les autres items.
 */
export function createBoostItem(id: string, position: Position, boostType: BoostType): Item {
  return { id, position, itemType: 'boost', effect: { ...BOOST_EFFECTS[boostType] } };
}

/**
 * Crée un item "cœur" : restaure `healAmount` points de vie au ramassage.
 * Lève une erreur si `healAmount` n'est pas un nombre fini strictement positif
 * (un cœur ne doit jamais retirer de vie).
 */
export function createHeartItem(id: string, position: Position, healAmount: number): Item {
  if (!Number.isFinite(healAmount) || healAmount <= 0) {
    throw new RangeError(`createHeartItem: healAmount doit être fini et > 0 (reçu ${healAmount})`);
  }
  return { id, position, itemType: 'heart', effect: { stat: 'health', value: healAmount } };
}

export interface PickupTarget {
  id: string;
  position: Position;
}

export interface PickupResult<T> {
  target: T;
  pickedUp: boolean;
}

/**
 * Détecte si `target` se trouve sur la case de `item` et, si oui, lui
 * applique `item.effect` via `applyEffect` (ex. `characterModel.applyEffect`).
 * Retourne `pickedUp: false` et `target` inchangé si les positions ne
 * correspondent pas. À charge de l'appelant (Core) de retirer l'item du
 * `GameState` quand `pickedUp` est vrai.
 */
export function pickUpItem<T extends PickupTarget>(
  item: Item,
  target: T,
  applyEffect: (target: T, effect: Effect) => T,
): PickupResult<T> {
  if (!samePosition(item.position, target.position)) {
    return { target, pickedUp: false };
  }
  return { target: applyEffect(target, item.effect), pickedUp: true };
}

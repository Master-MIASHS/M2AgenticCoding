/**
 * Slime Bot — IA ennemie simple
 *
 * Comportement :
 * - Mouvement aléatoire (vitesse 0.5)
 * - Change de direction quand il touche un mur (quand Deplacement_valide() = false)
 * - Ne pose pas de bombe
 *
 * Règle : le bot décide UNIQUEMENT de la direction.
 * L'avance, la validation et la gestion de mort sont gérés par le core/rules.
 */

import type { BotRandom } from '../../../types/BotStrategy';
import { pickVector } from '../shared';

export interface SlimeState {
  position: { x: number; y: number };
  direction?: { dx: number; dy: number };
  is_dead: boolean;
}

export interface SlimeAction {
  type: 'move' | 'idle';
  direction?: { dx: number; dy: number };
}




/**
 * Décide la direction du slime pour ce tick.
 * Tant que le déplacement est valide (Deplacement_valide() = true),
 * on conserve la même direction. On ne change que si le mur est atteint.
 */
export function decideDirection(state: SlimeState, random: BotRandom = Math.random): { dx: number; dy: number } {
  if (state.is_dead) {
    return { dx: 0, dy: 0 };
  }

  // Si on a déjà une direction, on la conserve
  // le contrôleur vérifiera Deplacement_valide()
  if (state.direction) {
    return state.direction;
  }

  // Sinon : nouvelle direction aléatoire au démarrage
  return pickVector(random);
}

/**
 * Change de direction (appelé par le contrôleur quand Deplacement_valide() = false)
 */
export function changeDirection(state: SlimeState, random: BotRandom = Math.random): { dx: number; dy: number } {
  const newDir = pickVector(random);
  state.direction = newDir;
  return newDir;
}

/**
 * Action du slime : décide de la direction.
 * Le contrôleur utilise ensuite avancer() + Deplacement_valide().
 */
export function decideSlimeAction(state: SlimeState, random: BotRandom = Math.random): SlimeAction {
  if (state.is_dead) {
    return { type: 'idle' };
  }

  const dir = decideDirection(state, random);
  return { type: 'move', direction: dir };
}

export function createSlime(x: number, y: number, random: BotRandom = Math.random): SlimeState {
  return {
    position: { x, y },
    direction: pickVector(random),
    is_dead: false,
  };
}
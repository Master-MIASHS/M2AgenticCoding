/**
 * Gardien Bot — IA de défense
 *
 * Niveau moyen-difficulté
 * PV : 2
 * Vitesse : 0.75
 *
 * Capabilités:
 * - Peut pivoter pour garder le bouclier orienté vers le joueur
 * - Encaisse un coup frontal ; casse le bouclier après 2 coups
 * - Régénère le bouclier après un temps défini (cooldown)
 */

import type { BotRandom } from '../../../types/BotStrategy';
import { pickVector } from '../shared';

export interface GuardianState {
  position: { x: number; y: number };
  direction: { dx: number; dy: number };
  shieldHealth: number;
  maxShieldHealth: number;
  shieldCooldown: number; // ms avant qu'on puisse régénérer le bouclier
  isDead: boolean;
}

export interface GuardianAction {
  type: 'move' | 'rotate' | 'shield_up' | 'degrade_shield' | 'heal_shield' | 'idle';
  target?: { x: number; y: number };
  direction?: { dx: number; dy: number };
}

const SHIELD_DAMAGE_PER_HIT = 1;
const SHIELD_COOLDOWN_MS = 2000; // 2 seconds
const INITIAL_SHIELD_HEALTH = 2; // fiche Characters : shielder.shield.hp = 2




function vectorDot(
  a: { x?: number; y?: number; dx?: number; dy?: number },
  b: { x?: number; y?: number; dx?: number; dy?: number }
): number {
  return (a.x ?? a.dx ?? 0) * (b.x ?? b.dx ?? 0) + (a.y ?? a.dy ?? 0) * (b.y ?? b.dy ?? 0);
}

/**
 * Décide la direction du gardien.
 * Privilégie de garder le bouclier face au joueur si possible.
 * Retourne la direction à adopter (dx, dy).
 */
export function decideDirection(
  state: GuardianState,
  player: { x: number; y: number }
): { dx: number; dy: number } {
  if (state.isDead) {
    return { dx: 0, dy: 0 };
  }

  // Priorité : garder le bouclier face au joueur
  const toPlayer = { x: player.x - state.position.x, y: player.y - state.position.y };
  if (vectorDot(state.direction, toPlayer) > 0) {
    // Déjà face au joueur, on garde la direction
    return state.direction;
  }

  // Sinon, orienter le bouclier vers le joueur
  return dirToward(state.position, player);
}

/**
 * Change de direction (appelé par le contrôleur quand Deplacement_valide() = false)
 */
export function changeDirection(state: GuardianState, random: BotRandom = Math.random): { dx: number; dy: number } {
  const newDir = pickVector(random);
  state.direction = newDir;
  return newDir;
}

/**
 * Direction cardinale la plus proche du segment de `from` vers `to`.
 */
function dirToward(from: { x: number; y: number }, to: { x: number; y: number }): { dx: number; dy: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { dx: Math.sign(dx), dy: 0 };
  }
  return { dx: 0, dy: Math.sign(dy) };
}

/**
 * Action du gardien : décide de l'action à effectuer.
 * Retourne une action à appliquer (move, rotate, heal_shield, degrade_shield, idle).
 */
export function decideGuardianAction(
  state: GuardianState,
  player: { x: number; y: number }
): GuardianAction {
  if (state.isDead) {
    return { type: 'idle' };
  }

  // Orienté vers le joueur ? Sinon, pivoter (le bouclier suit).
  const toPlayer = { x: player.x - state.position.x, y: player.y - state.position.y };
  if (vectorDot(state.direction, toPlayer) <= 0) {
    return { type: 'rotate', direction: dirToward(state.position, player) };
  }

  // Action par défaut : se déplacer en gardant le bouclier face au joueur
  return { type: 'move', direction: state.direction };
}

/**
 * Le gardien bloque-t-il l'explosion venue de `pos` ?
 * Oui s'il est vivant, que son bouclier tient encore, et que la source est
 * devant lui (à la même case ou alignée dans sa direction).
 */
export function isExplosionBlocked(state: GuardianState, pos: { x: number; y: number }): boolean {
  if (state.isDead || state.shieldHealth <= 0) {
    return false;
  }
  const dx = pos.x - state.position.x;
  const dy = pos.y - state.position.y;
  if (dx === 0 && dy === 0) {
    return true;
  }
  // Alignement frontal : le vecteur gardien → source doit aller DANS le sens
  // de la direction. L'ancien code dottait avec { -dx, -dy }, soit le vecteur
  // source → gardien : le signe était inversé, donc une explosion DEVANT
  // n'était pas bloquée et une explosion DERRIÈRE l'était, dans les quatre
  // orientations.
  return vectorDot(state.direction, { x: dx, y: dy }) > 0 && (dx === 0 || dy === 0);
}

/**
 * Encaisse un coup sur le bouclier (−1 PV).
 * Quand le bouclier casse, le cooldown de régénération démarre.
 */
export function takeShieldHit(state: GuardianState): void {
  if (state.isDead) return;

  state.shieldHealth = Math.max(0, state.shieldHealth - SHIELD_DAMAGE_PER_HIT);
  // Le cooldown démarre dès le PREMIER coup, pas seulement à la rupture.
  // Auparavant il restait à 0 tant que le bouclier n'était pas cassé, et
  // `manageShield` rendait donc le PV perdu au tick suivant : le bouclier
  // ne pouvait jamais tomber à 0, et la règle « encaisse 2 coups puis se
  // brise » était inapplicable.
  if (state.shieldHealth < state.maxShieldHealth) {
    state.shieldCooldown = SHIELD_COOLDOWN_MS;
  }
}

/**
 * Fait avancer le cooldown de régénération de `deltaMs`.
 */
export function tickShieldCooldown(state: GuardianState, deltaMs: number): void {
  state.shieldCooldown = Math.max(0, state.shieldCooldown - deltaMs);
}

/**
 * Gère la santé du bouclier.
 * Si le cooldown est écoulé et que le bouclier n'est pas plein, on régénère.
 *
 * NOTE : la régénération ne dépend pas encore de la position du joueur.
 * Le paramètre `player` a donc été retiré (aucun appelant à ce jour) ;
 * à réintroduire le jour où le bouclier s'orientera vers le joueur.
 */
export function manageShield(state: GuardianState): void {
  if (state.isDead) return;

  // Si le bouclier est faible, on peut régénérer (si cooldown expiré)
  if (state.shieldHealth < state.maxShieldHealth && state.shieldCooldown <= 0) {
    state.shieldHealth = state.maxShieldHealth;
    state.shieldCooldown = 0;
  }
}

/**
 * Initialise un gardien.
 * @param x Position X initiale
 * @param y Position Y initiale
 */
export function createGuardian(x: number, y: number, random: BotRandom = Math.random): GuardianState {
  return {
    position: { x, y },
    direction: pickVector(random),
    shieldHealth: INITIAL_SHIELD_HEALTH,
    maxShieldHealth: INITIAL_SHIELD_HEALTH,
    shieldCooldown: 0, // ms avant qu'on puisse régénérer le bouclier
    isDead: false,
  };
}
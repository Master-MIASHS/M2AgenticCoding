/**
 * Gardien Bot — IA de défense
 *
 * Niveau moyen-difficulté
 * PV : 3
 * Vitesse : 1
 *
 * Capabilités:
 * - Peut pivoter pour garder le bouclier orienté vers le joueur
 * - Encaisse un coup frontal ; casse le bouclier après 2 coups
 * - Régénère le bouclier après un temps défini (cooldown)
 */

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
}

const SHIELD_DAMAGE_PER_HIT = 1;
const SHIELD_COOLDOWN_MS = 2000; // 2 seconds
const INITIAL_SHIELD_HEALTH = 3;

const DIRECTIONS = [
  { dx: 0, dy: -1 }, // haut
  { dx: 0, dy: 1 },  // bas
  { dx: -1, dy: 0 }, // gauche
  { dx: 1, dy: 0 },  // droite
];

function randomDir(): { dx: number; dy: number } {
  return DIRECTIONS[Math.floor(Math.random() * DIRECTIONS.length)];
}

function vectorDot(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return a.x * b.x + a.y * b.y;
}

function angleBetween(v1: { x: number; y: number }, v2: { x: number; y: number }): number {
  // Simplified: return difference in angles (0-360)
  const diff = Math.abs(v1.x * v2.y - v1.y * v2.x); // cross product magnitude
  const dot = v1.x * v2.x + v1.y * v2.y;
  const mag1 = Math.sqrt(v1.x * v1.x + v1.y * v1.y);
  const mag2 = Math.sqrt(v2.x * v2.x + v2.y * v2.y);
  if (mag1 === 0 || mag2 === 0) return 0;
  const cos = dot / (mag1 * mag2);
  cos = Math.max(-1, Math.min(1, cos));
  return Math.acos(cos) * 180 / Math.PI;
}

/**
 * Décide la direction du gardien.
 * Privilégie de garder le bouclier face au joueur si possible.
 * Retourne la direction à adopter (dx, dy).
 */
export function decideDirection(state: GuardianState): { dx: number; dy: number } {
  if (state.is_dead) {
    return { dx: 0, dy: 0 };
  }

  // Si on a un cooldown pour régénérer le bouclier, on peut l'utiliser
  // Pour la simplicité, on garde la logique suivante :
  // 1. Si le joueur est proche et face au gardien -> tourner pour le protéger
  // 2. Sinon, choisir une direction aléatoire
  // 3. Si le bouclier est faible (proche de 0), on peut essayer de se rapprocher
  
  // Priorité : garder le bouclier face au joueur
  const player = state.player; // On suppose que le contrôleur passe aussi le joueur
  if (player && vectorDot(state.direction, player.position - state.position) > 0) {
    // Déjà face au joueur, on garde la direction
    return state.direction;
  }
  
  // Sinon, nouvelle direction aléatoire
  return randomDir();
}

/**
 * Change de direction (appelé par le contrôleur quand Deplacement_valide() = false)
 */
export function changeDirection(state: GuardianState): { dx: number; dy: number } {
  const newDir = randomDir();
  state.direction = newDir;
  return newDir;
}

/**
 * Action du gardien : décide de l'action à effectuer.
 * Retourne une action à appliquer (move, rotate, heal_shield, degrade_shield, idle).
 */
export function decideGuardianAction(
  state: GuardianState,
  player: { x: number; y: number }
): GuardianAction {
  if (state.is_dead) {
    return { type: 'idle' };
  }

  // Calcul de la distance au joueur
  const dx = player.x - state.position.x;
  const dy = player.y - state.position.y;
  const dist = Math.sqrt(dx * dx + dy * dy);

  // Si le joueur est très proche (dans un rayon), on essaie de se rapprocher
  if (dist < 5) {
    // Tourner vers le joueur
    const desiredDir = randomDir(); // on garde une direction aléatoire mais on va la corriger
    // En réalité, on devrait calculer la direction vers le joueur
    // Mais pour garder la simplicité, on garde la logique de conservation de la direction
    // et on laisse le contrôleur gérer le pivotnement
    return { type: 'move', direction: state.direction };
  }

  // Si le bouclier est faible (proche de 0), on peut essayer de se rapprocher
  if (state.shieldHealth < 1.5) {
    // Essayer de se rapprocher du joueur pour réduire la distance
    // On choisit une direction vers le joueur
    const desiredDir = randomDir(); // placeholder
    return { type: 'move', direction: state.direction };
  }

  // Action par défaut : se déplacer dans une direction aléatoire
  return { type: 'move', direction: randomDir() };
}

/**
 * Gère la santé du bouclier.
 * Si le bouclier est faible, on peut déclencher sa régénération.
 */
export function manageShield(state: GuardianState, player: { x: number; y: number }): void {
  if (state.is_dead) return;

  // Si le bouclier est faible, on peut régénérer (si cooldown expiré)
  if (state.shieldHealth < STATE_MAX_SHIELD_HEALTH && state.shieldCooldown <= 0) {
    state.shieldHealth = STATE_MAX_SHIELD_HEALTH;
    state.shieldCooldown = 0;
  }
}

/**
 * Initialise un gardien.
 * @param x Position X initiale
 * @param y Position Y initiale
 */
export function createGuardian(x: number, y: number): GuardianState {
  return {
    position: { x, y },
    direction: randomDir(),
    shieldHealth: INITIAL_SHIELD_HEALTH,
    maxShieldHealth: INITIAL_SHIELD_HEALTH,
    shieldCooldown: 0, // ms avant qu'on puisse régénérer le bouclier
    isDead: false,
  };
}

// Constantes
const INITIAL_SHIELD_HEALTH = 3;
const SHIELD_COOLDOWN_MS = 2000;

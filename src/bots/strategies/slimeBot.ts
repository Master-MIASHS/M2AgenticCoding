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

export interface SlimeState {
  position: { x: number; y: number };
  direction?: { dx: number; dy: number };
  is_dead: boolean;
}

export interface SlimeAction {
  type: 'move' | 'idle';
  direction?: { dx: number; dy: number };
}

const DIRECTIONS = [
  { dx: 0, dy: -1 }, // haut
  { dx: 0, dy: 1 },  // bas
  { dx: -1, dy: 0 }, // gauche
  { dx: 1, dy: 0 },  // droite
];

function randomDir(): { dx: number; dy: number } {
  return DIRECTIONS[Math.floor(Math.random() * DIRECTIONS.length)];
}

/**
 * Décide la direction du slime pour ce tick.
 * Tant que le déplacement est valide (Deplacement_valide() = true),
 * on conserve la même direction. On ne change que si le mur est atteint.
 */
export function decideDirection(state: SlimeState): { dx: number; dy: number } {
  if (state.is_dead) {
    return { dx: 0, dy: 0 };
  }

  // Si on a déjà une direction, on la conserve
  // le contrôleur vérifiera Deplacement_valide()
  if (state.direction) {
    return state.direction;
  }

  // Sinon : nouvelle direction aléatoire au démarrage
  return randomDir();
}

/**
 * Change de direction (appelé par le contrôleur quand Deplacement_valide() = false)
 */
export function changeDirection(state: SlimeState): { dx: number; dy: number } {
  const newDir = randomDir();
  state.direction = newDir;
  return newDir;
}

/**
 * Action du slime : décide de la direction.
 * Le contrôleur utilise ensuite avancer() + Deplacement_valide().
 */
export function decideSlimeAction(state: SlimeState): SlimeAction {
  if (state.is_dead) {
    return { type: 'idle' };
  }

  const dir = decideDirection(state);
  return { type: 'move', direction: dir };
}

export function createSlime(x: number, y: number): SlimeState {
  return {
    position: { x, y },
    direction: randomDir(),
    is_dead: false,
  };
}

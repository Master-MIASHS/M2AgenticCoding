/**
 * Palette commune aux sprites de la bombe et de l'explosion : contour quasi noir
 * et couleurs saturées, dans l'esprit du sprite du personnage.
 */

export const OUTLINE = '#0d0d14'

/** Corps de la bombe, de l'ombre au reflet. */
export const BOMB_BODY = {
  shadow: '#141a2e',
  base: '#232b4d',
  light: '#384475',
  highlight: '#5f6db0',
  shine: '#e3e8ff',
}

/** Corps chauffé : alterne avec le corps normal pour faire clignoter la bombe. */
export const BOMB_BODY_HOT = {
  shadow: '#4f0e0e',
  base: '#931c17',
  light: '#d13523',
  highlight: '#ff6d47',
  shine: '#ffe1d1',
}

/** Culot métallique dans lequel s'enfonce la mèche. */
export const METAL = { light: '#c6cbd6', base: '#8c93a1', shadow: '#5a606e' }

/** Mèche tressée : deux tons alternés. */
export const FUSE = { light: '#e6c792', shadow: '#a47d4c' }

/** Feu, du plus chaud au plus froid : étincelles de la mèche et flammes de l'explosion. */
export const FIRE = {
  white: '#fffbe8',
  yellow: '#ffd94a',
  orange: '#ff9322',
  red: '#e8491c',
  ember: '#9d2413',
  outline: '#4f1008',
}

/** Fumée de fin d'explosion. */
export const SMOKE = { light: '#77717f', dark: '#4b4652' }

/** Jeton des bonus : cadre doré, fond bleu nuit, et reflet qui les traverse. */
export const ITEM_TOKEN = {
  rimLight: '#ffe58a',
  rim: '#f2b632',
  rimShadow: '#b8741a',
  backLight: '#3b4b8f',
  back: '#2b3772',
  backShadow: '#1e2654',
  shineRim: '#fffbe8',
  shineBack: '#6f82d6',
}

/** Cœur (vie). */
export const HEART = { light: '#ff9a9a', base: '#e8363f', shadow: '#a01c2b' }

/** Botte du bonus de vitesse. */
export const SPEED_BOOT = { light: '#8ff0b8', base: '#2fbf71', shadow: '#1b7a47' }

/** Botte du bonus « kick ». */
export const KICK_BOOT = { light: '#ffc27a', base: '#d9822b', shadow: '#8a4a14' }

/** Centre bleu du bouclier. */
export const SHIELD = { light: '#8fb6ff', base: '#3a7bf0' }

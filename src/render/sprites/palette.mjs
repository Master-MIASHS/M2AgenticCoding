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

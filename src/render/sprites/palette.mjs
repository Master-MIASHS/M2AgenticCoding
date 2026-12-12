/**
 * Palette commune aux sprites (bombe, explosion, bonus, ennemis) : contour quasi
 * noir et couleurs saturées, dans l'esprit du sprite du personnage.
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

/** Yeux et détails sombres des ennemis. */
export const INK = '#1b1626'

/** Blanc des yeux et reflets des ennemis. */
export const SPARKLE = '#fffdf5'

/** Slime : gelée bleu-turquoise, qui se détache de l'herbe. */
export const SLIME = {
  shadow: '#155c8a',
  base: '#2b9fd6',
  light: '#5fd0f2',
  highlight: '#a6f0ff',
  shine: '#ffffff',
}

/** Ghost : drap pâle, légèrement lavande. */
export const GHOST = {
  shadow: '#8e93c9',
  base: '#c9ccf2',
  light: '#e6e8ff',
  highlight: '#f7f8ff',
  shine: '#ffffff',
  blush: '#f2a7c3',
}

/** Tracker : chasseur cramoisi à l'œil unique. */
export const TRACKER = {
  shadow: '#6b1424',
  base: '#b52a3a',
  light: '#e2505a',
  highlight: '#ff8a86',
  shine: '#ffd6d0',
  legs: '#3a1020',
  iris: '#ffc93a',
  alert: '#ff3b2e',
}

/** Bomber : combinaison orange et visière sombre. */
export const BOMBER = {
  shadow: '#8f4210',
  base: '#e07a22',
  light: '#f7a24a',
  highlight: '#ffd08a',
  shine: '#fff0d6',
  boots: '#3b2418',
  visor: '#1d2238',
  visorShine: '#7fd6ff',
}

/** Sprinter : bolide jaune vif zébré d'un éclair orange. */
export const SPRINTER = {
  shadow: '#b9790a',
  base: '#f2c12e',
  light: '#ffe066',
  highlight: '#fff3a6',
  shine: '#ffffff',
  bolt: '#ff7a1a',
  legs: '#6b4a0c',
  trail: '#fff3a6',
}

/** Gardien : armure d'acier, regard lumineux, bouclier frontal. */
export const GARDIEN = {
  shadow: '#3f475c',
  base: '#6c7891',
  light: '#97a3bb',
  highlight: '#c5cee0',
  shine: '#eef2fa',
  boots: '#262b38',
  eyes: '#6ff7ff',
}

/** Nuage clair laissé par un ennemi qui disparaît. */
export const POOF = { light: '#f1eff7', shadow: '#bdb8cc' }

/** Ennemi d'un type encore inconnu du rendu : gris neutre. */
export const UNKNOWN_ENEMY = {
  shadow: '#4a4655',
  base: '#7a7586',
  light: '#a29dad',
  highlight: '#c8c4d1',
  shine: '#f1eff5',
}

/**
 * Ennemi adaptatif (variante `adaptative`) : liseré violet, yeux lumineux magenta,
 * corps teinté de violet. `tint` est la couleur vers laquelle tire tout le corps.
 */
export const ADAPTIVE_ENEMY = {
  tint: '#9b4dff',
  outline: '#6a1fd1',
  eyes: '#ff6bf2',
  glow: '#ffd1fb',
}

/**
 * Ennemi RL (variante `rl`) : antenne et piste de circuit cyan, yeux-diodes cyan,
 * corps teinté de bleu-vert. `tint` est la couleur vers laquelle tire tout le corps.
 */
export const RL_ENEMY = {
  tint: '#1fb8d6',
  stalk: '#2a6f86',
  led: '#5ff8ff',
  ledOff: '#1a8aa3',
  trace: '#0d5e73',
  node: '#9ffcff',
}

/** Herbe du sol, de la touffe la plus sombre à la pointe éclairée. */
export const GRASS = {
  deep: '#4a7a2b',
  dark: '#5b8a35',
  base: '#73a942',
  light: '#86bd4e',
  tip: '#9fd062',
  flower: '#fff3b0',
  flowerCore: '#ffb23f',
}

/** Mur indestructible : bloc de pierre bleue, vu de trois quarts. */
export const STONE_WALL = {
  topLight: '#a9c6ff',
  top: '#7aa3f2',
  topShadow: '#5b84d6',
  frontLight: '#5582d6',
  front: '#3b6bc4',
  frontDark: '#28509b',
  mortar: '#1b3670',
}

/** Caisse destructible : bois clair, planches et renfort sombres. */
export const CRATE = {
  topLight: '#e8b072',
  top: '#d0904f',
  frontLight: '#c98647',
  front: '#b5733a',
  frontDark: '#8a5223',
  brace: '#6e3e18',
  nail: '#f0dcae',
}

/** Point d'apparition : plateforme circulaire lumineuse. */
export const SPAWN_PAD = {
  rim: '#1d6a85',
  ring: '#2b8fb0',
  ringLight: '#58c7e8',
  core: '#c9f5ff',
  glow: '#ffffff',
}

/**
 * Seconde apparence du joueur (`playerAlt.mjs`) : teinte (°), saturation et
 * luminosité minimale de chaque partie recolorée. La luminosité de chaque pixel
 * part de `minValue` et suit celle de la planche d'origine, qui garde son ombrage.
 */
export const PLAYER_ALT = {
  /** Sweat et baskets rouge cerise (bleus sur la planche d'origine). */
  outfit: { hue: 352, saturation: 0.78, minValue: 0.12 },
  /** Cheveux blond platine (bruns à l'origine). */
  hair: { hue: 48, saturation: 0.42, minValue: 0.32 },
  /** Bandeau vert sapin qui ceint la chevelure. */
  band: { hue: 150, saturation: 0.7, minValue: 0.12 },
}

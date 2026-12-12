/**
 * Sprite sheet des bonus : frames de 32 × 32 px, 4 colonnes et 9 lignes.
 *
 * - lignes 0 à 7 : un jeton par bonus (cœur, bombe +1, portée +1, vitesse,
 *   bouclier, kick, wall-pass, bonus inconnu) ; colonne 0 au repos, colonnes 1 à 3
 *   avec un reflet qui traverse le jeton ;
 * - ligne 8 : éclat de disparition, en 4 étapes.
 *
 * Les icônes sont dessinées en texte, un caractère par pixel, pour rester faciles
 * à retoucher ; leur contour est ajouté automatiquement.
 *
 * Disposition lue par src/render/renderers/ItemRenderer.ts : à garder synchronisée.
 */
import { assembleSheet, drawOver, outline, paint, paintPattern, setPixel } from './draw.mjs'
import { ITEM_ICON_ORDER } from './itemIcons.mjs'
import {
  BOMB_BODY,
  CRATE,
  FIRE,
  FUSE,
  GHOST,
  HEART,
  ITEM_TOKEN,
  KICK_BOOT,
  METAL,
  OUTLINE,
  SHIELD,
  SPEED_BOOT,
} from './palette.mjs'
import { createImage } from './png.mjs'

const FRAME_SIZE = 32
const CENTER = (FRAME_SIZE - 1) / 2

/** Jeton : rectangle arrondi, avec un cadre de `rim` pixels. */
const TOKEN = { left: 4, top: 4, right: 27, bottom: 27, radius: 3, rim: 2 }
const TOKEN_INSIDE = {
  left: TOKEN.left + TOKEN.rim,
  top: TOKEN.top + TOKEN.rim,
  right: TOKEN.right - TOKEN.rim,
  bottom: TOKEN.bottom - TOKEN.rim,
  radius: TOKEN.radius - 1,
}

/** Position du reflet (valeur de x + y) pour les colonnes 1 à 3. */
const SHINE_DIAGONALS = [20, 31, 42]

const BOMB_LEGEND = {
  N: BOMB_BODY.base,
  n: BOMB_BODY.shadow,
  L: BOMB_BODY.light,
  H: BOMB_BODY.highlight,
  S: BOMB_BODY.shine,
}

/**
 * Icônes, de haut en bas dans la planche : motif et légende des couleurs. `key`
 * est le nom de l'icône ; leur ordre doit être celui de ITEM_ICON_ORDER.
 */
const ICONS = [
  {
    name: 'cœur',
    key: 'heart',
    legend: { R: HEART.base, P: HEART.light, D: HEART.shadow, W: FIRE.white },
    rows: [
      '..RRR...RRR..',
      '.RPWRR.RRRRR.',
      'RPPRRRRRRRRRR',
      'RPRRRRRRRRRRD',
      'RRRRRRRRRRRRD',
      '.RRRRRRRRRRD.',
      '..RRRRRRRRD..',
      '...RRRRRRD...',
      '....RRRRD....',
      '.....RRD.....',
      '......D......',
    ],
  },
  {
    name: 'bombe +1',
    key: 'bombCapacity',
    legend: { ...BOMB_LEGEND, W: FIRE.white, F: FUSE.light, M: METAL.base },
    rows: [
      '...........W..',
      '...........W..',
      '.........WWWWW',
      '......F....W..',
      '....MMF....W..',
      '..LNNNN.......',
      '.LHLNNNn......',
      'LHSHNNNNn.....',
      'LHHNNNNNn.....',
      'NLNNNNNNn.....',
      'NNNNNNNnn.....',
      'NNNNNNnnn.....',
      '.NNNNnnn......',
      '..nnnnn.......',
    ],
  },
  {
    name: 'portée +1',
    key: 'bombRange',
    legend: { W: FIRE.white, Y: FIRE.yellow, O: FIRE.orange, r: FIRE.red },
    rows: [
      '......O.......',
      '.....OO.......',
      '.....OOO......',
      '....OOYO..O...',
      '...OOYYOO.OO..',
      '...OYYYYOOOO..',
      '..OOYYWYYOOO..',
      '..OYYWWWYYOO..',
      '.OOYYWWWYYOOr.',
      '.OYYWWWWWYYOr.',
      '.rOYYWWWYYOOr.',
      '.rOOYYYYYOOr..',
      '..rrOOOOOOrr..',
      '....rrrrrr....',
    ],
  },
  {
    name: 'vitesse',
    key: 'speed',
    legend: {
      B: SPEED_BOOT.base,
      b: SPEED_BOOT.shadow,
      L: SPEED_BOOT.light,
      W: FIRE.white,
      g: METAL.light,
      s: METAL.base,
    },
    rows: [
      'WWW...bBBBb...',
      '.gWWW.bBLBb...',
      'WWWWWgbBLBb...',
      '.ggWWgbBLBb...',
      '..WWWgbBLBb...',
      '...gggbBBBbb..',
      '......bBBBBBbb',
      '......bBBLLBBb',
      '......bBBBBBBb',
      '......WWWWWWWW',
      '......ssssssss',
    ],
  },
  {
    name: 'bouclier',
    key: 'shield',
    legend: { g: METAL.light, m: METAL.base, W: FIRE.white, b: SHIELD.base, L: SHIELD.light },
    rows: [
      '.gggggggggg.',
      'gWWggggggggm',
      'gWbbbbbbbbgm',
      'ggbLbbbbbbgm',
      'ggbbbbbbbbgm',
      'ggbbbbbbbbmm',
      '.gbbbbbbbbm.',
      '.ggbbbbbbmm.',
      '..gbbbbbbm..',
      '...gbbbbm...',
      '....gbbm....',
      '.....mm.....',
    ],
  },
  {
    name: 'kick',
    key: 'kick',
    legend: {
      ...BOMB_LEGEND,
      B: KICK_BOOT.base,
      b: KICK_BOOT.shadow,
      L: KICK_BOOT.light,
      W: FIRE.white,
      s: METAL.base,
    },
    rows: [
      'bBBb..........',
      'bBLb..........',
      'bBLb..........',
      'bBBb..........',
      'bBBBbb...LNN..',
      'bBBBBBb.LSNNn.',
      'bBBLLBBbLNNNn.',
      'bBBBBBBbNNNnn.',
      'WWWWWWWW.Nnn..',
      'ssssssss......',
    ],
  },
  {
    // Une flèche traverse une caisse sans la casser : en traversée, elle devient
    // pâle comme un fantôme, qui passe lui aussi à travers les caisses.
    name: 'wall-pass',
    key: 'wallPass',
    legend: {
      T: CRATE.top,
      C: CRATE.front,
      c: CRATE.frontDark,
      b: CRATE.brace,
      W: FIRE.white,
      G: GHOST.light,
      g: GHOST.shadow,
    },
    rows: [
      '...TTTTTTTT...',
      '...CCCCCCbc...',
      'WW.CCCCCbCcW..',
      '...CCCCbCCcWW.',
      'WWWGGGGGGGGWWW',
      'gggGGGGGGGGggW',
      '...CCbCCCCcWW.',
      'WW.CbCCCCCcW..',
      '...bCCCCCCc...',
      '...cccccccc...',
    ],
  },
  {
    name: 'bonus inconnu',
    key: 'unknown',
    legend: { Y: FIRE.yellow, O: FIRE.orange },
    rows: [
      '..YYYYYY..',
      '.YYYYYYYY.',
      '.YY....YYO',
      '..O....YYO',
      '......YYO.',
      '.....YYO..',
      '....YYO...',
      '....YYO...',
      '.....O....',
      '..........',
      '....YY....',
      '....YYO...',
      '.....O....',
    ],
  },
]

function isInRoundedRect(x, y, rect) {
  if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
    return false
  }
  const nearestX = Math.min(Math.max(x, rect.left + rect.radius), rect.right - rect.radius)
  const nearestY = Math.min(Math.max(y, rect.top + rect.radius), rect.bottom - rect.radius)
  return (x - nearestX) ** 2 + (y - nearestY) ** 2 <= rect.radius ** 2 + 0.5
}

/** Partie du jeton sous le pixel (x, y) : cadre, fond, ou undefined hors du jeton. */
function tokenPart(x, y) {
  if (!isInRoundedRect(x, y, TOKEN)) {
    return undefined
  }
  return isInRoundedRect(x, y, TOKEN_INSIDE) ? 'back' : 'rim'
}

/** Couleur du jeton : éclairé en haut à gauche, dans l'ombre en bas à droite. */
function tokenColor(x, y) {
  const part = tokenPart(x, y)
  const diagonal = x - CENTER + (y - CENTER)
  if (part === 'rim') {
    if (diagonal < -6) return ITEM_TOKEN.rimLight
    if (diagonal > 6) return ITEM_TOKEN.rimShadow
    return ITEM_TOKEN.rim
  }
  if (part === 'back') {
    if (diagonal < -10) return ITEM_TOKEN.backLight
    if (diagonal > 10) return ITEM_TOKEN.backShadow
    return ITEM_TOKEN.back
  }
  return undefined
}

/** Calque de l'icône, centrée sur le jeton et entourée de son contour. */
function drawIcon(icon) {
  const layer = createImage(FRAME_SIZE, FRAME_SIZE)
  const width = Math.max(...icon.rows.map((row) => row.length))
  const height = icon.rows.length
  const left = Math.round(CENTER - (width - 1) / 2)
  const top = Math.round(CENTER - (height - 1) / 2)
  paintPattern(layer, icon.rows, icon.legend, left, top)
  outline(layer, OUTLINE)
  return layer
}

function drawToken(iconLayer, shineDiagonal) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  paint(frame, tokenColor)
  outline(frame, OUTLINE)

  if (shineDiagonal !== undefined) {
    // Reflet de deux pixels de large, que l'icône masque en passant dessus.
    paint(frame, (x, y) => {
      const onShine = x + y === shineDiagonal || x + y === shineDiagonal + 1
      const part = onShine ? tokenPart(x, y) : undefined
      if (part === 'rim') return ITEM_TOKEN.shineRim
      if (part === 'back') return ITEM_TOKEN.shineBack
      return undefined
    })
  }

  drawOver(frame, iconLayer)
  return frame
}

/** Éclat de disparition : une étoile qui s'éteint et des étincelles qui s'écartent. */
function drawVanish(step) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  const starArm = [3, 2, 0, 0][step]
  const sparkColors = [FIRE.white, FIRE.yellow, FIRE.orange, FIRE.red]
  const middle = Math.round(CENTER)

  for (let distance = -starArm; distance <= starArm; distance += 1) {
    const color = Math.abs(distance) <= 1 ? FIRE.white : FIRE.yellow
    setPixel(frame, middle + distance, middle, color)
    setPixel(frame, middle, middle + distance, color)
  }

  const radius = [0, 6, 9, 11][step]
  if (radius > 0) {
    for (let index = 0; index < 8; index += 1) {
      const angle = (index * Math.PI) / 4
      const x = Math.round(middle + Math.cos(angle) * radius)
      const y = Math.round(middle + Math.sin(angle) * radius)
      setPixel(frame, x, y, sparkColors[step])
      if (step === 1) {
        // Petites croix au début, simples points ensuite.
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          setPixel(frame, x + dx, y + dy, FIRE.yellow)
        }
      }
    }
  }
  return frame
}

/** Dessine la sprite sheet complète des bonus. */
export function drawItemSheet() {
  const order = ICONS.map((icon) => icon.key)
  if (order.join() !== ITEM_ICON_ORDER.join()) {
    throw new Error(`Icônes dans l'ordre ${order.join(', ')} au lieu de ITEM_ICON_ORDER (itemIcons.mjs)`)
  }
  const tokens = ICONS.map((icon) => {
    const iconLayer = drawIcon(icon)
    return [undefined, ...SHINE_DIAGONALS].map((diagonal) => drawToken(iconLayer, diagonal))
  })
  const vanish = [0, 1, 2, 3].map(drawVanish)
  return assembleSheet([...tokens, vanish])
}

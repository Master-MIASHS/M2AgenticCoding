/**
 * Sprite sheet de la bombe : frames de 32 × 32 px, 9 colonnes et 2 lignes.
 *
 * - colonne 0 : bombe au repos, mèche entière et éteinte ;
 * - colonnes 1 à 8 : 4 longueurs de mèche, de la plus longue à la plus courte,
 *   chacune avec 2 variantes d'étincelle qui alternent pour la faire scintiller ;
 * - ligne 0 : corps normal ; ligne 1 : corps chauffé, pour le clignotement.
 *
 * Disposition lue par src/render/renderers/BombRenderer.ts : à garder synchronisée.
 */
import { assembleSheet, outline, paint, setPixel } from './draw.mjs'
import { BOMB_BODY, BOMB_BODY_HOT, FIRE, FUSE, METAL, OUTLINE } from './palette.mjs'
import { createImage } from './png.mjs'

const FRAME_SIZE = 32

/** Corps sphérique : centre et rayon, en pixels. */
const BODY = { x: 16, y: 20, radius: 10 }

/** Lumière venant d'en haut à gauche, légèrement de face. */
const LIGHT = normalize({ x: -0.55, y: -0.65, z: 0.52 })

/** Culot métallique, par ligne (de haut en bas) : [y, x de début, x de fin, couleur]. */
const COLLAR = [
  [8, 15, 19, METAL.light],
  [9, 15, 19, METAL.base],
  [10, 15, 19, METAL.shadow],
]

/** Mèche, du pied (au-dessus du culot) jusqu'à la pointe. */
const FUSE_PATH = [
  [17, 7],
  [17, 6],
  [18, 5],
  [19, 4],
  [20, 4],
  [21, 3],
  [22, 3],
  [23, 2],
]

/** Longueurs de mèche affichées au fil de la combustion. */
const FUSE_LENGTHS = [8, 6, 4, 2]

/** Deux étincelles qui alternent : [décalage x, décalage y, couleur] depuis la pointe. */
const SPARKS = [
  [
    [0, 0, FIRE.white],
    [-1, 0, FIRE.yellow],
    [1, 0, FIRE.yellow],
    [0, -1, FIRE.yellow],
    [0, 1, FIRE.yellow],
    [-2, 0, FIRE.orange],
    [2, 0, FIRE.orange],
    [0, -2, FIRE.orange],
    [0, 2, FIRE.orange],
  ],
  [
    [0, 0, FIRE.white],
    [-1, -1, FIRE.yellow],
    [1, -1, FIRE.yellow],
    [-1, 1, FIRE.yellow],
    [1, 1, FIRE.yellow],
    [-1, 0, FIRE.orange],
    [1, 0, FIRE.orange],
    [0, -1, FIRE.orange],
    [0, 1, FIRE.orange],
    [-2, -2, FIRE.red],
    [2, -2, FIRE.red],
    [-2, 2, FIRE.red],
    [2, 2, FIRE.red],
  ],
]

function normalize(vector) {
  const length = Math.hypot(vector.x, vector.y, vector.z)
  return { x: vector.x / length, y: vector.y / length, z: vector.z / length }
}

/** Couleur du corps au pixel (x, y) : ombrage par bandes d'une sphère éclairée. */
function bodyColor(body, x, y) {
  const nx = (x + 0.5 - BODY.x) / BODY.radius
  const ny = (y + 0.5 - BODY.y) / BODY.radius
  const squared = nx * nx + ny * ny
  if (squared > 1) {
    return undefined
  }
  const nz = Math.sqrt(1 - squared)
  const light = nx * LIGHT.x + ny * LIGHT.y + nz * LIGHT.z
  if (light > 0.95) return body.shine
  if (light > 0.72) return body.highlight
  if (light > 0.42) return body.light
  if (light > 0.05) return body.base
  // Reflet de contre-jour en bas à droite : détache la silhouette du contour.
  if (squared > 0.7 && nx + ny > 0.9) return body.base
  return body.shadow
}

function collarColor(x, y) {
  const line = COLLAR.find(([row, from, to]) => row === y && x >= from && x <= to)
  return line?.[3]
}

function drawFrame(body, fuseLength, spark) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  paint(frame, (x, y) => collarColor(x, y) ?? bodyColor(body, x, y))
  FUSE_PATH.slice(0, fuseLength).forEach(([x, y], index) => {
    setPixel(frame, x, y, index % 2 === 0 ? FUSE.light : FUSE.shadow)
  })
  outline(frame, OUTLINE)

  if (spark) {
    const [tipX, tipY] = FUSE_PATH[fuseLength - 1]
    for (const [dx, dy, color] of spark) {
      setPixel(frame, tipX + dx, tipY + dy, color)
    }
  }
  return frame
}

/** Dessine la sprite sheet complète de la bombe. */
export function drawBombSheet() {
  const rows = [BOMB_BODY, BOMB_BODY_HOT].map((body) => [
    drawFrame(body, FUSE_PATH.length, undefined),
    ...FUSE_LENGTHS.flatMap((length) => SPARKS.map((spark) => drawFrame(body, length, spark))),
  ])
  return assembleSheet(rows)
}

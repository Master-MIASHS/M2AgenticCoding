/**
 * Sprite sheet de l'explosion en croix : frames de 32 × 32 px, 6 colonnes et 3 lignes.
 *
 * - lignes : centre, branche, extrémité. Branche et extrémité sont dessinées vers
 *   la droite ; le renderer les fait pivoter pour les autres directions ;
 * - colonnes : naissance, pleine intensité (2 variantes qui alternent pour le
 *   scintillement), puis 3 étapes de dissipation, jusqu'à la fumée.
 *
 * Toutes les flammes suivent le même profil, dont l'ondulation se répète
 * exactement sur une case : les segments se raccordent quelle que soit leur
 * rotation.
 *
 * Disposition lue par src/render/renderers/ExplosionRenderer.ts : à garder synchronisée.
 */
import { assembleSheet, outline, paint } from './draw.mjs'
import { FIRE, SMOKE } from './palette.mjs'
import { createImage } from './png.mjs'

const FRAME_SIZE = 32
const MIDDLE = FRAME_SIZE / 2

/** Abscisse à partir de laquelle l'extrémité se referme en arrondi. */
const END_TIP_X = 22

/** Limites des bandes de couleur, du cœur vers le bord, en part de la demi-épaisseur. */
const BANDS = [0.2, 0.48, 0.76, 1]

/**
 * Phases, de la naissance à la fumée :
 * - radius : demi-épaisseur de la flamme, en pixels ;
 * - wave et shift : amplitude et décalage de l'ondulation des bords ;
 * - colors : une couleur par bande, du cœur vers le bord ;
 * - outline : couleur du contour, absente pour la fumée ;
 * - dither : part de pixels retirés par la trame, pour la fumée qui s'estompe.
 */
const PHASES = [
  {
    radius: 4,
    wave: 0.5,
    shift: 0,
    colors: [FIRE.white, FIRE.white, FIRE.yellow, FIRE.orange],
    outline: FIRE.red,
  },
  {
    radius: 8,
    wave: 1,
    shift: 0,
    colors: [FIRE.white, FIRE.yellow, FIRE.orange, FIRE.red],
    outline: FIRE.outline,
  },
  {
    radius: 8,
    wave: 1,
    shift: Math.PI,
    colors: [FIRE.white, FIRE.yellow, FIRE.orange, FIRE.red],
    outline: FIRE.outline,
  },
  {
    radius: 6.5,
    wave: 0.8,
    shift: Math.PI / 2,
    colors: [FIRE.yellow, FIRE.orange, FIRE.red, FIRE.ember],
    outline: FIRE.outline,
  },
  {
    radius: 4,
    wave: 0.6,
    shift: Math.PI * 1.5,
    colors: [FIRE.orange, FIRE.red, FIRE.ember, FIRE.ember],
    outline: FIRE.outline,
  },
  {
    radius: 4.5,
    wave: 0.6,
    shift: Math.PI / 4,
    colors: [SMOKE.light, SMOKE.light, SMOKE.dark, SMOKE.dark],
    dither: 0.5,
  },
]

/** Matrice de Bayer 4 × 4 : ordre dans lequel la trame retire les pixels. */
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
]

/**
 * Demi-épaisseur de la flamme le long de son axe : deux ondulations par case,
 * atténuées par `waveScale`.
 */
function halfWidth(phase, along, waveScale = 1) {
  const wave = waveScale * phase.wave * Math.sin((4 * Math.PI * along) / FRAME_SIZE + phase.shift)
  return phase.radius + wave
}

/** Branche horizontale : distance à l'axe, rapportée à la demi-épaisseur locale. */
function armDistance(phase, x, y) {
  return Math.abs(y - MIDDLE) / halfWidth(phase, x)
}

/**
 * Extrémité : la branche s'amincit et son ondulation s'éteint, puis elle se
 * referme en arrondi, vers la droite.
 */
function endDistance(phase, x, y) {
  const progress = Math.min(x, END_TIP_X) / END_TIP_X
  const width = halfWidth(phase, x, 1 - progress) * (1 - 0.35 * progress)
  if (x <= END_TIP_X) {
    return Math.abs(y - MIDDLE) / width
  }
  return Math.hypot(x - END_TIP_X, y - MIDDLE) / width
}

/** Centre : croix des deux axes, renflée au milieu. */
function centerDistance(phase, x, y) {
  const core = Math.hypot(x - MIDDLE, y - MIDDLE) / (phase.radius * 1.7)
  return Math.min(armDistance(phase, x, y), armDistance(phase, y, x), core)
}

function flameColor(phase, distance, x, y) {
  const band = BANDS.findIndex((limit) => distance <= limit)
  if (band === -1) {
    return undefined
  }
  if (phase.dither && BAYER[y % 4][x % 4] < phase.dither * 16) {
    return undefined
  }
  return phase.colors[band]
}

function drawFrame(distanceAt, phase) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  // Distances mesurées au centre de chaque pixel.
  paint(frame, (x, y) => flameColor(phase, distanceAt(phase, x + 0.5, y + 0.5), x, y))
  if (phase.outline) {
    outline(frame, phase.outline)
  }
  return frame
}

/** Dessine la sprite sheet complète de l'explosion. */
export function drawExplosionSheet() {
  const segments = [centerDistance, armDistance, endDistance]
  return assembleSheet(segments.map((distanceAt) => PHASES.map((phase) => drawFrame(distanceAt, phase))))
}

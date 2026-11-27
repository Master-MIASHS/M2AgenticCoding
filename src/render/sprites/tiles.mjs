/**
 * Sprite sheet des cases de la carte : frames de 32 × 32 px, 9 colonnes et 8 lignes.
 *
 * - ligne 0 : sol en herbe, 4 variantes (colonnes 0 à 3), puis le même sol assombri
 *   en haut par l'ombre d'un bloc posé juste au-dessus (colonne 4) ;
 * - lignes 1 à 3 : mur indestructible dont on voit la face avant (pas de mur juste
 *   en dessous), une ligne par variante. Colonne = 4 s'il y a un mur au-dessus
 *   + 2 s'il y en a un à gauche + 1 s'il y en a un à droite ;
 * - lignes 4 et 5 : dessus de mur, quand un mur continue juste en dessous ; ligne 4
 *   sans mur au-dessus, ligne 5 avec. Colonne = 3 × bord gauche + bord droit, où
 *   chaque bord vaut 0 (pas de mur), 1 (mur dont on voit la face avant) ou
 *   2 (dessus de mur) ;
 * - ligne 6 : caisse destructible posée sur l'herbe (colonne 0), puis 4 étapes de
 *   bris (colonnes 1 à 4), dessinées sur fond transparent pour passer par-dessus le sol ;
 * - ligne 7 : point d'apparition, plateforme lumineuse en 2 frames (colonnes 0 et 1).
 *
 * Toutes les cases sont opaques, sauf les étapes de bris. Disposition lue par
 * src/render/renderers/mapTiles.ts : à garder synchronisée.
 */
import { assembleSheet, drawOver, outline, paint, setPixel } from './draw.mjs'
import { CRATE, GRASS, OUTLINE, POOF, SPAWN_PAD, STONE_WALL } from './palette.mjs'
import { createImage } from './png.mjs'

const FRAME_SIZE = 32

/** Hauteur de la face supérieure d'un bloc vu de trois quarts. */
const WALL_TOP_HEIGHT = 10

function pixelOffset(image, x, y) {
  return (y * image.width + x) * 4
}

/** Bruit déterministe : même case, même variante, mêmes pixels à chaque génération. */
function noise(x, y, seed) {
  let value = (x * 374761393 + y * 668265263 + seed * 2147483647) >>> 0
  value = Math.imul(value ^ (value >>> 13), 1274126177) >>> 0
  return (value ^ (value >>> 16)) >>> 0
}

function fillRect(frame, left, top, width, height, color) {
  for (let y = top; y < top + height; y += 1) {
    for (let x = left; x < left + width; x += 1) {
      setPixel(frame, x, y, color)
    }
  }
}

function inEllipse(ellipse, x, y) {
  const nx = (x + 0.5 - ellipse.cx) / ellipse.rx
  const ny = (y + 0.5 - ellipse.cy) / ellipse.ry
  return nx * nx + ny * ny <= 1
}

/** Recopie les pixels opaques d'une zone de `source` dans `target`, décalés de (dx, dy). */
function copyRegion(source, target, region, dx, dy) {
  for (let y = region.top; y < region.top + region.height; y += 1) {
    for (let x = region.left; x < region.left + region.width; x += 1) {
      const offset = pixelOffset(source, x, y)
      const tx = x + dx
      const ty = y + dy
      if (source.pixels[offset + 3] > 0 && tx >= 0 && ty >= 0 && tx < target.width && ty < target.height) {
        target.pixels.set(source.pixels.subarray(offset, offset + 4), pixelOffset(target, tx, ty))
      }
    }
  }
}

// ── Sol en herbe ────────────────────────────────────────────────────────────

/** Touffes d'herbe de chaque variante : position du pied de la touffe. */
const TUFTS = [
  [[7, 9], [22, 6], [15, 21], [27, 26]],
  [[5, 24], [19, 12], [26, 19], [10, 4]],
  [[13, 8], [24, 27], [4, 16], [20, 20]],
  [[9, 13], [25, 9], [16, 27]],
]

/** Fleurs de la dernière variante : centre de chaque fleur. */
const FLOWERS = [[6, 25], [21, 18]]

function grassColor(x, y, variant) {
  // Bord droit et bas un peu plus sombres : la grille reste lisible sans traits.
  if (x === FRAME_SIZE - 1 || y === FRAME_SIZE - 1) {
    return GRASS.dark
  }
  const value = noise(x, y, variant + 1) % 29
  if (value === 0) return GRASS.light
  if (value === 1) return GRASS.dark
  return GRASS.base
}

function drawTuft(frame, footX, footY) {
  setPixel(frame, footX, footY, GRASS.deep)
  setPixel(frame, footX - 1, footY - 1, GRASS.dark)
  setPixel(frame, footX + 1, footY - 1, GRASS.dark)
  setPixel(frame, footX - 1, footY - 2, GRASS.tip)
  setPixel(frame, footX + 1, footY - 2, GRASS.light)
  setPixel(frame, footX, footY - 1, GRASS.light)
}

function drawFlower(frame, x, y) {
  setPixel(frame, x, y, GRASS.flowerCore)
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    setPixel(frame, x + dx, y + dy, GRASS.flower)
  }
  setPixel(frame, x, y + 2, GRASS.deep)
}

function drawGrass(variant, { shadowed = false } = {}) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  paint(frame, (x, y) => grassColor(x, y, variant))
  for (const [x, y] of TUFTS[variant]) {
    drawTuft(frame, x, y)
  }
  if (variant === 3) {
    for (const [x, y] of FLOWERS) {
      drawFlower(frame, x, y)
    }
  }
  if (shadowed) {
    // Ombre portée par un bloc posé sur la case du dessus.
    paint(frame, (x, y) => {
      if (y <= 2) return GRASS.deep
      if (y <= 5) return noise(x, y, 9) % 3 === 0 ? GRASS.deep : GRASS.dark
      return undefined
    })
  }
  return frame
}

// ── Mur indestructible : bloc de pierre bleue ───────────────────────────────
//
// Les murs voisins se raccordent. Un mur qui a un autre mur juste en dessous ne
// montre que son dessus, qui se prolonge dans la case du dessous : une colonne de
// murs forme une bande continue, comme une rangée. Les bords éclairés (haut,
// gauche) et ombrés (droite) du dessus ne sont tracés que là où le mur s'arrête,
// pour que les angles se rejoignent sans trait.

/** Ce qui borde un dessus de mur à gauche ou à droite (colonne de la ligne 4 ou 5). */
const WALL_SIDES = ['open', 'front', 'top']

/**
 * Première ligne où tracer le bord du dessus, selon ce qui le borde : rien (bord
 * entier), la face avant d'un mur voisin (sous son propre dessus), ou le dessus
 * d'un mur voisin (pas de bord, les deux dessus se rejoignent).
 */
const EDGE_FROM = { open: 0, front: WALL_TOP_HEIGHT, top: Infinity }

/**
 * Dessus de pierre, éclairé par le haut à gauche, fait de dalles posées dans le
 * sens du mur : `isJoint(x, y)` dit où passent les joints entre deux dalles.
 */
function stoneTopColor(x, y, { topEdge, leftFrom, rightFrom, isJoint }) {
  if ((y === 0 && topEdge) || (x === 0 && y >= leftFrom)) return STONE_WALL.topLight
  if (x === FRAME_SIZE - 1 && y >= rightFrom) return STONE_WALL.topShadow
  if (isJoint(x, y)) return STONE_WALL.topShadow
  const grain = noise(x, y, 41) % 23
  if (grain === 0) return STONE_WALL.topLight
  if (grain === 1) return STONE_WALL.topShadow
  return STONE_WALL.top
}

/** Joint du dessus d'un mur à face avant : une seule dalle par case, jointe à celle de la case voisine. */
function isBandJoint(x) {
  return x === FRAME_SIZE - 1
}

/** Rangées de pierres de la face avant : [première ligne, dernière ligne, joints verticaux]. */
const BRICK_ROWS = [
  [WALL_TOP_HEIGHT, 16, [15]],
  [18, 23, [7, 23]],
  [25, 30, [15]],
]

function wallColor(x, y, { up, left, right }) {
  if (y < WALL_TOP_HEIGHT) {
    // Face supérieure : son bord bas marque l'arête avec la face avant.
    if (y === WALL_TOP_HEIGHT - 1) return STONE_WALL.topShadow
    return stoneTopColor(x, y, {
      topEdge: !up,
      leftFrom: left ? EDGE_FROM.top : EDGE_FROM.open,
      rightFrom: right ? EDGE_FROM.top : EDGE_FROM.open,
      isJoint: isBandJoint,
    })
  }
  if (y === FRAME_SIZE - 1 || x === FRAME_SIZE - 1) return STONE_WALL.mortar
  if (y === 17 || y === 24) return STONE_WALL.mortar

  const row = BRICK_ROWS.find(([top, bottom]) => y >= top && y <= bottom)
  if (row && row[2].includes(x)) return STONE_WALL.mortar
  if (row && y === row[0]) return STONE_WALL.frontLight
  if (x === 0 || (row && row[2].includes(x - 1))) return STONE_WALL.frontLight
  if (row && (y === row[1] || row[2].includes(x + 1))) return STONE_WALL.frontDark
  return STONE_WALL.front
}

/** Fissure de la variante 1 : points successifs, de haut en bas. */
const CRACK = [[21, 11], [21, 12], [22, 13], [22, 14], [21, 15], [21, 16], [20, 19], [21, 20], [21, 21], [22, 22]]

/** Mur dont on voit la face avant ; `neighbours` dit où il touche un autre mur. */
function drawWall(variant, neighbours) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  paint(frame, (x, y) => wallColor(x, y, neighbours))
  if (variant === 1) {
    for (const [x, y] of CRACK) {
      setPixel(frame, x, y, STONE_WALL.mortar)
    }
  }
  if (variant === 2) {
    // Coin écorné, seulement s'il est à l'air libre, et petit éclat de pierre sur le dessus.
    if (!neighbours.up && !neighbours.left) {
      fillRect(frame, 1, 1, 3, 2, STONE_WALL.topShadow)
      setPixel(frame, 1, 3, STONE_WALL.topShadow)
    }
    setPixel(frame, 20, 4, STONE_WALL.topShadow)
    setPixel(frame, 21, 4, STONE_WALL.topLight)
    setPixel(frame, 9, 27, STONE_WALL.frontLight)
    setPixel(frame, 10, 27, STONE_WALL.frontDark)
  }
  return frame
}

/** Dessus d'un mur qui continue juste en dessous ; `left` et `right` sont des WALL_SIDES. */
function drawWallTop({ up, left, right }) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  // Dalles de 16 px de haut le long de la colonne ; à côté du dessus d'un mur à
  // face avant, un joint vertical le sépare des dalles de ce mur.
  const isJoint = (x, y) =>
    y === 15 || y === FRAME_SIZE - 1 || (x === FRAME_SIZE - 1 && right === 'front' && y < WALL_TOP_HEIGHT)
  paint(frame, (x, y) =>
    stoneTopColor(x, y, { topEdge: !up, leftFrom: EDGE_FROM[left], rightFrom: EDGE_FROM[right], isJoint }),
  )
  return frame
}

/** Ligne de murs à face avant d'une variante : les 8 combinaisons de voisins haut, gauche, droite. */
function wallRow(variant) {
  return [0, 1, 2, 3, 4, 5, 6, 7].map((mask) =>
    drawWall(variant, { up: (mask & 4) !== 0, left: (mask & 2) !== 0, right: (mask & 1) !== 0 }),
  )
}

/** Ligne de dessus de mur : les 9 combinaisons de bords gauche et droit. */
function wallTopRow(up) {
  return WALL_SIDES.flatMap((left) => WALL_SIDES.map((right) => drawWallTop({ up, left, right })))
}

// ── Caisse destructible ─────────────────────────────────────────────────────

const CRATE_BOX = { left: 3, right: 28, top: 3, topFaceBottom: 8, bottom: 29 }

function crateColor(x, y) {
  const box = CRATE_BOX
  if (x < box.left || x > box.right || y < box.top || y > box.bottom) {
    return undefined
  }
  if (y <= box.topFaceBottom) {
    if (y === box.top) return CRATE.topLight
    if (y === box.topFaceBottom) return CRATE.frontDark
    return y === 6 ? CRATE.front : CRATE.top
  }
  if (x === box.left) return CRATE.frontLight
  if (x === box.right) return CRATE.frontDark
  if (y === 15 || y === 22) return CRATE.frontDark
  if (y === 16 || y === 23) return CRATE.frontLight
  return CRATE.front
}

/** Caisse seule, sur fond transparent, avec son renfort en diagonale et son contour. */
function drawCrateLayer() {
  const layer = createImage(FRAME_SIZE, FRAME_SIZE)
  paint(layer, crateColor)
  // Renfort en diagonale, de bas en haut.
  for (let step = 0; step <= 16; step += 1) {
    const x = 6 + Math.round((step * 19) / 16)
    const y = 27 - step
    setPixel(layer, x, y, CRATE.brace)
    setPixel(layer, x + 1, y, CRATE.brace)
  }
  for (const [x, y] of [[5, 11], [26, 11], [5, 27], [26, 27]]) {
    setPixel(layer, x, y, CRATE.nail)
  }
  outline(layer, OUTLINE)
  return layer
}

function drawCrate() {
  const frame = drawGrass(0)
  drawOver(frame, drawCrateLayer())
  return frame
}

/** Fissures de la première étape du bris. */
const CRATE_CRACKS = [[15, 4], [15, 5], [16, 6], [15, 10], [16, 11], [16, 12], [15, 13], [15, 14], [16, 17], [17, 18], [16, 19]]

/** Morceaux projetés à la troisième étape : [x, y, largeur, hauteur]. */
const SPLINTERS = [[3, 6, 4, 2], [24, 4, 4, 2], [1, 18, 3, 2], [27, 17, 4, 2], [6, 27, 4, 2], [22, 28, 4, 2]]

function drawPuff(frame, cx, cy, radius) {
  paint(frame, (x, y) =>
    inEllipse({ cx, cy, rx: radius, ry: radius }, x, y)
      ? y + 0.5 < cy
        ? POOF.light
        : POOF.shadow
      : undefined,
  )
}

/** Étape `step` du bris d'une caisse, sur fond transparent. */
function drawCrateBreaking(step) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  const crate = drawCrateLayer()

  if (step === 0) {
    // La caisse se fend.
    drawOver(frame, crate)
    for (const [x, y] of CRATE_CRACKS) {
      setPixel(frame, x, y, OUTLINE)
    }
    return frame
  }

  if (step === 1) {
    // Elle éclate en quatre morceaux qui s'écartent.
    const half = FRAME_SIZE / 2
    copyRegion(crate, frame, { left: 0, top: 0, width: half, height: half }, -2, -2)
    copyRegion(crate, frame, { left: half, top: 0, width: half, height: half }, 2, -2)
    copyRegion(crate, frame, { left: 0, top: half, width: half, height: half }, -2, 1)
    copyRegion(crate, frame, { left: half, top: half, width: half, height: half }, 2, 1)
    drawPuff(frame, 16, 17, 4)
    return frame
  }

  if (step === 2) {
    // Éclats de bois projetés et nuage de poussière.
    drawPuff(frame, 13, 18, 5)
    drawPuff(frame, 19, 15, 4)
    const splinters = createImage(FRAME_SIZE, FRAME_SIZE)
    for (const [x, y, width, height] of SPLINTERS) {
      fillRect(splinters, x, y, width, height, CRATE.front)
      setPixel(splinters, x, y, CRATE.topLight)
    }
    outline(splinters, OUTLINE)
    drawOver(frame, splinters)
    return frame
  }

  // Derniers copeaux au sol.
  for (const [x, y] of [[6, 26], [23, 27], [12, 29], [27, 22]]) {
    fillRect(frame, x, y, 2, 1, CRATE.frontDark)
  }
  return frame
}

// ── Point d'apparition ──────────────────────────────────────────────────────

function drawSpawn(step) {
  const frame = drawGrass(2)
  const rim = { cx: 16, cy: 18, rx: 12, ry: 8 }
  const ring = { cx: 16, cy: 18, rx: 11, ry: 7 }
  const inner = { cx: 16, cy: 18, rx: 8.5, ry: 5 }
  const core = { cx: 16, cy: 18, rx: 6, ry: 3.5 }
  paint(frame, (x, y) => {
    if (inEllipse(core, x, y)) return step === 1 ? SPAWN_PAD.glow : SPAWN_PAD.core
    if (inEllipse(inner, x, y)) return SPAWN_PAD.ringLight
    if (inEllipse(ring, x, y)) return y + 0.5 < ring.cy ? SPAWN_PAD.ringLight : SPAWN_PAD.ring
    if (inEllipse(rim, x, y)) return SPAWN_PAD.rim
    return undefined
  })
  if (step === 1) {
    // Lueur qui monte de la plateforme.
    for (const [x, y] of [[16, 6], [10, 9], [22, 9], [13, 4], [19, 3]]) {
      setPixel(frame, x, y, SPAWN_PAD.core)
    }
  }
  return frame
}

/** Dessine la sprite sheet complète des cases de la carte. */
export function drawTileSheet() {
  return assembleSheet([
    [0, 1, 2, 3].map((variant) => drawGrass(variant)).concat(drawGrass(0, { shadowed: true })),
    ...[0, 1, 2].map(wallRow),
    wallTopRow(false),
    wallTopRow(true),
    [drawCrate(), ...[0, 1, 2, 3].map(drawCrateBreaking)],
    [0, 1].map(drawSpawn),
  ])
}

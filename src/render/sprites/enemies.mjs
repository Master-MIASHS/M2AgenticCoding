/**
 * Sprite sheet des ennemis : frames de 32 × 32 px, 8 colonnes et 20 lignes.
 *
 * - lignes 0 à 6 : un type d'ennemi par ligne, dans l'ordre de ENEMY_ORDER, tourné
 *   vers la droite ; le renderer retourne le sprite quand l'ennemi va vers la gauche ;
 * - colonnes 0-1 : attente ; colonnes 2-5 : déplacement ; colonnes 6-7 : action
 *   propre au type (atterrissage du slime, passage dans un mur du ghost, alerte du
 *   tracker, lancer du bomber, sprint du sprinter, garde du gardien) ;
 * - ligne 7 : nuage de disparition, commun à tous les ennemis (colonnes 0 à 4) ;
 * - lignes 8 à 13 : variante adaptative (`variant: 'adaptative'`) des six types de
 *   ENEMY_VARIANT_TYPES, même silhouette, liseré violet et yeux lumineux ;
 * - lignes 14 à 19 : variante RL (`variant: 'rl'`) des mêmes six types, teinte
 *   bleu-vert, yeux-diodes, antenne clignotante et piste de circuit cyan.
 *
 * Disposition lue par src/render/renderers/EnemyRenderer.ts : à garder synchronisée.
 */
import { assembleSheet, isOpaque, outline, paint, setPixel } from './draw.mjs'
import { ENEMY_ORDER, ENEMY_VARIANT_TYPES, ENEMY_VARIANTS } from './enemyRows.mjs'
import {
  ADAPTIVE_ENEMY,
  BOMB_BODY,
  BOMBER,
  FIRE,
  GARDIEN,
  GHOST,
  INK,
  METAL,
  OUTLINE,
  POOF,
  RL_ENEMY,
  SHIELD,
  SLIME,
  SPARKLE,
  SPRINTER,
  TRACKER,
  UNKNOWN_ENEMY,
} from './palette.mjs'
import { createImage } from './png.mjs'

const FRAME_SIZE = 32

/** Dernière ligne de pixels d'un ennemi posé au sol ; le contour passe juste dessous. */
const GROUND = 28

/** Lumière venant d'en haut à gauche, comme pour la bombe. */
const LIGHT = normalize({ x: -0.55, y: -0.65, z: 0.52 })

/** Ordre des lignes de la planche, dans enemyRows.mjs (lu aussi par les tests du renderer). */
export { ENEMY_ORDER, ENEMY_VARIANT_TYPES, ENEMY_VARIANTS }

/** Frames d'une ligne, dans l'ordre des colonnes. */
const POSES = [
  { kind: 'idle', step: 0 },
  { kind: 'idle', step: 1 },
  { kind: 'move', step: 0 },
  { kind: 'move', step: 1 },
  { kind: 'move', step: 2 },
  { kind: 'move', step: 3 },
  { kind: 'action', step: 0 },
  { kind: 'action', step: 1 },
]

function normalize(vector) {
  const length = Math.hypot(vector.x, vector.y, vector.z)
  return { x: vector.x / length, y: vector.y / length, z: vector.z / length }
}

function inEllipse(ellipse, x, y) {
  const nx = (x + 0.5 - ellipse.cx) / ellipse.rx
  const ny = (y + 0.5 - ellipse.cy) / ellipse.ry
  return nx * nx + ny * ny <= 1
}

/** Couleur d'un ellipsoïde éclairé au pixel (x, y), par bandes, comme la bombe. */
function shade(ellipse, colors, x, y) {
  const nx = (x + 0.5 - ellipse.cx) / ellipse.rx
  const ny = (y + 0.5 - ellipse.cy) / ellipse.ry
  const squared = nx * nx + ny * ny
  if (squared > 1) {
    return undefined
  }
  const light = nx * LIGHT.x + ny * LIGHT.y + Math.sqrt(1 - squared) * LIGHT.z
  if (light > 0.95) return colors.shine
  if (light > 0.72) return colors.highlight
  if (light > 0.42) return colors.light
  if (light > 0.05) return colors.base
  return colors.shadow
}

function shadeEllipse(frame, ellipse, colors, keep = () => true) {
  paint(frame, (x, y) => (keep(x, y) ? shade(ellipse, colors, x, y) : undefined))
}

function fillEllipse(frame, ellipse, color) {
  paint(frame, (x, y) => (inEllipse(ellipse, x, y) ? color : undefined))
}

function fillRect(frame, left, top, width, height, color) {
  for (let y = top; y < top + height; y += 1) {
    for (let x = left; x < left + width; x += 1) {
      setPixel(frame, x, y, color)
    }
  }
}

/** Rend un pixel transparent ; les coordonnées hors de l'image sont ignorées. */
function clearPixel(frame, x, y) {
  if (x >= 0 && y >= 0 && x < frame.width && y < frame.height) {
    const offset = (y * frame.width + x) * 4
    frame.pixels.fill(0, offset, offset + 4)
  }
}

/** Œil sombre de 2 px de large, avec un reflet en haut à droite (regard vers la droite). */
function drawEye(frame, x, y, height) {
  fillRect(frame, x, y, 2, height, INK)
  setPixel(frame, x + 1, y, SPARKLE)
}

/** Trait d'un pixel d'épaisseur entre deux points. */
function drawLine(frame, from, to, color, thickness = 1) {
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), 1)
  for (let index = 0; index <= steps; index += 1) {
    const x = Math.round(from.x + ((to.x - from.x) * index) / steps)
    const y = Math.round(from.y + ((to.y - from.y) * index) / steps)
    fillRect(frame, x, y, thickness, thickness, color)
  }
}

// ── Slime : gelée qui avance par petits bonds ───────────────────────────────

const SLIME_BODIES = {
  idle: [
    { cx: 16, cy: 22, rx: 10, ry: 7 },
    { cx: 16, cy: 22.5, rx: 10.5, ry: 6.5 },
  ],
  move: [
    { cx: 16, cy: 24.5, rx: 12, ry: 4.5 }, // s'écrase pour prendre son élan
    { cx: 16, cy: 20, rx: 8, ry: 9 }, // s'étire en décollant
    { cx: 16, cy: 15, rx: 9, ry: 8 }, // en l'air
    { cx: 16, cy: 19.5, rx: 9.5, ry: 8 }, // retombe
  ],
  action: [
    { cx: 16, cy: 25, rx: 13, ry: 4 }, // s'étale à l'atterrissage
    { cx: 16, cy: 23, rx: 11, ry: 6 }, // rebondit
  ],
}

function drawSlime(pose) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  const body = SLIME_BODIES[pose.kind][pose.step]
  shadeEllipse(frame, body, SLIME, (x, y) => y <= GROUND)

  // Reflet de gelée en haut à gauche.
  const shineX = Math.round(body.cx - body.rx * 0.55)
  const shineY = Math.round(body.cy - body.ry * 0.5)
  setPixel(frame, shineX, shineY, SLIME.shine)
  setPixel(frame, shineX + 1, shineY - 1, SLIME.shine)

  const eyeHeight = body.ry >= 6 ? 3 : 2
  const eyeX = Math.round(body.cx + body.rx * 0.15)
  const eyeY = Math.round(body.cy - body.ry * 0.3) - 1
  drawEye(frame, eyeX, eyeY, eyeHeight)
  drawEye(frame, eyeX + 4, eyeY, eyeHeight)
  setPixel(frame, eyeX + 2, eyeY + eyeHeight + 1, INK)
  setPixel(frame, eyeX + 3, eyeY + eyeHeight + 1, INK)

  outline(frame, OUTLINE)
  return frame
}

// ── Ghost : drap flottant au bord ondulé ────────────────────────────────────

function ghostShape(pose) {
  const bob = pose.kind === 'move' ? [0, -1, 0, 1][pose.step] : [0, -1][pose.step]
  const lean = pose.kind === 'move' ? 1 : 0
  return {
    head: { cx: 15.5 + lean, cy: 13 + bob, rx: 9, ry: 9 },
    bottom: 25 + bob,
    phase: (pose.step * Math.PI) / 2,
  }
}

function inGhost(shape, x, y) {
  if (inEllipse(shape.head, x, y)) {
    return true
  }
  const left = shape.head.cx - shape.head.rx
  const right = shape.head.cx + shape.head.rx
  if (x + 0.5 < left || x + 0.5 > right || y < shape.head.cy) {
    return false
  }
  const wave = Math.round(1.5 * Math.sin(((x - left) / 6) * 2 * Math.PI + shape.phase))
  return y <= shape.bottom + wave
}

function drawGhost(pose) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  const shape = ghostShape(pose)
  const { head } = shape
  const lighting = { cx: head.cx, cy: head.cy + 4, rx: head.rx + 0.5, ry: 13 }
  paint(frame, (x, y) =>
    inGhost(shape, x, y) ? (shade(lighting, GHOST, x, y) ?? GHOST.shadow) : undefined,
  )

  const eyeX = Math.round(head.cx + 1)
  const eyeY = Math.round(head.cy - 2)
  drawEye(frame, eyeX, eyeY, 4)
  drawEye(frame, eyeX + 4, eyeY, 4)
  fillRect(frame, eyeX + 2, eyeY + 5, 2, 2, INK)
  setPixel(frame, eyeX - 1, eyeY + 4, GHOST.blush)
  setPixel(frame, eyeX + 6, eyeY + 4, GHOST.blush)
  outline(frame, OUTLINE)

  if (pose.kind === 'action') {
    // Passage dans un mur : le bas du drap se dissout en trame.
    for (let y = Math.round(head.cy) + 2; y < FRAME_SIZE; y += 1) {
      for (let x = 0; x < FRAME_SIZE; x += 1) {
        if ((x + y + pose.step) % 2 === 0) {
          clearPixel(frame, x, y)
        }
      }
    }
  }
  return frame
}

// ── Tracker : chasseur cramoisi à l'œil unique, sur quatre pattes ───────────

function drawTracker(pose) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  const bob = pose.kind === 'move' ? [0, -1, 0, -1][pose.step] : 0
  const body = { cx: 15, cy: 17 + bob, rx: 9, ry: 8 }

  // Pattes écartées : en mouvement, une patte sur deux avance pendant que l'autre recule.
  const hips = body.cy + 4
  ;[-5, -2, 2, 5].forEach((dx, index) => {
    const swing = pose.kind === 'move' ? ((index + pose.step) % 2 === 0 ? 2 : -1) : 0
    const knee = { x: body.cx + dx * 1.6, y: hips + 2 }
    drawLine(frame, { x: body.cx + dx, y: hips }, knee, TRACKER.legs)
    drawLine(frame, knee, { x: body.cx + dx * 1.6 + swing, y: GROUND }, TRACKER.legs)
  })

  shadeEllipse(frame, body, TRACKER)
  // Deux cornes sur le dos.
  setPixel(frame, Math.round(body.cx - 4), Math.round(body.cy - body.ry), TRACKER.shadow)
  setPixel(frame, Math.round(body.cx - 1), Math.round(body.cy - body.ry) - 1, TRACKER.shadow)

  const alert = pose.kind === 'action'
  const eye = { cx: body.cx + 3.5, cy: body.cy - 1, rx: 4.5, ry: 4.5 }
  fillEllipse(frame, eye, SPARKLE)
  const iris = { cx: eye.cx + 1.5, cy: eye.cy, rx: 2.5, ry: 3 }
  fillEllipse(frame, iris, alert ? TRACKER.alert : TRACKER.iris)
  fillRect(frame, Math.round(iris.cx), Math.round(iris.cy - 1.5), 1, 3, INK)
  if (pose.kind === 'idle' && pose.step === 1) {
    // Paupière à demi fermée.
    paint(frame, (x, y) => (inEllipse(eye, x, y) && y < eye.cy - 0.5 ? TRACKER.base : undefined))
  }
  outline(frame, OUTLINE)

  if (alert) {
    // « ! » au-dessus de la tête : il a repéré quelqu'un.
    const top = pose.step === 0 ? 1 : 0
    fillRect(frame, Math.round(body.cx), top, 2, 4, TRACKER.iris)
    fillRect(frame, Math.round(body.cx), top + 5, 2, 1, TRACKER.iris)
  }
  return frame
}

// ── Bomber : combinaison orange, visière, et bombe à lancer ─────────────────

function drawBomber(pose) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  const bob = pose.kind === 'move' ? [0, -1, 0, -1][pose.step] : [0, -1][pose.step] ?? 0
  const body = { cx: 15, cy: 18 + bob, rx: 8, ry: 9.5 }

  // Bottes : en mouvement, elles avancent l'une après l'autre.
  const stride = pose.kind === 'move' ? [[2, -1], [0, 0], [-1, 2], [0, 0]][pose.step] : [0, 0]
  fillEllipse(frame, { cx: body.cx - 4 + stride[0], cy: GROUND - 0.5, rx: 2.5, ry: 1.6 }, BOMBER.boots)
  fillEllipse(frame, { cx: body.cx + 3 + stride[1], cy: GROUND - 0.5, rx: 2.5, ry: 1.6 }, BOMBER.boots)

  shadeEllipse(frame, body, BOMBER)

  // Mains : sur les côtés, levées au-dessus de la tête pour lancer.
  const hands =
    pose.kind === 'action'
      ? pose.step === 0
        ? [{ x: body.cx - 4, y: body.cy - 10 }, { x: body.cx + 5, y: body.cy - 10 }]
        : [{ x: body.cx - 7, y: body.cy + 1 }, { x: body.cx + 10, y: body.cy - 3 }]
      : [
          { x: body.cx - 8, y: body.cy + 4 + (pose.kind === 'move' ? stride[1] : 0) },
          { x: body.cx + 7, y: body.cy + 5 + (pose.kind === 'move' ? stride[0] : 0) },
        ]
  for (const hand of hands) {
    // Gants blancs, comme un personnage de dessin animé.
    fillEllipse(frame, { cx: hand.x + 0.5, cy: hand.y + 0.5, rx: 1.8, ry: 1.8 }, SPARKLE)
  }

  // Visière sombre qui barre le visage, avec un reflet.
  paint(frame, (x, y) =>
    inEllipse(body, x, y) && y >= body.cy - 4 && y <= body.cy - 2 && x >= body.cx - 1
      ? BOMBER.visor
      : undefined,
  )
  setPixel(frame, Math.round(body.cx + 3), Math.round(body.cy - 4), BOMBER.visorShine)
  setPixel(frame, Math.round(body.cx + 4), Math.round(body.cy - 4), BOMBER.visorShine)
  // Petite mèche sur le crâne.
  setPixel(frame, Math.round(body.cx - 1), Math.round(body.cy - body.ry) - 1, BOMBER.boots)
  setPixel(frame, Math.round(body.cx), Math.round(body.cy - body.ry) - 2, BOMBER.boots)

  if (pose.kind === 'action' && pose.step === 0) {
    // Bombe brandie au-dessus de la tête, mèche allumée.
    const bomb = { cx: body.cx + 0.5, cy: body.cy - 13, rx: 3.5, ry: 3.5 }
    shadeEllipse(frame, bomb, BOMB_BODY)
  }
  outline(frame, OUTLINE)

  if (pose.kind === 'action') {
    if (pose.step === 0) {
      const tip = { x: Math.round(body.cx + 2), y: Math.round(body.cy - 17) }
      setPixel(frame, tip.x, tip.y, FIRE.white)
      setPixel(frame, tip.x + 1, tip.y, FIRE.yellow)
      setPixel(frame, tip.x, tip.y - 1, FIRE.yellow)
    } else {
      // Traits de mouvement : la bombe vient de partir vers l'avant.
      fillRect(frame, 27, Math.round(body.cy - 7), 3, 1, SPARKLE)
      fillRect(frame, 28, Math.round(body.cy - 4), 3, 1, SPARKLE)
      fillRect(frame, 27, Math.round(body.cy - 1), 2, 1, SPARKLE)
    }
  }
  return frame
}

// ── Sprinter : bolide jaune aux oreilles rabattues ──────────────────────────

function drawSprinter(pose) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  const dash = pose.kind === 'action'
  const bob = pose.kind === 'move' ? [0, -1, 0, -1][pose.step] : [0, -1][pose.step]
  const body = dash
    ? { cx: 18, cy: 20 + (pose.step === 0 ? 0 : -1), rx: 11, ry: 6 }
    : { cx: 15, cy: 20 + bob, rx: 9, ry: 7 }

  // Oreilles couchées vers l'arrière, plus plaquées quand il sprinte.
  const flap = pose.kind === 'move' ? [0, 1, 0, -1][pose.step] : 0
  const earBase = { x: body.cx - 2, y: body.cy - body.ry + 2 }
  const earTips = dash
    ? [{ x: earBase.x - 11, y: earBase.y - 2 }, { x: earBase.x - 9, y: earBase.y - 4 }]
    : [
        { x: earBase.x - 8, y: earBase.y - 7 + flap },
        { x: earBase.x - 5, y: earBase.y - 9 - flap },
      ]
  drawLine(frame, earBase, earTips[0], SPRINTER.base, 2)
  drawLine(frame, { x: earBase.x + 2, y: earBase.y }, earTips[1], SPRINTER.light, 2)

  // Pattes : deux petits pieds au repos, une roue floue en mouvement.
  if (pose.kind === 'idle') {
    fillRect(frame, body.cx - 5, GROUND - 1, 3, 2, SPRINTER.legs)
    fillRect(frame, body.cx + 2, GROUND - 1, 3, 2, SPRINTER.legs)
  } else {
    const hub = { x: body.cx - 1, y: GROUND - 2 }
    const start = dash ? pose.step * 2 : pose.step
    for (let index = 0; index < 6; index += 1) {
      const angle = ((start + index * 2) * Math.PI) / 6
      const x = Math.round(hub.x + Math.cos(angle) * 4)
      const y = Math.min(GROUND, Math.round(hub.y + Math.sin(angle) * 2))
      fillRect(frame, x, y, 2, 1, index % 2 === 0 ? SPRINTER.legs : SPRINTER.shadow)
    }
  }

  shadeEllipse(frame, body, SPRINTER)

  // Éclair sur le flanc.
  const bolt = { x: Math.round(body.cx - 3), y: Math.round(body.cy - 2) }
  ;[[0, 0], [1, 0], [1, 1], [0, 2], [1, 2], [2, 2], [1, 3], [1, 4]].forEach(([dx, dy]) =>
    setPixel(frame, bolt.x + dx, bolt.y + dy, SPRINTER.bolt),
  )

  // Œil plissé et sourcil froncé : il ne pense qu'à foncer.
  const eye = { x: Math.round(body.cx + body.rx * 0.45), y: Math.round(body.cy - 3) }
  fillRect(frame, eye.x, eye.y, 3, 2, SPARKLE)
  fillRect(frame, eye.x + 2, eye.y, 1, 2, INK)
  drawLine(frame, { x: eye.x - 1, y: eye.y - 2 }, { x: eye.x + 3, y: eye.y - 1 }, INK)
  outline(frame, OUTLINE)

  if (dash) {
    // Traînée de vitesse derrière lui.
    const shift = pose.step
    fillRect(frame, 0 + shift, Math.round(body.cy - 3), 5, 1, SPRINTER.trail)
    fillRect(frame, 2 - shift, Math.round(body.cy), 4, 1, SPRINTER.trail)
    fillRect(frame, 1 + shift, Math.round(body.cy + 3), 3, 1, SPRINTER.trail)
  }
  return frame
}

// ── Gardien : armure d'acier et grand bouclier frontal ──────────────────────

function drawShield(frame, center) {
  const rim = { cx: center.x, cy: center.y, rx: 5, ry: 8.5 }
  const inside = { cx: center.x, cy: center.y, rx: 3.5, ry: 7 }
  paint(frame, (x, y) => {
    if (inEllipse(inside, x, y)) {
      return x + y < center.x + center.y - 3 ? SHIELD.light : SHIELD.base
    }
    if (inEllipse(rim, x, y)) {
      if (x + y < center.x + center.y - 4) return METAL.light
      return x + y > center.x + center.y + 6 ? METAL.shadow : METAL.base
    }
    return undefined
  })
  // Emblème : une petite croix claire.
  const middle = { x: Math.round(center.x - 0.5), y: Math.round(center.y - 0.5) }
  fillRect(frame, middle.x, middle.y - 2, 1, 5, SPARKLE)
  fillRect(frame, middle.x - 1, middle.y - 1, 3, 1, SPARKLE)
}

function drawGardien(pose) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  const bob = pose.kind === 'move' ? [0, -1, 0, -1][pose.step] : [0, -1][pose.step]
  const body = { cx: 13, cy: 17 + bob, rx: 8, ry: 10 }

  const stride = pose.kind === 'move' ? [[2, -1], [0, 0], [-1, 2], [0, 0]][pose.step] : [0, 0]
  fillRect(frame, body.cx - 6 + stride[0], GROUND - 1, 4, 2, GARDIEN.boots)
  fillRect(frame, body.cx + 1 + stride[1], GROUND - 1, 4, 2, GARDIEN.boots)

  shadeEllipse(frame, body, GARDIEN)
  // Cimier du casque.
  shadeEllipse(frame, { cx: body.cx, cy: body.cy - body.ry, rx: 2, ry: 2.5 }, GARDIEN)
  // Ceinture de l'armure.
  paint(frame, (x, y) =>
    inEllipse(body, x, y) && y === Math.round(body.cy + 3) ? GARDIEN.shadow : undefined,
  )
  // Fente du heaume, d'où brille son regard.
  const slit = { x: Math.round(body.cx + 1), y: Math.round(body.cy - 4) }
  fillRect(frame, slit.x, slit.y, 6, 1, INK)
  setPixel(frame, slit.x + 2, slit.y, GARDIEN.eyes)
  setPixel(frame, slit.x + 4, slit.y, GARDIEN.eyes)

  // En garde, le bouclier avance et se lève.
  const guard = pose.kind === 'action' ? { dx: 1, dy: -1 } : { dx: 0, dy: 0 }
  const shieldCenter = { x: 22 + guard.dx, y: body.cy + 1 + guard.dy }
  drawShield(frame, shieldCenter)
  outline(frame, OUTLINE)

  if (pose.kind === 'action') {
    // Éclat sur le bord du bouclier.
    const glint = { x: Math.round(shieldCenter.x + 3), y: Math.round(shieldCenter.y - 8) }
    const arm = pose.step === 0 ? 2 : 1
    for (let distance = -arm; distance <= arm; distance += 1) {
      setPixel(frame, glint.x + distance, glint.y, SPARKLE)
      setPixel(frame, glint.x, glint.y + distance, SPARKLE)
    }
  }
  return frame
}

// ── Type inconnu : boule grise marquée d'un « ? » ───────────────────────────

const QUESTION_MARK = ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..']

function drawUnknown(pose) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  const bob = pose.kind === 'move' ? [0, -1, 0, -1][pose.step] : [0, -1][pose.step % 2]
  const body = { cx: 16, cy: 20 + bob, rx: 9, ry: 8 }
  shadeEllipse(frame, body, UNKNOWN_ENEMY, (x, y) => y <= GROUND)
  QUESTION_MARK.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx += 1) {
      if (row[dx] === '#') {
        setPixel(frame, Math.round(body.cx - 2) + dx, Math.round(body.cy - 4) + dy, SPARKLE)
      }
    }
  })
  outline(frame, OUTLINE)
  return frame
}

// ── Nuage de disparition, commun à tous les ennemis ─────────────────────────

/** Bouffées de fumée de chaque étape : [x, y, rayon]. */
const POOF_PUFFS = [
  [],
  [[12, 19, 5], [20, 18, 5], [16, 14, 5]],
  [[10, 19, 6], [22, 18, 6], [16, 12, 6], [16, 22, 5]],
  [[7, 19, 4], [25, 17, 4], [15, 8, 4], [18, 25, 3]],
  [],
]

function drawPoof(step) {
  const frame = createImage(FRAME_SIZE, FRAME_SIZE)
  if (step === 0) {
    // Éclair blanc à la disparition.
    fillEllipse(frame, { cx: 16, cy: 18, rx: 7, ry: 7 }, FIRE.yellow)
    fillEllipse(frame, { cx: 16, cy: 18, rx: 5, ry: 5 }, SPARKLE)
    return frame
  }
  if (step === 4) {
    // Derniers filets de fumée.
    for (const [x, y] of [[6, 16], [24, 14], [15, 6], [19, 26]]) {
      fillRect(frame, x, y, 2, 1, POOF.shadow)
    }
    return frame
  }

  const puffs = POOF_PUFFS[step]
  paint(frame, (x, y) => {
    for (const [cx, cy, radius] of puffs) {
      if (inEllipse({ cx, cy, rx: radius, ry: radius }, x, y)) {
        return y + 0.5 < cy ? POOF.light : POOF.shadow
      }
    }
    return undefined
  })
  if (step === 3) {
    // Les bouffées se dissipent : trame clairsemée.
    for (let y = 0; y < FRAME_SIZE; y += 1) {
      for (let x = 0; x < FRAME_SIZE; x += 1) {
        if ((x + 2 * y) % 3 === 0) {
          clearPixel(frame, x, y)
        }
      }
    }
    return frame
  }
  outline(frame, OUTLINE)
  return frame
}

const DRAWERS = {
  slime: drawSlime,
  ghost: drawGhost,
  tracker: drawTracker,
  bomber: drawBomber,
  sprinter: drawSprinter,
  gardien: drawGardien,
  unknown: drawUnknown,
}

// ── Variantes adaptative et RL : même silhouette, autre habillage ───────────

function rgbOf(color) {
  const value = Number.parseInt(color.slice(1), 16)
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff]
}

function hexOf([red, green, blue]) {
  return `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

/** Couleur opaque du pixel (x, y), ou undefined s'il est transparent ou hors de l'image. */
function colorAt(frame, x, y) {
  if (!isOpaque(frame, x, y)) {
    return undefined
  }
  const offset = (y * frame.width + x) * 4
  return hexOf([frame.pixels[offset], frame.pixels[offset + 1], frame.pixels[offset + 2]])
}

/** Mélange `amount` (0 à 1) de `target` dans `color`, arrondi au niveau entier. */
function blend(color, target, amount) {
  const from = rgbOf(color)
  const to = rgbOf(target)
  return hexOf(from.map((channel, index) => Math.round(channel + (to[index] - channel) * amount)))
}

/** Repeint chaque pixel opaque avec `recolor(couleur, x, y)`. */
function recolorOpaque(frame, recolor) {
  paint(frame, (x, y) => {
    const color = colorAt(frame, x, y)
    return color === undefined ? undefined : recolor(color, x, y)
  })
}

/** Part de la teinte de variante mélangée au corps. */
const VARIANT_TINT_AMOUNT = 0.35

/**
 * Adaptatif : il observe le joueur. Liseré violet à la place du contour noir, yeux
 * (et toute l'encre du visage) magenta lumineux, reflets rosés, corps teinté de violet.
 */
function dressAdaptive(frame) {
  recolorOpaque(frame, (color) => {
    if (color === OUTLINE) return ADAPTIVE_ENEMY.outline
    if (color === INK) return ADAPTIVE_ENEMY.eyes
    if (color === SPARKLE) return ADAPTIVE_ENEMY.glow
    return blend(color, ADAPTIVE_ENEMY.tint, VARIANT_TINT_AMOUNT)
  })
  return frame
}

/**
 * Haut de la silhouette : première ligne qui compte au moins 4 pixels opaques
 * contigus, pour ignorer les détails fins (mèche, « ! » du tracker, pointes).
 */
function silhouetteTop(frame) {
  for (let y = 0; y < frame.height; y += 1) {
    let run = 0
    for (let x = 0; x < frame.width; x += 1) {
      run = isOpaque(frame, x, y) ? run + 1 : 0
      if (run >= 4) {
        let end = x
        while (isOpaque(frame, end + 1, y)) end += 1
        let start = x
        while (isOpaque(frame, start - 1, y)) start -= 1
        return { x: Math.round((start + end) / 2), y }
      }
    }
  }
  return { x: frame.width / 2, y: frame.height / 2 }
}

/**
 * RL : piloté par une politique entraînée. Corps teinté de bleu-vert, yeux-diodes
 * cyan, une piste de circuit qui traverse le corps et une antenne dont la diode
 * clignote d'une frame à l'autre.
 */
function dressRl(frame, pose) {
  const top = silhouetteTop(frame)
  recolorOpaque(frame, (color) => {
    if (color === OUTLINE) return OUTLINE
    if (color === INK) return RL_ENEMY.led
    return blend(color, RL_ENEMY.tint, VARIANT_TINT_AMOUNT)
  })

  // Piste de circuit : une ligne horizontale sous les yeux, ponctuée de nœuds
  // clairs, peinte seulement à l'intérieur du corps (jamais sur le contour).
  let bottom = top.y
  for (let y = frame.height - 1; y > top.y; y -= 1) {
    if ([...Array(frame.width).keys()].some((x) => isOpaque(frame, x, y))) {
      bottom = y
      break
    }
  }
  const traceY = top.y + Math.round((bottom - top.y) * 0.62)
  const inside = (x) => {
    const color = colorAt(frame, x, traceY)
    return color !== undefined && color !== OUTLINE && color !== RL_ENEMY.led
  }
  const traced = []
  for (let x = 1; x < frame.width - 1; x += 1) {
    if (inside(x) && inside(x - 1) && inside(x + 1)) {
      traced.push(x)
    }
  }
  traced.forEach((x, index) => {
    setPixel(frame, x, traceY, index % 3 === 0 ? RL_ENEMY.node : RL_ENEMY.trace)
  })

  // Antenne plantée sur le haut de la silhouette, diode au bout.
  const blinkOn = pose.step % 2 === 0
  // Diode à 5 px au-dessus de la silhouette, ramenée dans l'image (ghost) au prix
  // d'une tige plus courte.
  const bulb = { x: top.x, y: Math.max(1, top.y - 5) }
  fillRect(frame, top.x, bulb.y + 2, 1, top.y - bulb.y - 2, RL_ENEMY.stalk)
  for (const [dx, dy] of [[-1, 0], [2, 0], [-1, 1], [2, 1], [0, -1], [1, -1]]) {
    if (!isOpaque(frame, bulb.x + dx, bulb.y + dy)) {
      setPixel(frame, bulb.x + dx, bulb.y + dy, OUTLINE)
    }
  }
  fillRect(frame, bulb.x, bulb.y, 2, 2, blinkOn ? RL_ENEMY.led : RL_ENEMY.ledOff)
  if (blinkOn) {
    setPixel(frame, bulb.x, bulb.y, SPARKLE)
  }
  return frame
}

const DRESSERS = {
  adaptative: dressAdaptive,
  rl: dressRl,
}

/** Dessine la sprite sheet complète des ennemis. */
export function drawEnemySheet() {
  const rows = ENEMY_ORDER.map((type) => POSES.map((pose) => DRAWERS[type](pose)))
  rows.push([0, 1, 2, 3, 4].map(drawPoof))
  for (const variant of ENEMY_VARIANTS) {
    for (const type of ENEMY_VARIANT_TYPES) {
      rows.push(POSES.map((pose) => DRESSERS[variant](DRAWERS[type](pose), pose)))
    }
  }
  return assembleSheet(rows)
}

/**
 * Seconde apparence du joueur (`player-character-alt.png`), dérivée de la planche
 * d'origine `player-character.png` (4 × 4 : directions × attente/marche) : même
 * gabarit, pixel pour pixel, donc mêmes découpes et mêmes décalages dans le
 * `PlayerRenderer`. Seules les couleurs et la coiffure changent :
 *
 * - le sweat et les baskets bleus deviennent rouge cerise ;
 * - les cheveux bruns deviennent blond platine ;
 * - un bandeau vert sapin ceint la chevelure, à mi-hauteur.
 *
 * Chaque pixel est classé d'après sa teinte, sa saturation et sa luminosité ;
 * l'ombrage d'origine est conservé (la luminosité est reprise), si bien que les
 * plis du sweat et les mèches restent lisibles. Déterministe : aucun aléatoire.
 */
import { createImage } from './png.mjs'
import { PLAYER_ALT } from './palette.mjs'

const FRAME_COLUMNS = 4
const FRAME_ROWS = 4
/** Haut et bas du bandeau, en part de la hauteur de la chevelure depuis son sommet. */
const BAND = { top: 0.36, bottom: 0.47 }
/**
 * Une ligne ne compte dans la hauteur de la chevelure qu'avec au moins ce nombre
 * de pixels de cheveux opaques : les franges anticrénelées d'une frame voisine
 * fausseraient sinon le sommet.
 */
const MIN_HAIR_PIXELS_PER_ROW = 8

function toHsv(r, g, b) {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  let hue = 0
  if (delta > 0) {
    if (max === r) hue = ((g - b) / delta) % 6
    else if (max === g) hue = (b - r) / delta + 2
    else hue = (r - g) / delta + 4
    hue *= 60
    if (hue < 0) hue += 360
  }
  return { hue, saturation: max === 0 ? 0 : delta / max, value: max / 255 }
}

function fromHsv(hue, saturation, value) {
  const chroma = value * saturation
  const sector = hue / 60
  const second = chroma * (1 - Math.abs((sector % 2) - 1))
  const [r, g, b] =
    sector < 1 ? [chroma, second, 0]
    : sector < 2 ? [second, chroma, 0]
    : sector < 3 ? [0, chroma, second]
    : sector < 4 ? [0, second, chroma]
    : sector < 5 ? [second, 0, chroma]
    : [chroma, 0, second]
  const offset = value - chroma
  return [r, g, b].map((channel) => Math.round(Math.min(1, Math.max(0, channel + offset)) * 255))
}

/** Sweat et baskets : bleus francs, assez clairs pour ne pas être le pantalon. */
function isOutfit({ hue, saturation, value }) {
  return hue >= 195 && hue <= 255 && saturation >= 0.45 && value >= 0.3
}

/** Cheveux : bruns, plus sombres que la peau (qui est claire, au-dessus de 0,8). */
function isHair({ hue, saturation, value }) {
  return (hue <= 45 || hue >= 345) && saturation >= 0.3 && value >= 0.15 && value < 0.78
}

/** Couleur d'un pixel recoloré, en gardant l'ombrage d'origine (`value`). */
function shade(tone, value, gain) {
  return fromHsv(tone.hue, tone.saturation, Math.min(1, tone.minValue + value * gain))
}

function frameBounds(source, column, row) {
  return {
    left: Math.round((column * source.width) / FRAME_COLUMNS),
    top: Math.round((row * source.height) / FRAME_ROWS),
    right: Math.round(((column + 1) * source.width) / FRAME_COLUMNS),
    bottom: Math.round(((row + 1) * source.height) / FRAME_ROWS),
  }
}

/** Haut et bas de la chevelure d'une frame, en lignes de l'image. */
function hairExtent(source, bounds) {
  let top = Number.POSITIVE_INFINITY
  let bottom = Number.NEGATIVE_INFINITY
  for (let y = bounds.top; y < bounds.bottom; y += 1) {
    let count = 0
    for (let x = bounds.left; x < bounds.right; x += 1) {
      const offset = (y * source.width + x) * 4
      if (source.pixels[offset + 3] < 128) continue
      const hsv = toHsv(source.pixels[offset], source.pixels[offset + 1], source.pixels[offset + 2])
      if (isHair(hsv)) count += 1
    }
    if (count < MIN_HAIR_PIXELS_PER_ROW) continue
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  return { top, bottom }
}

/** Dessine la planche alternative à partir de la planche d'origine décodée. */
export function drawPlayerAltSheet(source) {
  const sheet = createImage(source.width, source.height)
  sheet.pixels.set(source.pixels)

  for (let row = 0; row < FRAME_ROWS; row += 1) {
    for (let column = 0; column < FRAME_COLUMNS; column += 1) {
      const bounds = frameBounds(source, column, row)
      const hair = hairExtent(source, bounds)
      const hairHeight = Math.max(1, hair.bottom - hair.top)
      const bandTop = hair.top + hairHeight * BAND.top
      const bandBottom = hair.top + hairHeight * BAND.bottom

      for (let y = bounds.top; y < bounds.bottom; y += 1) {
        for (let x = bounds.left; x < bounds.right; x += 1) {
          const offset = (y * source.width + x) * 4
          if (source.pixels[offset + 3] === 0) continue
          const hsv = toHsv(source.pixels[offset], source.pixels[offset + 1], source.pixels[offset + 2])

          let color
          if (isOutfit(hsv)) {
            color = shade(PLAYER_ALT.outfit, hsv.value, 0.85)
          } else if (isHair(hsv)) {
            const inBand = y >= bandTop && y < bandBottom
            color = inBand ? shade(PLAYER_ALT.band, hsv.value, 1.1) : shade(PLAYER_ALT.hair, hsv.value, 1.1)
          }
          if (color) sheet.pixels.set(color, offset)
        }
      }
    }
  }

  return sheet
}

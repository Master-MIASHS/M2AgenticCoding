/**
 * Primitives de dessin pixel art du générateur de sprites. Les couleurs sont des
 * chaînes hexadécimales `#rrggbb` (voir palette.mjs) ; un pixel non peint reste
 * transparent.
 */
import { createImage } from './png.mjs'

function pixelOffset(image, x, y) {
  return (y * image.width + x) * 4
}

function parseColor(color) {
  const value = Number.parseInt(color.slice(1), 16)
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff, 0xff]
}

function isInside(image, x, y) {
  return x >= 0 && y >= 0 && x < image.width && y < image.height
}

export function isOpaque(image, x, y) {
  return isInside(image, x, y) && image.pixels[pixelOffset(image, x, y) + 3] > 0
}

/** Peint un pixel ; les coordonnées hors de l'image sont ignorées. */
export function setPixel(image, x, y, color) {
  if (isInside(image, x, y)) {
    image.pixels.set(parseColor(color), pixelOffset(image, x, y))
  }
}

/** Peint chaque pixel pour lequel `colorAt(x, y)` renvoie une couleur. */
export function paint(image, colorAt) {
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const color = colorAt(x, y)
      if (color) {
        setPixel(image, x, y, color)
      }
    }
  }
}

/**
 * Peint un motif dessiné en texte, une chaîne par ligne et un caractère par pixel,
 * à partir du coin (`left`, `top`). `legend` associe un caractère à une couleur ;
 * les caractères absents de la légende, comme « . », restent transparents.
 */
export function paintPattern(image, rows, legend, left, top) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      const color = legend[row[x]]
      if (color) {
        setPixel(image, left + x, top + y, color)
      }
    }
  })
}

/** Recopie sur `target` les pixels opaques de `source`, de même taille. */
export function drawOver(target, source) {
  for (let offset = 0; offset < source.pixels.length; offset += 4) {
    if (source.pixels[offset + 3] > 0) {
      target.pixels.set(source.pixels.subarray(offset, offset + 4), offset)
    }
  }
}

/** Entoure la silhouette d'un contour d'un pixel (voisinage à 4, sans diagonales). */
export function outline(image, color) {
  const border = []
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const touchesShape =
        isOpaque(image, x - 1, y) ||
        isOpaque(image, x + 1, y) ||
        isOpaque(image, x, y - 1) ||
        isOpaque(image, x, y + 1)
      if (touchesShape && !isOpaque(image, x, y)) {
        border.push([x, y])
      }
    }
  }
  for (const [x, y] of border) {
    setPixel(image, x, y, color)
  }
}

/** Assemble des frames de même taille en sprite sheet : un tableau de frames par ligne. */
export function assembleSheet(rows) {
  const { width, height } = rows[0][0]
  const columns = Math.max(...rows.map((row) => row.length))
  const sheet = createImage(columns * width, rows.length * height)
  rows.forEach((row, rowIndex) => {
    row.forEach((frame, columnIndex) => {
      for (let y = 0; y < height; y += 1) {
        const start = pixelOffset(frame, 0, y)
        const line = frame.pixels.subarray(start, start + width * 4)
        sheet.pixels.set(line, pixelOffset(sheet, columnIndex * width, rowIndex * height + y))
      }
    })
  })
  return sheet
}

/**
 * Aperçu agrandi `scale` fois, sans lissage, sur un damier gris qui fait
 * ressortir la transparence, comme dans un logiciel de dessin.
 */
export function preview(image, scale) {
  const result = createImage(image.width * scale, image.height * scale)
  for (let y = 0; y < result.height; y += 1) {
    for (let x = 0; x < result.width; x += 1) {
      const source = pixelOffset(image, Math.floor(x / scale), Math.floor(y / scale))
      const alpha = image.pixels[source + 3] / 255
      const square = Math.floor(x / (scale * 4)) + Math.floor(y / (scale * 4))
      const checker = square % 2 === 0 ? 0x6e : 0x80
      const target = pixelOffset(result, x, y)
      for (let channel = 0; channel < 3; channel += 1) {
        result.pixels[target + channel] = Math.round(
          image.pixels[source + channel] * alpha + checker * (1 - alpha),
        )
      }
      result.pixels[target + 3] = 0xff
    }
  }
  return result
}

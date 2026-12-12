/**
 * Encodeur et décodeur PNG minimaux pour le générateur de sprites : images RGBA
 * 8 bits, sans entrelacement. Aucune dépendance, seulement le zlib natif de Node.
 */
import { deflateSync, inflateSync } from 'node:zlib'

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let crc = index
  for (let bit = 0; bit < 8; bit += 1) {
    crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
  }
  return crc >>> 0
})

function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const bytes = Buffer.alloc(typeAndData.length + 8)
  bytes.writeUInt32BE(data.length, 0)
  typeAndData.copy(bytes, 4)
  bytes.writeUInt32BE(crc32(typeAndData), typeAndData.length + 4)
  return bytes
}

/** Crée une image RGBA entièrement transparente de `width` × `height` pixels. */
export function createImage(width, height) {
  return { width, height, pixels: new Uint8Array(width * height * 4) }
}

/** Encode au format PNG une image créée par createImage(). */
export function encodePng(image) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(image.width, 0)
  header.writeUInt32BE(image.height, 4)
  header[8] = 8 // 8 bits par canal
  header[9] = 6 // RGBA ; octets 10 à 12 à 0 : deflate, filtrage standard, sans entrelacement

  const rowLength = image.width * 4
  const scanlines = Buffer.alloc((rowLength + 1) * image.height)
  for (let y = 0; y < image.height; y += 1) {
    // Chaque ligne commence par son type de filtre, ici 0 (aucun).
    const row = image.pixels.subarray(y * rowLength, (y + 1) * rowLength)
    scanlines.set(row, y * (rowLength + 1) + 1)
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(scanlines, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function paeth(left, up, upLeft) {
  const estimate = left + up - upLeft
  const toLeft = Math.abs(estimate - left)
  const toUp = Math.abs(estimate - up)
  const toUpLeft = Math.abs(estimate - upLeft)
  if (toLeft <= toUp && toLeft <= toUpLeft) return left
  return toUp <= toUpLeft ? up : upLeft
}

/**
 * Décode un PNG RGBA 8 bits sans entrelacement (le format d'encodePng et de
 * `player-character.png`) en image au format de createImage(). Sert à dériver une
 * planche d'une autre, comme la seconde apparence du joueur.
 */
export function decodePng(bytes) {
  if (!PNG_SIGNATURE.equals(bytes.subarray(0, 8))) {
    throw new Error('decodePng : signature PNG absente')
  }

  let width = 0
  let height = 0
  const idat = []
  for (let offset = 8; offset < bytes.length; ) {
    const length = bytes.readUInt32BE(offset)
    const type = bytes.toString('ascii', offset + 4, offset + 8)
    const data = bytes.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) {
        throw new Error('decodePng : seul le RGBA 8 bits sans entrelacement est pris en charge')
      }
    } else if (type === 'IDAT') {
      idat.push(data)
    }
    offset += length + 12
  }

  const scanlines = inflateSync(Buffer.concat(idat))
  const rowLength = width * 4
  const image = createImage(width, height)
  const { pixels } = image
  for (let y = 0; y < height; y += 1) {
    const filter = scanlines[y * (rowLength + 1)]
    const source = y * (rowLength + 1) + 1
    const target = y * rowLength
    for (let x = 0; x < rowLength; x += 1) {
      const left = x >= 4 ? pixels[target + x - 4] : 0
      const up = y > 0 ? pixels[target + x - rowLength] : 0
      const upLeft = x >= 4 && y > 0 ? pixels[target + x - rowLength - 4] : 0
      let predictor = 0
      if (filter === 1) predictor = left
      else if (filter === 2) predictor = up
      else if (filter === 3) predictor = (left + up) >> 1
      else if (filter === 4) predictor = paeth(left, up, upLeft)
      else if (filter !== 0) throw new Error(`decodePng : filtre ${String(filter)} inconnu`)
      pixels[target + x] = (scanlines[source + x] + predictor) & 0xff
    }
  }
  return image
}

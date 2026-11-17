/**
 * Encodeur PNG minimal pour le générateur de sprites : images RGBA 8 bits,
 * sans entrelacement. Aucune dépendance, seulement le zlib natif de Node.
 */
import { deflateSync } from 'node:zlib'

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

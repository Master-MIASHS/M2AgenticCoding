/**
 * Génère les sprite sheets du rendu dans public/assets/.
 *
 *   node src/render/sprites/generate-sprites.mjs            régénère les PNG
 *   node src/render/sprites/generate-sprites.mjs --preview  ajoute des aperçus agrandis
 *
 * Les aperçus (×8, sur damier) sont écrits dans le dossier temporaire du système,
 * jamais dans le dépôt.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { drawBombSheet } from './bomb.mjs'
import { preview } from './draw.mjs'
import { drawEnemySheet } from './enemies.mjs'
import { drawExplosionSheet } from './explosion.mjs'
import { drawItemSheet } from './items.mjs'
import { encodePng } from './png.mjs'
import { drawTileSheet } from './tiles.mjs'

const ASSETS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../public/assets')
const PREVIEW_DIR = join(tmpdir(), 'boom-sprites-preview')
const PREVIEW_SCALE = 8

const SHEETS = [
  { file: 'bomb.png', draw: drawBombSheet },
  { file: 'explosion.png', draw: drawExplosionSheet },
  { file: 'items.png', draw: drawItemSheet },
  { file: 'enemies.png', draw: drawEnemySheet },
  { file: 'tiles.png', draw: drawTileSheet },
]

const withPreview = process.argv.includes('--preview')
if (withPreview) {
  mkdirSync(PREVIEW_DIR, { recursive: true })
}

for (const { file, draw } of SHEETS) {
  const sheet = draw()
  writeFileSync(join(ASSETS_DIR, file), encodePng(sheet))
  console.log(`public/assets/${file} : ${sheet.width} × ${sheet.height} px`)

  if (withPreview) {
    const previewPath = join(PREVIEW_DIR, file)
    writeFileSync(previewPath, encodePng(preview(sheet, PREVIEW_SCALE)))
    console.log(`  aperçu ×${PREVIEW_SCALE} : ${previewPath}`)
  }
}

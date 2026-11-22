/**
 * Génère les effets sonores du rendu dans public/assets/.
 *
 *   node src/render/sounds/generate-sounds.mjs
 *
 * WAV PCM 16 bits, mono, 22050 Hz. Synthèse sans aléatoire : deux exécutions
 * écrivent des fichiers identiques octet pour octet.
 */
import { writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ASSETS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../public/assets')

const SAMPLE_RATE = 22050
const BYTES_PER_SAMPLE = 2
const CHANNELS = 1
const FORMAT_PCM = 1
const WAV_HEADER_SIZE = 44

const PEAK = 0.7
const FADE_SECONDS = 0.005
const TAU = 2 * Math.PI
const GOLDEN = (Math.sqrt(5) - 1) / 2

/** Échantillonne `voice(t)` sur `seconds` secondes. */
function synth(seconds, voice) {
  const samples = new Float64Array(Math.round(seconds * SAMPLE_RATE))
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = voice(i / SAMPLE_RATE)
  }
  return samples
}

/**
 * Oscillateur à fréquence variable. La phase est accumulée échantillon par
 * échantillon : sin(2π·f(t)·t) ferait dériver la hauteur pendant un glissando.
 */
function oscillator(frequencyAt, initialPhase = 0) {
  let phase = initialPhase
  return (t) => {
    const current = phase
    phase += (TAU * frequencyAt(t)) / SAMPLE_RATE
    return current
  }
}

/** Glissement exponentiel de `from` à `to` Hz sur `seconds` : perçu comme régulier. */
function glide(from, to, seconds) {
  return (t) => from * (to / from) ** (t / seconds)
}

function bombPlaced() {
  const seconds = 0.15
  const phaseAt = oscillator(glide(660, 1320, seconds))
  return synth(seconds, (t) => {
    const phase = phaseAt(t)
    return (Math.sin(phase) + 0.2 * Math.sin(2 * phase)) * Math.exp(-t * 12)
  })
}

const BLAST_PARTIALS = 80
const BLAST_LOWEST = 120
const BLAST_SPAN = 60

function explosion() {
  const seconds = 0.9
  const rumblePhase = oscillator((t) => 30 + 70 * Math.exp(-t * 4))

  // Souffle sans générateur aléatoire : des partiels à fréquences inharmoniques
  // (suite du nombre d'or, répartie de 120 Hz à 7,2 kHz) se brouillent en bruit,
  // et les aigus s'éteignent plus vite que les graves.
  const partials = Array.from({ length: BLAST_PARTIALS }, (_, k) => {
    const spread = ((k + 1) * GOLDEN) % 1
    const frequency = BLAST_LOWEST * BLAST_SPAN ** spread
    return {
      phaseAt: oscillator(() => frequency, TAU * ((k * GOLDEN * GOLDEN) % 1)),
      amplitude: 1 / Math.sqrt(frequency / BLAST_LOWEST),
      decay: 4 + 10 * spread,
    }
  })

  return synth(seconds, (t) => {
    const phase = rumblePhase(t)
    const rumble = (Math.sin(phase) + 0.5 * Math.sin(2 * phase)) * Math.exp(-t * 3.5)
    let blast = 0
    for (const { phaseAt, amplitude, decay } of partials) {
      blast += amplitude * Math.sin(phaseAt(t)) * Math.exp(-t * decay)
    }
    return rumble + (0.6 * blast) / Math.sqrt(BLAST_PARTIALS)
  })
}

function playerDeath() {
  const seconds = 0.7
  const pitch = glide(520, 130, seconds)
  const phaseAt = oscillator((t) => pitch(t) * (1 + 0.03 * Math.sin(TAU * 6 * t)))
  return synth(seconds, (t) => {
    const phase = phaseAt(t)
    const tone = Math.sin(phase) + 0.3 * Math.sin(2 * phase) + 0.15 * Math.sin(3 * phase)
    return tone * (1 - (t / seconds) ** 2) * Math.exp(-t * 1.5)
  })
}

/** Adoucit début et fin pour éviter les clics, puis ramène la crête à PEAK. */
function master(samples) {
  const fade = Math.round(FADE_SECONDS * SAMPLE_RATE)
  const faded = samples.map((sample, i) => {
    return sample * Math.min(1, i / fade, (samples.length - 1 - i) / fade)
  })
  const peak = faded.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0)
  return faded.map((sample) => (sample / peak) * PEAK)
}

function encodeWav(samples) {
  const dataSize = samples.length * BYTES_PER_SAMPLE
  const bytes = Buffer.alloc(WAV_HEADER_SIZE + dataSize)
  bytes.write('RIFF', 0, 'ascii')
  bytes.writeUInt32LE(WAV_HEADER_SIZE - 8 + dataSize, 4)
  bytes.write('WAVE', 8, 'ascii')
  bytes.write('fmt ', 12, 'ascii')
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(FORMAT_PCM, 20)
  bytes.writeUInt16LE(CHANNELS, 22)
  bytes.writeUInt32LE(SAMPLE_RATE, 24)
  bytes.writeUInt32LE(SAMPLE_RATE * CHANNELS * BYTES_PER_SAMPLE, 28)
  bytes.writeUInt16LE(CHANNELS * BYTES_PER_SAMPLE, 32)
  bytes.writeUInt16LE(BYTES_PER_SAMPLE * 8, 34)
  bytes.write('data', 36, 'ascii')
  bytes.writeUInt32LE(dataSize, 40)
  samples.forEach((sample, i) => {
    bytes.writeInt16LE(Math.round(sample * 32767), WAV_HEADER_SIZE + i * BYTES_PER_SAMPLE)
  })
  return bytes
}

const SOUNDS = [
  { file: 'sfx-bomb-placed.wav', synthesize: bombPlaced },
  { file: 'sfx-explosion.wav', synthesize: explosion },
  { file: 'sfx-player-death.wav', synthesize: playerDeath },
]

for (const { file, synthesize } of SOUNDS) {
  const samples = master(synthesize())
  const bytes = encodeWav(samples)
  writeFileSync(join(ASSETS_DIR, file), bytes)
  const seconds = (samples.length / SAMPLE_RATE).toFixed(2)
  console.log(`public/assets/${file} : ${seconds} s, ${(bytes.length / 1024).toFixed(1)} Ko`)
}

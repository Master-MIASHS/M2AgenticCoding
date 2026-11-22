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

/**
 * Bruit sans générateur aléatoire : des partiels à fréquences inharmoniques
 * (suite du nombre d'or, répartie en échelle logarithmique de `lowest` à
 * `highest` Hz) se brouillent en souffle. Les aigus s'éteignent plus vite :
 * `decay` va de `decay[0]` pour le plus grave à `decay[1]` pour le plus aigu.
 */
function inharmonicNoise({ count, lowest, highest, decay, offset }) {
  const partials = Array.from({ length: count }, (_, k) => {
    const spread = ((k + offset) * GOLDEN) % 1
    const frequency = lowest * (highest / lowest) ** spread
    return {
      phaseAt: oscillator(() => frequency, TAU * ((k * GOLDEN * GOLDEN) % 1)),
      amplitude: 1 / Math.sqrt(frequency / lowest),
      decay: decay[0] + (decay[1] - decay[0]) * spread,
    }
  })
  return (t) => {
    let sum = 0
    for (const { phaseAt, amplitude, decay: rate } of partials) {
      sum += amplitude * Math.sin(phaseAt(t)) * Math.exp(-t * rate)
    }
    return sum / Math.sqrt(count)
  }
}

function explosion() {
  const seconds = 0.9
  const rumblePhase = oscillator(glide(180, 70, seconds))
  // Un petit haut-parleur ne restitue presque rien sous 150 Hz : c'est le souffle
  // médium qui porte l'explosion, le grondement grave n'est qu'un appui.
  const blast = inharmonicNoise({ count: 80, lowest: 200, highest: 3000, decay: [0.8, 2], offset: 1 })
  const crack = inharmonicNoise({ count: 40, lowest: 1500, highest: 6000, decay: [120, 120], offset: 7 })
  return synth(seconds, (t) => {
    const phase = rumblePhase(t)
    const harmonics = Math.sin(phase) + 0.6 * Math.sin(2 * phase) + 0.4 * Math.sin(3 * phase)
    const rumble = harmonics * Math.exp(-t * 4)
    // Le souffle monte en 30 ms pour laisser le claquement seul au début : leurs
    // crêtes additionnées, ramenées à PEAK, baisseraient le volume de tout le son.
    const swell = Math.min(1, t / 0.03)
    // Le souffle s'éteint lentement : sans cette extinction, il serait coupé net
    // par le fondu final de quelques millisecondes.
    const release = 1 - (t / seconds) ** 3
    return (0.35 * rumble + swell * blast(t) + 1.5 * crack(t)) * release
  })
}

/** Silence avant le ton : une mort arrive en général avec l'explosion qui la cause. */
const DEATH_DELAY = 0.12

function playerDeath() {
  const seconds = 0.7
  const toneSeconds = seconds - DEATH_DELAY
  // 210 Hz avec un vibrato de 3 % : le ton ne descend pas sous 200 Hz environ.
  const pitch = glide(620, 210, toneSeconds)
  const phaseAt = oscillator((t) => pitch(t) * (1 + 0.03 * Math.sin(TAU * 6 * t)))
  const tone = synth(toneSeconds, (t) => {
    const phase = phaseAt(t)
    const harmonics = Math.sin(phase) + 0.3 * Math.sin(2 * phase) + 0.15 * Math.sin(3 * phase)
    const attack = Math.min(1, t / FADE_SECONDS)
    return harmonics * attack * (1 - (t / toneSeconds) ** 2) * Math.exp(-t)
  })
  const samples = new Float64Array(Math.round(seconds * SAMPLE_RATE))
  samples.set(tone, samples.length - tone.length)
  return samples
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

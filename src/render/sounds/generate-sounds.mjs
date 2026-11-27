/**
 * Génère les effets sonores et la musique du rendu dans public/assets/.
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
 * `highest` Hz) se brouillent en souffle. `decay` va de `decay[0]` pour le
 * plus grave à `decay[1]` pour le plus aigu ; l'amplitude décroît en
 * (f / lowest)^-tilt, donc plus `tilt` est grand, plus le souffle est sourd.
 */
function inharmonicNoise({ count, lowest, highest, decay, offset, tilt = 0.5 }) {
  const partials = Array.from({ length: count }, (_, k) => {
    const spread = ((k + offset) * GOLDEN) % 1
    const frequency = lowest * (highest / lowest) ** spread
    return {
      phaseAt: oscillator(() => frequency, TAU * ((k * GOLDEN * GOLDEN) % 1)),
      amplitude: (frequency / lowest) ** -tilt,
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

const EXPLOSION_SECONDS = 1.3
const EXPLOSION_PEAK = 0.9
/** Rebonds de l'écho : départ en secondes, intensité relative au premier impact. */
const EXPLOSION_ECHOES = [
  [0.25, 0.6],
  [0.45, 0.4],
  [0.7, 0.25],
]

/** Premier impact : claquement, boum saturé et grondement médium modulé. */
function explosionImpact() {
  const boomPitch = glide(160, 55, 0.5)
  const boomPhase = oscillator((t) => boomPitch(Math.min(t, 0.5)))
  const crack = inharmonicNoise({ count: 40, lowest: 1500, highest: 6000, decay: [250, 250], offset: 7 })
  // Spectre plat (tilt 0) : avec la pente par défaut, les partiels proches de
  // 120 Hz dominaient et plaçaient un tiers de l'énergie sous 150 Hz.
  const rumble = inharmonicNoise({ count: 80, lowest: 120, highest: 1500, decay: [7, 7], offset: 1, tilt: 0 })
  const tremoloPhase = oscillator(glide(18, 12, EXPLOSION_SECONDS))
  return synth(EXPLOSION_SECONDS, (t) => {
    // Boum et grondement montent en 20 ms pour laisser le claquement seul au début.
    const attack = Math.min(1, t / 0.02)
    // Saturé, le boum gagne des harmoniques impaires qu'un petit haut-parleur restitue,
    // contrairement à sa fondamentale, sous 160 Hz.
    const boom = Math.tanh(4 * Math.sin(boomPhase(t))) * Math.exp(-t * 7)
    const tremolo = 1 - 0.6 * (0.5 + 0.5 * Math.sin(tremoloPhase(t)))
    return 3 * crack(t) + attack * (0.6 * boom + 2.2 * tremolo * rumble(t))
  })
}

/** Ajoute à `samples` une copie retardée, assourdie par un passe-bas à un pôle (~2 kHz). */
function addEcho(samples, source, start, gain) {
  const offset = Math.round(start * SAMPLE_RATE)
  let lowPassed = 0
  for (let i = offset; i < samples.length; i += 1) {
    lowPassed += 0.45 * (source[i - offset] - lowPassed)
    samples[i] += gain * lowPassed
  }
}

const EXPLOSION_RELEASE = 0.35

function explosion() {
  const impact = explosionImpact()
  const samples = Float64Array.from(impact)
  for (const [start, gain] of EXPLOSION_ECHOES) {
    addEcho(samples, impact, start, gain)
  }
  // La saturation est calée sur le niveau efficace du début, pas sur la crête :
  // calée sur la crête du claquement, elle laisserait le corps du son presque linéaire.
  const head = samples.subarray(0, Math.round(0.3 * SAMPLE_RATE))
  const level = Math.sqrt(head.reduce((sum, sample) => sum + sample * sample, 0) / head.length)
  const releaseStart = EXPLOSION_SECONDS - EXPLOSION_RELEASE
  return samples.map((sample, i) => {
    const t = i / SAMPLE_RATE
    const progress = Math.max(0, t - releaseStart) / EXPLOSION_RELEASE
    const tail = 0.5 + 0.5 * Math.cos(Math.PI * progress)
    return Math.tanh((0.8 * sample) / level) * tail
  })
}

const DEATH_SECONDS = 1.2
const DEATH_PEAK = 0.8
/** Silence avant le cri : laisse passer le claquement de l'explosion qui cause en général la mort. */
const DEATH_DELAY = 0.15
const DEATH_CRY = 0.1
const DEATH_FALL = 0.7
const DEATH_THUMP = DEATH_CRY + DEATH_FALL

/**
 * Dent de scie dont les harmoniques sont atténuées comme par un passe-bas du
 * premier ordre de fréquence `cutoff`, et arrêtées avant la fréquence de Nyquist
 * pour éviter le repliement.
 */
function filteredSaw(phase, frequency, cutoff) {
  let sum = 0
  for (let k = 1; k * frequency < SAMPLE_RATE / 2; k += 1) {
    sum += Math.sin(k * phase) / k / Math.sqrt(1 + ((k * frequency) / cutoff) ** 2)
  }
  return sum
}

const DEATH_RELEASE = 0.3

function playerDeath() {
  const toneSeconds = DEATH_SECONDS - DEATH_DELAY
  const cry = glide(400, 1000, DEATH_CRY)
  const fall = glide(1000, 140, DEATH_FALL)
  const vibratoRate = glide(6, 14, DEATH_FALL)
  const thumpPitch = glide(120, 60, 0.2)
  // Phases accumulées à la main : la fréquence instantanée sert aussi à limiter
  // les harmoniques de la dent de scie, et le vibrato pilote aussi le trémolo.
  let phase = 0
  let vibratoPhase = 0
  let thumpPhase = 0
  const tone = synth(toneSeconds, (t) => {
    const progress = Math.min(Math.max(0, t - DEATH_CRY), DEATH_FALL) / DEATH_FALL
    const base = t < DEATH_CRY ? cry(t) : fall(progress * DEATH_FALL)
    vibratoPhase += (TAU * vibratoRate(progress * DEATH_FALL)) / SAMPLE_RATE
    const wobble = Math.sin(vibratoPhase)
    const frequency = base * (1 + 0.06 * progress * wobble)
    phase += (TAU * frequency) / SAMPLE_RATE
    const tremolo = 1 - 0.4 * progress * (0.5 + 0.5 * wobble)
    const attack = Math.min(1, t / FADE_SECONDS)
    const voice = filteredSaw(phase, frequency, 2500) * attack * (1 - 0.7 * progress) * tremolo

    const sinceThump = t - DEATH_THUMP
    let thump = 0
    if (sinceThump >= 0) {
      thumpPhase += (TAU * thumpPitch(Math.min(sinceThump, 0.2))) / SAMPLE_RATE
      // Saturé, le choc gagne des harmoniques qu'un petit haut-parleur restitue,
      // contrairement à sa fondamentale, sous 120 Hz.
      const thumpAttack = Math.min(1, sinceThump / 0.003)
      thump = Math.tanh(4 * Math.sin(thumpPhase)) * thumpAttack * Math.exp(-sinceThump * 18)
    }
    const releaseStart = toneSeconds - DEATH_RELEASE
    const release = 0.5 + 0.5 * Math.cos((Math.PI * Math.max(0, t - releaseStart)) / DEATH_RELEASE)
    return (voice + thump) * release
  })
  const samples = new Float64Array(Math.round(DEATH_SECONDS * SAMPLE_RATE))
  samples.set(tone, samples.length - tone.length)
  return samples
}

const MUSIC_PEAK = 0.5
const MUSIC_BPM = 150
/** Durée d'une double croche : 0,1 s à 150 BPM, soit 2205 échantillons tout ronds. */
const STEP = 60 / MUSIC_BPM / 4
const STEPS_PER_BAR = 16

/** Accords des 12 mesures (do majeur) ; la boucle finit sur sol pour retomber sur do. */
const MUSIC_CHORDS = ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'G', 'Am', 'F', 'C', 'G']
const BASS_ROOTS = { C: 48, G: 43, Am: 45, F: 41 }

/** Mélodie : [note MIDI ou null pour un silence, durée en doubles croches], 16 par mesure. */
const MELODY = [
  [76, 2], [79, 2], [84, 4], [79, 2], [76, 2], [79, 4],
  [74, 2], [79, 2], [83, 4], [81, 2], [79, 2], [74, 4],
  [72, 2], [76, 2], [81, 4], [79, 2], [76, 2], [72, 2], [76, 2],
  [77, 4], [81, 2], [79, 2], [77, 2], [76, 2], [74, 4],
  [76, 2], [79, 2], [84, 4], [86, 2], [84, 2], [79, 4],
  [83, 2], [81, 2], [79, 4], [74, 2], [79, 2], [83, 4],
  [81, 2], [84, 2], [81, 2], [77, 2], [79, 2], [81, 2], [79, 4],
  [74, 2], [76, 2], [77, 2], [79, 2], [83, 4], [null, 4],
  [81, 4], [76, 2], [81, 2], [84, 4], [83, 2], [81, 2],
  [81, 2], [79, 2], [77, 4], [72, 2], [77, 2], [81, 4],
  [79, 2], [76, 2], [72, 4], [76, 2], [79, 2], [84, 4],
  [83, 4], [81, 2], [79, 2], [74, 4], [null, 4],
]

const midiToFrequency = (note) => 440 * 2 ** ((note - 69) / 12)

/** Carré à bande limitée : harmoniques impaires en 1/k, coupées à `ceiling` Hz (son doux). */
function square(phase, frequency, ceiling = 5000) {
  let sum = 0
  for (let k = 1; k * frequency < ceiling; k += 2) sum += Math.sin(k * phase) / k
  return sum
}

/** Triangle à bande limitée : harmoniques impaires en 1/k², de signe alterné. */
function triangle(phase, frequency, ceiling = 3000) {
  let sum = 0
  for (let k = 1, sign = 1; k * frequency < ceiling; k += 2, sign = -sign) {
    sum += (sign * Math.sin(k * phase)) / (k * k)
  }
  return sum
}

/**
 * Ajoute une note à `samples`. Chaque note monte en 5 ms et s'éteint en 15 ms avant la fin
 * de sa durée : aucune ne déborde sur la suivante, ni sur la jonction de la boucle.
 */
function addNote(samples, { start, seconds, frequency, wave, gain, decay = 0 }) {
  const offset = Math.round(start * SAMPLE_RATE)
  const length = Math.round(seconds * SAMPLE_RATE)
  const attack = 0.005
  const release = 0.015
  for (let i = 0; i < length; i += 1) {
    const t = i / SAMPLE_RATE
    const envelope = Math.min(1, t / attack, (seconds - t) / release) * Math.exp(-t * decay)
    samples[offset + i] += gain * envelope * wave(TAU * frequency * t, frequency)
  }
}

/** Ajoute une frappe de batterie précalculée (`hit`) à partir de `start` secondes. */
function addHit(samples, hit, start, gain) {
  const offset = Math.round(start * SAMPLE_RATE)
  for (let i = 0; i < hit.length; i += 1) samples[offset + i] += gain * hit[i]
}

function drumKit() {
  const kickPitch = glide(180, 50, 0.08)
  const kickPhase = oscillator((t) => kickPitch(Math.min(t, 0.08)))
  const kick = synth(0.12, (t) => Math.sin(kickPhase(t)) * Math.exp(-t * 30))
  const snareNoise = inharmonicNoise({ count: 40, lowest: 800, highest: 5000, decay: [25, 40], offset: 3 })
  const snare = synth(0.12, (t) => snareNoise(t) * Math.exp(-t * 30))
  const hatNoise = inharmonicNoise({ count: 30, lowest: 5000, highest: 10000, decay: [80, 80], offset: 11 })
  const hat = synth(0.04, (t) => hatNoise(t))
  // Le bruit démarre sur une valeur non nulle et les frappes sont coupées net à la fin :
  // une montée de 1 ms et un fondu de 5 ms évitent les clics.
  const attack = Math.round(0.001 * SAMPLE_RATE)
  const fade = Math.round(FADE_SECONDS * SAMPLE_RATE)
  for (const hit of [kick, snare, hat]) {
    for (let i = 0; i < attack; i += 1) hit[i] *= i / attack
    for (let i = 0; i < fade; i += 1) hit[hit.length - 1 - i] *= i / fade
  }
  return { kick, snare, hat }
}

function musicTheme() {
  const bars = MUSIC_CHORDS.length
  const samples = new Float64Array(Math.round(bars * STEPS_PER_BAR * STEP * SAMPLE_RATE))

  let step = 0
  for (const [note, steps] of MELODY) {
    if (note !== null) {
      const frequency = midiToFrequency(note)
      addNote(samples, { start: step * STEP, seconds: steps * STEP * 0.9, frequency, wave: square, gain: 0.3, decay: 1.5 })
    }
    step += steps
  }
  if (step !== bars * STEPS_PER_BAR) throw new Error(`mélodie de ${step} doubles croches au lieu de ${bars * STEPS_PER_BAR}`)

  const { kick, snare, hat } = drumKit()
  MUSIC_CHORDS.forEach((chord, bar) => {
    const barStart = bar * STEPS_PER_BAR * STEP
    // Basse en croches, alternant fondamentale et octave.
    for (let eighth = 0; eighth < 8; eighth += 1) {
      const frequency = midiToFrequency(BASS_ROOTS[chord] + (eighth % 2) * 12)
      addNote(samples, { start: barStart + eighth * 2 * STEP, seconds: 2 * STEP * 0.8, frequency, wave: triangle, gain: 0.45 })
    }
    for (const beat of [0, 8]) addHit(samples, kick, barStart + beat * STEP, 0.5)
    for (const beat of [4, 12]) addHit(samples, snare, barStart + beat * STEP, 0.35)
    for (const beat of [2, 6, 10, 14]) addHit(samples, hat, barStart + beat * STEP, 0.12)
  })
  return samples
}

/** Adoucit début et fin pour éviter les clics, puis ramène la crête à `peak`. */
function master(samples, peak = PEAK) {
  const fade = Math.round(FADE_SECONDS * SAMPLE_RATE)
  const faded = samples.map((sample, i) => {
    return sample * Math.min(1, i / fade, (samples.length - 1 - i) / fade)
  })
  const loudest = faded.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0)
  return faded.map((sample) => (sample / loudest) * peak)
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
  { file: 'sfx-explosion.wav', synthesize: explosion, peak: EXPLOSION_PEAK },
  { file: 'sfx-player-death.wav', synthesize: playerDeath, peak: DEATH_PEAK },
  { file: 'music-theme.wav', synthesize: musicTheme, peak: MUSIC_PEAK },
]

for (const { file, synthesize, peak } of SOUNDS) {
  const samples = master(synthesize(), peak)
  const bytes = encodeWav(samples)
  writeFileSync(join(ASSETS_DIR, file), bytes)
  const seconds = (samples.length / SAMPLE_RATE).toFixed(2)
  console.log(`public/assets/${file} : ${seconds} s, ${(bytes.length / 1024).toFixed(1)} Ko`)
}

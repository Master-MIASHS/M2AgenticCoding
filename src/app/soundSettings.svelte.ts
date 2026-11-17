// Réglages du son choisis par le joueur, mémorisés dans le navigateur.
// Appliqués au son de Phaser via game.sound.volume / game.sound.mute.
const STORAGE_KEY = 'boom:sound'
const DEFAULT_VOLUME = 0.8

export interface SoundSettings {
  volume: number
  muted: boolean
}

function clampVolume(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function load(): SoundSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (saved && Number.isFinite(saved.volume)) {
      return { volume: clampVolume(saved.volume), muted: saved.muted === true }
    }
  } catch {
    // Stockage indisponible ou contenu illisible : on garde les valeurs par défaut.
  }
  return { volume: DEFAULT_VOLUME, muted: false }
}

export const sound: SoundSettings = $state(load())

function save(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sound))
  } catch {
    // Navigation privée ou quota plein : le réglage vaut pour la session seulement.
  }
}

export function setVolume(volume: number): void {
  sound.volume = clampVolume(volume)
  // Monter le volume alors que le son est coupé doit le rendre audible.
  if (sound.volume > 0) sound.muted = false
  save()
}

export function toggleMuted(): void {
  sound.muted = !sound.muted
  save()
}

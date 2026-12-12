// Préférences du joueur choisies à l'accueil, mémorisées dans le navigateur :
// apparence du personnage (transmise à la GameScene) et vitesse du joueur
// (délai entre deux pas transmis au GameController).
const LOOK_KEY = 'boom:look'
const SPEED_KEY = 'boom:player-speed'

/** Apparence d'un personnage, comprise par la GameScene (`playerLooks`). */
export type PlayerLook = 'classic' | 'alt'
export type PlayerSpeed = 'normal' | 'slow'

const LOOKS: readonly PlayerLook[] = ['classic', 'alt']
const SPEEDS: readonly PlayerSpeed[] = ['normal', 'slow']

/** Vitesse « réduite » : le délai minimal entre deux pas est multiplié par ce facteur. */
export const SLOW_MOVE_FACTOR = 1.5

export interface Preferences {
  look: PlayerLook
  playerSpeed: PlayerSpeed
}

function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const saved = localStorage.getItem(key)
    if (allowed.includes(saved as T)) return saved as T
  } catch {
    // Stockage indisponible : valeur par défaut.
  }
  return fallback
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Navigation privée ou quota plein : le réglage vaut pour la session seulement.
  }
}

export const preferences: Preferences = $state({
  look: read(LOOK_KEY, LOOKS, 'classic'),
  playerSpeed: read(SPEED_KEY, SPEEDS, 'normal'),
})

export function setLook(look: PlayerLook): void {
  preferences.look = look
  write(LOOK_KEY, look)
}

export function setPlayerSpeed(speed: PlayerSpeed): void {
  preferences.playerSpeed = speed
  write(SPEED_KEY, speed)
}

/** L'autre apparence (celle de p2 en multi). */
export function otherLook(look: PlayerLook): PlayerLook {
  return look === 'classic' ? 'alt' : 'classic'
}

/** Apparence par joueur : p1 (premier id) garde le choix, les autres prennent l'autre apparence. */
export function playerLooksFor(playerIds: readonly string[], look: PlayerLook): Record<string, PlayerLook> {
  return Object.fromEntries(playerIds.map((id, index) => [id, index === 0 ? look : otherLook(look)]))
}

/** Délai minimal entre deux pas selon la vitesse choisie. */
export function moveDelayFor(baseDelayMs: number, speed: PlayerSpeed): number {
  return speed === 'slow' ? baseDelayMs * SLOW_MOVE_FACTOR : baseDelayMs
}

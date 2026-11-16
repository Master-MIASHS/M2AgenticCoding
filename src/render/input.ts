// Phaser/Rendering — input clavier : traduit les touches en intentions pour le
// GameController. Ne décide d'aucune règle : le Core accepte ou refuse.
import type { Direction } from '../../types/Direction'

export interface InputTarget {
  movePlayer(playerId: string, direction: Direction): void
  placeBomb(playerId: string): void
}

interface KeyBinding {
  directions: Record<string, Direction>
  bomb: string
}

// `event.code` désigne la position physique : KeyW/KeyA = Z/Q sur un clavier AZERTY.
export const KEY_BINDINGS: readonly KeyBinding[] = [
  { directions: { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' }, bomb: 'Space' },
  { directions: { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }, bomb: 'Enter' },
]

/** Délai entre deux cases quand une direction reste enfoncée. */
export const MOVE_REPEAT_MS = 160

interface Action {
  playerId: string
  direction?: Direction
}

function buildKeyMap(playerIds: readonly string[]): Map<string, Action> {
  const keys = new Map<string, Action>()
  KEY_BINDINGS.forEach((binding, index) => {
    // Seul en jeu : les deux jeux de touches pilotent le joueur 1.
    const playerId = playerIds.length === 1 ? playerIds[0] : playerIds[index]
    if (!playerId) return
    for (const [code, direction] of Object.entries(binding.directions)) keys.set(code, { playerId, direction })
    keys.set(binding.bomb, { playerId })
  })
  return keys
}

// Le curseur de volume garde ses flèches ; partout ailleurs (boutons compris),
// les touches de jeu servent au jeu et n'activent pas l'élément focalisé.
function isTextOrRangeInput(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
}

/** Écoute le clavier et renvoie la fonction qui arrête l'écoute. */
export function createKeyboardInput(
  target: InputTarget,
  playerIds: readonly string[],
  eventTarget: Window = window,
): () => void {
  const keys = buildKeyMap(playerIds)
  // Par joueur : touches de direction enfoncées, la plus récente en dernier.
  const held = new Map<string, string[]>()
  const timers = new Map<string, ReturnType<typeof setInterval>>()

  const currentDirection = (playerId: string): Direction | undefined => {
    const code = held.get(playerId)?.at(-1)
    return code ? keys.get(code)?.direction : undefined
  }

  const stopRepeat = (playerId: string) => {
    clearInterval(timers.get(playerId))
    timers.delete(playerId)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const action = keys.get(event.code)
    if (!action || isTextOrRangeInput(event.target)) return
    event.preventDefault()
    if (event.repeat) return

    if (!action.direction) {
      target.placeBomb(action.playerId)
      return
    }
    const pressed = (held.get(action.playerId) ?? []).filter((code) => code !== event.code)
    held.set(action.playerId, [...pressed, event.code])
    target.movePlayer(action.playerId, action.direction)
    stopRepeat(action.playerId)
    timers.set(
      action.playerId,
      setInterval(() => {
        const direction = currentDirection(action.playerId)
        if (direction) target.movePlayer(action.playerId, direction)
      }, MOVE_REPEAT_MS),
    )
  }

  const onKeyUp = (event: KeyboardEvent) => {
    const action = keys.get(event.code)
    if (!action?.direction) return
    const remaining = (held.get(action.playerId) ?? []).filter((code) => code !== event.code)
    held.set(action.playerId, remaining)
    if (remaining.length === 0) stopRepeat(action.playerId)
  }

  // Fenêtre qui perd le focus : on relâche tout pour ne pas garder un joueur qui avance seul.
  const releaseAll = () => {
    held.clear()
    for (const playerId of [...timers.keys()]) stopRepeat(playerId)
  }

  eventTarget.addEventListener('keydown', onKeyDown)
  eventTarget.addEventListener('keyup', onKeyUp)
  eventTarget.addEventListener('blur', releaseAll)
  return () => {
    eventTarget.removeEventListener('keydown', onKeyDown)
    eventTarget.removeEventListener('keyup', onKeyUp)
    eventTarget.removeEventListener('blur', releaseAll)
    releaseAll()
  }
}

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createKeyboardInput, MOVE_REPEAT_MS } from '../input'

function press(code: string, init: KeyboardEventInit = {}, target: EventTarget = window) {
  const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}
const release = (code: string) => window.dispatchEvent(new KeyboardEvent('keyup', { code }))

describe('createKeyboardInput', () => {
  const target = { movePlayer: vi.fn(), placeBomb: vi.fn() }
  let stop: () => void

  beforeEach(() => {
    vi.useFakeTimers()
    target.movePlayer.mockClear()
    target.placeBomb.mockClear()
  })
  afterEach(() => {
    stop?.()
    vi.useRealTimers()
  })

  it('à deux : ZQSD/Espace pour p1, flèches/Entrée pour p2', () => {
    stop = createKeyboardInput(target, ['p1', 'p2'])
    press('KeyW'); release('KeyW')
    press('KeyA'); release('KeyA')
    press('ArrowDown'); release('ArrowDown')
    press('Space'); press('Enter')

    expect(target.movePlayer.mock.calls).toEqual([['p1', 'up'], ['p1', 'left'], ['p2', 'down']])
    expect(target.placeBomb.mock.calls).toEqual([['p1'], ['p2']])
  })

  it('seul en jeu : les deux jeux de touches pilotent p1', () => {
    stop = createKeyboardInput(target, ['p1'])
    press('ArrowRight'); release('ArrowRight')
    press('Enter')

    expect(target.movePlayer).toHaveBeenCalledWith('p1', 'right')
    expect(target.placeBomb).toHaveBeenCalledWith('p1')
  })

  it('une direction maintenue avance d’une case à intervalle régulier, puis s’arrête au relâchement', () => {
    stop = createKeyboardInput(target, ['p1', 'p2'])
    press('KeyD')
    press('KeyD', { repeat: true })
    vi.advanceTimersByTime(MOVE_REPEAT_MS * 3)
    release('KeyD')
    vi.advanceTimersByTime(MOVE_REPEAT_MS * 3)

    expect(target.movePlayer).toHaveBeenCalledTimes(4)
  })

  it('reprend la direction encore enfoncée quand on relâche la plus récente', () => {
    stop = createKeyboardInput(target, ['p1', 'p2'])
    press('KeyW')
    press('KeyD')
    release('KeyD')
    target.movePlayer.mockClear()
    vi.advanceTimersByTime(MOVE_REPEAT_MS)

    expect(target.movePlayer).toHaveBeenCalledWith('p1', 'up')
  })

  it('empêche le défilement de la page, mais laisse ses flèches au curseur de volume', () => {
    stop = createKeyboardInput(target, ['p1', 'p2'])
    expect(press('ArrowDown').defaultPrevented).toBe(true)
    release('ArrowDown')

    const slider = document.createElement('input')
    slider.type = 'range'
    document.body.append(slider)
    const event = press('ArrowUp', {}, slider)
    slider.remove()

    expect(event.defaultPrevented).toBe(false)
    expect(target.movePlayer).toHaveBeenCalledTimes(1)
  })

  it('ignore les autres touches et n’écoute plus après l’arrêt', () => {
    stop = createKeyboardInput(target, ['p1', 'p2'])
    press('KeyP')
    stop()
    press('KeyW')
    press('Space')

    expect(target.movePlayer).not.toHaveBeenCalled()
    expect(target.placeBomb).not.toHaveBeenCalled()
  })

  it('arrête le déplacement continu quand la fenêtre perd le focus', () => {
    stop = createKeyboardInput(target, ['p1', 'p2'])
    press('KeyS')
    window.dispatchEvent(new Event('blur'))
    target.movePlayer.mockClear()
    vi.advanceTimersByTime(MOVE_REPEAT_MS * 3)

    expect(target.movePlayer).not.toHaveBeenCalled()
  })
})

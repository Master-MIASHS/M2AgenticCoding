// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createKeyboardInput, type KeyBinding } from '../input'

const REPEAT = { repeatMs: 160 }
const MOVE_REPEAT_MS = REPEAT.repeatMs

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

  it('par défaut, une case par appui, sans répétition', () => {
    stop = createKeyboardInput(target, ['p1', 'p2'])
    press('KeyD')
    vi.advanceTimersByTime(1000)

    expect(target.movePlayer).toHaveBeenCalledTimes(1)
  })

  it('avec répétition, une direction maintenue avance à intervalle régulier, puis s’arrête au relâchement', () => {
    stop = createKeyboardInput(target, ['p1', 'p2'], REPEAT)
    press('KeyD')
    press('KeyD', { repeat: true })
    vi.advanceTimersByTime(MOVE_REPEAT_MS * 3)
    release('KeyD')
    vi.advanceTimersByTime(MOVE_REPEAT_MS * 3)

    expect(target.movePlayer).toHaveBeenCalledTimes(4)
  })

  it('reprend la direction encore enfoncée quand on relâche la plus récente', () => {
    stop = createKeyboardInput(target, ['p1', 'p2'], REPEAT)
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
    stop = createKeyboardInput(target, ['p1', 'p2'], REPEAT)
    press('KeyS')
    window.dispatchEvent(new Event('blur'))
    target.movePlayer.mockClear()
    vi.advanceTimersByTime(MOVE_REPEAT_MS * 3)

    expect(target.movePlayer).not.toHaveBeenCalled()
  })

  it('curseur de volume focalisé : ses flèches lui restent, ZQSD et Espace vont au jeu', () => {
    stop = createKeyboardInput(target, ['p1', 'p2'])
    const slider = document.createElement('input')
    slider.type = 'range'
    document.body.append(slider)

    const arrow = press('ArrowLeft', {}, slider)
    const z = press('KeyW', {}, slider)
    const space = press('Space', {}, slider)
    slider.remove()

    expect(arrow.defaultPrevented).toBe(false)
    expect(z.defaultPrevented).toBe(true)
    expect(space.defaultPrevented).toBe(true)
    expect(target.movePlayer.mock.calls).toEqual([['p1', 'up']])
    expect(target.placeBomb.mock.calls).toEqual([['p1']])
  })

  it('un champ texte garde toutes ses touches', () => {
    stop = createKeyboardInput(target, ['p1', 'p2'])
    const field = document.createElement('input')
    document.body.append(field)
    press('KeyW', {}, field)
    press('Space', {}, field)
    field.remove()

    expect(target.movePlayer).not.toHaveBeenCalled()
    expect(target.placeBomb).not.toHaveBeenCalled()
  })

  it('accepte des touches personnalisées', () => {
    const bindings: KeyBinding[] = [{ directions: { KeyI: 'up' }, bomb: 'KeyO' }]
    stop = createKeyboardInput(target, ['p1'], { bindings })
    press('KeyI'); press('KeyO'); press('KeyW')

    expect(target.movePlayer.mock.calls).toEqual([['p1', 'up']])
    expect(target.placeBomb.mock.calls).toEqual([['p1']])
  })
})


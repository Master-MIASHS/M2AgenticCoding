import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_KEY_BINDINGS, KeyboardInput, controllerIntents } from '../input'

interface KeyMock {
  name: string
  isDown: boolean
  handlers: Map<string, () => void>
  on: ReturnType<typeof vi.fn>
  removeAllListeners: ReturnType<typeof vi.fn>
}

function createKeyMock(name: string): KeyMock {
  const key = {
    name,
    isDown: false,
    handlers: new Map<string, () => void>(),
    on: vi.fn((event: string, handler: () => void) => {
      key.handlers.set(event, handler)
      return key
    }),
    removeAllListeners: vi.fn(() => {
      key.handlers.clear()
      return key
    }),
  } as KeyMock

  return key
}

function createSceneMock({ withKeyboard = true } = {}) {
  const keys = new Map<string, KeyMock>()
  const keyboard = {
    addKey: vi.fn((...args: [name: string, enableCapture?: boolean, emitOnRepeat?: boolean]) => {
      const [name] = args
      const key = createKeyMock(name)
      keys.set(name, key)
      return key
    }),
    removeKey: vi.fn(),
  }
  const scene = {
    input: { keyboard: withKeyboard ? keyboard : null },
    time: { now: 0 },
  }

  return { scene: scene as unknown as Phaser.Scene, sceneMock: scene, keyboard, keys }
}

function createIntents() {
  return { onPlayerMove: vi.fn(), onPlaceBomb: vi.fn() }
}

function press(key: KeyMock | undefined): void {
  if (!key) throw new Error('touche non enregistrée')
  key.isDown = true
  key.handlers.get('down')?.()
}

function release(key: KeyMock | undefined): void {
  if (!key) throw new Error('touche non enregistrée')
  key.isDown = false
  key.handlers.get('up')?.()
}

describe('controllerIntents', () => {
  it('forwards the intents to the GameController for the given player', () => {
    const controller = { movePlayer: vi.fn(), placeBomb: vi.fn() }
    const intents = controllerIntents(controller, 'player-1')

    intents.onPlayerMove('left')
    intents.onPlaceBomb()

    expect(controller.movePlayer).toHaveBeenCalledWith('player-1', 'left')
    expect(controller.placeBomb).toHaveBeenCalledWith('player-1')
  })
})

describe('KeyboardInput', () => {
  it('captures arrows, ZQSD, WASD and Space without the system key repeat', () => {
    const { scene, keyboard } = createSceneMock()

    new KeyboardInput(scene, createIntents())

    const names = keyboard.addKey.mock.calls.map(([name]) => name)
    expect(names.sort()).toEqual(
      ['UP', 'Z', 'W', 'DOWN', 'S', 'LEFT', 'Q', 'A', 'RIGHT', 'D', 'SPACE'].sort(),
    )
    for (const [, enableCapture, emitOnRepeat] of keyboard.addKey.mock.calls) {
      expect(enableCapture).toBe(true)
      expect(emitOnRepeat).toBe(false)
    }
  })

  it('emits one move intent per press, whatever the layout', () => {
    const { scene, keys } = createSceneMock()
    const intents = createIntents()
    new KeyboardInput(scene, intents)

    press(keys.get('UP'))
    press(keys.get('Z'))
    press(keys.get('W'))
    press(keys.get('Q'))
    press(keys.get('A'))
    press(keys.get('DOWN'))
    press(keys.get('D'))

    expect(intents.onPlayerMove.mock.calls.map(([direction]) => direction)).toEqual([
      'up',
      'up',
      'up',
      'left',
      'left',
      'down',
      'right',
    ])
    expect(intents.onPlaceBomb).not.toHaveBeenCalled()
  })

  it('places a bomb on Space', () => {
    const { scene, keys } = createSceneMock()
    const intents = createIntents()
    new KeyboardInput(scene, intents)

    press(keys.get('SPACE'))

    expect(intents.onPlaceBomb).toHaveBeenCalledTimes(1)
    expect(intents.onPlayerMove).not.toHaveBeenCalled()
  })

  it('does not repeat a held key by default', () => {
    const { scene, sceneMock, keys } = createSceneMock()
    const intents = createIntents()
    const input = new KeyboardInput(scene, intents)

    press(keys.get('RIGHT'))
    for (let now = 0; now <= 2000; now += 100) {
      sceneMock.time.now = now
      input.update()
    }

    expect(intents.onPlayerMove).toHaveBeenCalledTimes(1)
  })

  it('repeats the latest held direction at the requested interval', () => {
    const { scene, sceneMock, keys } = createSceneMock()
    const intents = createIntents()
    const input = new KeyboardInput(scene, intents, { repeatIntervalMs: 150 })
    const directions = () => intents.onPlayerMove.mock.calls.map(([direction]) => direction)
    const advanceTo = (now: number) => {
      sceneMock.time.now = now
      input.update()
    }

    press(keys.get('RIGHT'))
    advanceTo(100)
    advanceTo(150)
    expect(directions()).toEqual(['right', 'right'])

    // Une seconde direction enfoncée l'emporte, puis la première reprend à son relâchement.
    sceneMock.time.now = 200
    press(keys.get('UP'))
    advanceTo(350)
    release(keys.get('UP'))
    advanceTo(500)
    expect(directions()).toEqual(['right', 'right', 'up', 'up', 'right'])

    release(keys.get('RIGHT'))
    advanceTo(1000)
    expect(directions()).toHaveLength(5)
  })

  it('stops repeating a key released without an "up" event', () => {
    const { scene, sceneMock, keys } = createSceneMock()
    const intents = createIntents()
    const input = new KeyboardInput(scene, intents, { repeatIntervalMs: 100 })

    press(keys.get('LEFT'))
    const left = keys.get('LEFT')
    if (left) left.isDown = false // la fenêtre a perdu le focus
    sceneMock.time.now = 500
    input.update()

    expect(intents.onPlayerMove).toHaveBeenCalledTimes(1)
  })

  it('uses custom bindings instead of the default ones', () => {
    const { scene, keyboard, keys } = createSceneMock()
    const intents = createIntents()
    new KeyboardInput(scene, intents, {
      bindings: { ...DEFAULT_KEY_BINDINGS, up: ['I'], bomb: ['ENTER'] },
    })

    expect(keys.has('UP')).toBe(false)
    press(keys.get('I'))
    press(keys.get('ENTER'))

    expect(intents.onPlayerMove).toHaveBeenCalledWith('up')
    expect(intents.onPlaceBomb).toHaveBeenCalledTimes(1)
    expect(keyboard.addKey).toHaveBeenCalledWith('ENTER', true, false)
  })

  it('releases every key on destroy() and ignores later presses', () => {
    const { scene, keyboard, keys } = createSceneMock()
    const intents = createIntents()
    const input = new KeyboardInput(scene, intents)

    input.destroy()
    press(keys.get('UP'))
    press(keys.get('SPACE'))

    expect(keyboard.removeKey).toHaveBeenCalledTimes(keys.size)
    for (const key of keys.values()) {
      expect(key.removeAllListeners).toHaveBeenCalled()
    }
    expect(intents.onPlayerMove).not.toHaveBeenCalled()
    expect(intents.onPlaceBomb).not.toHaveBeenCalled()
  })

  it('does nothing when the keyboard is disabled in the game configuration', () => {
    const { scene } = createSceneMock({ withKeyboard: false })
    const intents = createIntents()

    const input = new KeyboardInput(scene, intents, { repeatIntervalMs: 100 })
    input.update()
    input.destroy()

    expect(intents.onPlayerMove).not.toHaveBeenCalled()
  })
})

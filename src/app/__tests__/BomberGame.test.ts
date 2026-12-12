// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { tick as flush } from 'svelte'
import { TileType, type GameMap } from '../../../types/Map'
import type { Player } from '../../../types/Player'

// Phaser a besoin d'un vrai canvas : on le remplace par des doublures qui
// reproduisent son cycle de démarrage (READY du jeu, puis create() de la
// scène) et laissent le test le déclencher. Le GameController et le Core
// restent les vrais.
const phaser = vi.hoisted(() => {
  const CREATING = 4
  const RUNNING = 5

  function emitter() {
    const handlers = new Map<string, () => void>()
    return {
      once: (event: string, handler: () => void) => handlers.set(event, handler),
      emit: (event: string) => handlers.get(event)?.(),
    }
  }

  class FakeScene {
    static instances: FakeScene[] = []
    readonly setGameState = vi.fn()
    readonly setPaused = vi.fn()
    readonly sys = { settings: { status: 0 } }
    // Comme dans Phaser : pas d'émetteur tant que le SceneManager n'a pas initialisé la scène.
    events?: ReturnType<typeof emitter>
    constructor(readonly config?: { showDangerZones?: boolean; playerLooks?: Record<string, string> }) {
      FakeScene.instances.push(this)
    }
  }

  class FakeGame {
    static instances: FakeGame[] = []
    readonly destroy = vi.fn()
    readonly events = emitter()
    readonly sound = { volume: 1, mute: false }
    constructor(
      readonly config: { parent: HTMLElement; width: number; height: number; scene: FakeScene[] },
    ) {
      FakeGame.instances.push(this)
    }

    /** Simule le démarrage : READY, puis la fin de create() (synchrone ou après chargement). */
    boot({ createdBeforeReady = false } = {}): void {
      const scene = this.config.scene[0]
      scene.events = emitter()
      if (createdBeforeReady) {
        scene.sys.settings.status = RUNNING
        this.events.emit('ready')
        return
      }
      this.events.emit('ready')
      scene.sys.settings.status = RUNNING
      scene.events.emit('create')
    }
  }

  return { FakeScene, FakeGame, CREATING }
})

vi.mock('phaser', () => ({
  default: {
    AUTO: 0,
    Game: phaser.FakeGame,
    Core: { Events: { READY: 'ready' } },
    Scale: { FIT: 3, CENTER_BOTH: 1 },
    Scenes: { CREATING: phaser.CREATING, Events: { CREATE: 'create' } },
  },
}))
vi.mock('../../render/scenes/GameScene', () => ({ GameScene: phaser.FakeScene }))

const { default: BomberGame } = await import('../BomberGame.svelte')
const { spawnBot } = await import('../../bots/registry')
const { sound, setVolume, toggleMuted } = await import('../soundSettings.svelte')

const map: GameMap = {
  width: 3,
  height: 3,
  tiles: [
    [TileType.FLOOR, TileType.FLOOR, TileType.FLOOR],
    [TileType.FLOOR, TileType.WALL, TileType.FLOOR],
    [TileType.FLOOR, TileType.FLOOR, TileType.FLOOR],
  ],
  spawnPoints: [],
}

function makePlayers(): Player[] {
  return [
    { id: 'p1', position: { x: 0, y: 2 }, direction: 'down', speed: 1, alive: true },
    { id: 'p2', position: { x: 1, y: 0 }, direction: 'up', speed: 1, alive: true },
  ]
}

function lastScene() {
  return phaser.FakeScene.instances.at(-1)!
}

function lastGame() {
  return phaser.FakeGame.instances.at(-1)!
}

describe('BomberGame', () => {
  beforeEach(() => {
    sound.volume = 0.8
    sound.muted = false
    vi.useFakeTimers()
    phaser.FakeScene.instances = []
    phaser.FakeGame.instances = []
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('monte un jeu Phaser dans la zone de jeu, à la taille de la carte', () => {
    const { container } = render(BomberGame, { props: { map, players: makePlayers() } })

    const mount = container.querySelector('.bomber-game__canvas-mount')
    expect(lastGame().config.parent).toBe(mount)
    expect(lastGame().config.width).toBe(3 * 64)
    expect(lastGame().config.height).toBe(3 * 64)
  })

  it.each([
    [3, 3],
    [15, 13],
  ])('cadre aux proportions d’une carte %ix%i, largeur bornée par la hauteur disponible', (width, height) => {
    const tiles = Array.from({ length: height }, () => Array.from({ length: width }, () => TileType.FLOOR))
    const sized: GameMap = { ...map, width, height, tiles }
    const { container } = render(BomberGame, { props: { map: sized, players: makePlayers() } })

    const root = container.querySelector<HTMLElement>('.bomber-game')!
    const mount = container.querySelector<HTMLElement>('.bomber-game__canvas-mount')!
    // Les dimensions de la carte alimentent la largeur bornée du CSS :
    // width: min(100%, 64rem, 75vh * W / H) — la hauteur du cadre ne dépasse donc jamais 75vh.
    expect(root.style.getPropertyValue('--map-width')).toBe(String(width))
    expect(root.style.getPropertyValue('--map-height')).toBe(String(height))
    expect(mount.style.aspectRatio).toBe(`${width} / ${height}`)
  })

  it('transmet showDangerZones à la scène (désactivé par défaut)', () => {
    render(BomberGame, { props: { map, players: makePlayers() } })
    expect(lastScene().config?.showDangerZones).toBe(false)
    cleanup()

    render(BomberGame, { props: { map, players: makePlayers(), showDangerZones: true } })
    expect(lastScene().config?.showDangerZones).toBe(true)
  })

  it('transmet l’apparence des joueurs à la scène, avec showDangerZones', () => {
    render(BomberGame, { props: { map, players: makePlayers(), showDangerZones: true, playerLooks: { p1: 'alt', p2: 'classic' } } })
    expect(lastScene().config).toEqual({ showDangerZones: true, playerLooks: { p1: 'alt', p2: 'classic' } })
  })

  it('transmet les règles de la partie au GameController : elles sont dans l’état envoyé à la scène', () => {
    const rules = { suddenDeath: { startTick: 120, stepTicks: 1, warningTicks: 3 }, trackStats: true }
    render(BomberGame, { props: { map, players: makePlayers(), rules } })
    lastGame().boot()

    const firstState = lastScene().setGameState.mock.calls[0][0]
    expect(firstState.suddenDeath).toEqual(rules.suddenDeath)
    expect(firstState.stats).toEqual({ enemiesKilled: {}, cratesDestroyed: {}, itemsPicked: {} })
  })

  it.each([
    ['normal', { x: 1, y: 0 }],
    ['slow', { x: 2, y: 0 }],
  ] as const)('vitesse %s : délai entre deux pas transmis au GameController', async (playerSpeed, after200ms) => {
    render(BomberGame, { props: { map, players: makePlayers(), playerSpeed } })
    lastGame().boot()
    const p2Position = () =>
      lastScene().setGameState.mock.lastCall?.[0].players.find((p: Player) => p.id === 'p2').position

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }))
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }))
    vi.advanceTimersByTime(200)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft' }))
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowLeft' }))
    // Normale : 150 ms, le 2e pas passe ; réduite : 225 ms, il attend encore.
    expect(p2Position()).toEqual(after200ms)

    vi.advanceTimersByTime(30)
    expect(p2Position()).toEqual({ x: 1, y: 0 })
  })

  it("n'envoie aucun état à la scène avant sa création, puis chaque état", () => {
    render(BomberGame, { props: { map, players: makePlayers() } })
    const scene = lastScene()
    expect(scene.setGameState).not.toHaveBeenCalled()

    lastGame().boot()
    expect(scene.setGameState).toHaveBeenCalledTimes(1)
    expect(scene.setGameState.mock.lastCall?.[0].status).toBe('playing')

    // Le controller ne tourne qu'une fois la scène prête : un tick = un état.
    vi.advanceTimersByTime(1000)
    expect(scene.setGameState).toHaveBeenCalledTimes(2)
  })

  it('ne lance pas la boucle de jeu tant que la scène charge', () => {
    const onGameOver = vi.fn()
    const players = makePlayers()
    players[1].alive = false
    render(BomberGame, { props: { map, players, onGameOver } })

    vi.advanceTimersByTime(5000)
    expect(onGameOver).not.toHaveBeenCalled()
  })

  it('se branche aussi sur une scène déjà créée au moment de READY', () => {
    render(BomberGame, { props: { map, players: makePlayers() } })
    const scene = lastScene()

    lastGame().boot({ createdBeforeReady: true })
    expect(scene.setGameState).toHaveBeenCalledTimes(1)
  })

  it('transmet les ennemis au GameController : ils sont dans l’état envoyé à la scène', () => {
    const ghost = spawnBot('ghost', 'g1', { x: 2, y: 0 })
    render(BomberGame, { props: { map, players: makePlayers(), enemies: [ghost] } })
    lastGame().boot()

    const firstState = lastScene().setGameState.mock.calls[0][0]
    expect(firstState.enemies.map((e: { id: string }) => e.id)).toEqual(['g1'])
  })

  it('sans ennemis passés, l’état n’en contient aucun', () => {
    render(BomberGame, { props: { map, players: makePlayers() } })
    lastGame().boot()

    expect(lastScene().setGameState.mock.calls[0][0].enemies).toEqual([])
  })

  it('affiche les joueurs dans le HUD depuis le GameState', () => {
    render(BomberGame, { props: { map, players: makePlayers() } })
    expect(screen.getByText('p1').closest('li')?.classList.contains('hud__player--dead')).toBe(false)
    expect(screen.getByText('p2').closest('li')?.classList.contains('hud__player--dead')).toBe(false)
  })

  it('affiche dans le HUD les PV et les bonus réels des joueurs', () => {
    const players = makePlayers()
    Object.assign(players[0], { health: 2, maxHealth: 3, bombRange: 5 })
    render(BomberGame, { props: { map, players } })

    const p1 = screen.getByText('p1').closest('li')!
    expect(p1.querySelector('[aria-label="2 PV sur 3"]')).toBeTruthy()
    expect(screen.getByRole('list', { name: 'Bonus actifs de p1' }).textContent).toContain('portée 5')
  })

  it('appelle onGameOver avec le vainqueur quand le Core termine la partie', async () => {
    const onGameOver = vi.fn()
    const players = makePlayers()
    // p2 est déjà mort : au premier tick, le Core déclare la victoire de p1.
    players[1].alive = false
    render(BomberGame, { props: { map, players, onGameOver } })
    lastGame().boot()
    expect(onGameOver).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1000)
    await flush()

    expect(onGameOver).toHaveBeenCalledTimes(1)
    expect(onGameOver).toHaveBeenCalledWith('p1', expect.objectContaining({ status: 'won' }))
    expect(screen.getByText('p2').closest('li')?.classList.contains('hud__player--dead')).toBe(true)
  })

  it('fait avancer le chrono du HUD avec le temps de jeu du Core', async () => {
    render(BomberGame, { props: { map, players: makePlayers() } })
    const timer = () => screen.getByRole('timer', { name: 'Temps écoulé' }).textContent?.trim()
    expect(timer()).toBe('0:00')

    // Le chrono ne part qu'avec la boucle de jeu, une fois la scène prête.
    vi.advanceTimersByTime(3000)
    await flush()
    expect(timer()).toBe('0:00')

    lastGame().boot()
    vi.advanceTimersByTime(65_000)
    await flush()
    expect(timer()).toBe('1:05')
  })

  it('arrête le chrono du HUD à la fin de la partie', async () => {
    const players = makePlayers()
    // p2 est déjà mort : le Core termine la partie au premier tick.
    players[1].alive = false
    render(BomberGame, { props: { map, players } })
    lastGame().boot()

    vi.advanceTimersByTime(1000)
    await flush()
    vi.advanceTimersByTime(10_000)
    await flush()

    expect(screen.getByRole('timer', { name: 'Temps écoulé' }).textContent?.trim()).toBe('0:01')
  })

  it('arrête le controller et détruit le jeu Phaser au démontage', () => {
    const { unmount } = render(BomberGame, { props: { map, players: makePlayers() } })
    const scene = lastScene()
    lastGame().boot()
    const calls = scene.setGameState.mock.calls.length

    unmount()
    vi.advanceTimersByTime(5000)

    expect(lastGame().destroy).toHaveBeenCalledWith(true)
    expect(scene.setGameState).toHaveBeenCalledTimes(calls)
  })

  it('applique les réglages du son au jeu Phaser, y compris en cours de partie', async () => {
    render(BomberGame, { props: { map, players: makePlayers() } })
    const game = lastGame()
    expect(game.sound).toEqual({ volume: 0.8, mute: false })

    setVolume(0.3)
    toggleMuted()
    await flush()

    expect(game.sound).toEqual({ volume: 0.3, mute: true })
  })

  it('ne touche plus au son du jeu détruit après le démontage', async () => {
    const { unmount } = render(BomberGame, { props: { map, players: makePlayers() } })
    const game = lastGame()
    unmount()

    setVolume(0.1)
    await flush()

    expect(game.sound.volume).toBe(0.8)
  })

  it('relie le clavier au GameController, et le détache au démontage', async () => {
    const { unmount } = render(BomberGame, { props: { map, players: makePlayers() } })
    lastGame().boot()
    const p2 = () => screen.getByText('p2').closest('li')

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }))
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }))
    await flush()
    const moved = lastScene().setGameState.mock.calls.at(-1)?.[0]
    expect(moved.players.find((p: Player) => p.id === 'p2').position).toEqual({ x: 2, y: 0 })
    expect(p2()).toBeTruthy()

    unmount()
    const calls = lastScene().setGameState.mock.calls.length
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft' }))
    expect(lastScene().setGameState).toHaveBeenCalledTimes(calls)
  })

  describe('pause', () => {
    const pauseButton = () => screen.getByRole('button', { name: /pause|reprendre/i })
    const overlay = () => screen.queryByRole('status', { name: 'Pause' })
    const bombTimer = () => lastScene().setGameState.mock.lastCall?.[0].bombs[0]?.timer

    it('le bouton met en pause et reprend : voile, scène figée et boucle arrêtée', async () => {
      render(BomberGame, { props: { map, players: makePlayers() } })
      lastGame().boot()
      expect(lastScene().setPaused).toHaveBeenLastCalledWith(false)
      expect(pauseButton().textContent?.trim()).toBe('Pause')
      expect(pauseButton().getAttribute('aria-pressed')).toBe('false')
      expect(overlay()).toBeNull()

      await fireEvent.click(pauseButton())
      expect(lastScene().setPaused).toHaveBeenLastCalledWith(true)
      expect(pauseButton().textContent?.trim()).toBe('Reprendre')
      expect(pauseButton().getAttribute('aria-pressed')).toBe('true')
      expect(overlay()).toBeTruthy()
      const calls = lastScene().setGameState.mock.calls.length
      vi.advanceTimersByTime(10_000)
      expect(lastScene().setGameState).toHaveBeenCalledTimes(calls)

      await fireEvent.click(pauseButton())
      expect(lastScene().setPaused).toHaveBeenLastCalledWith(false)
      expect(overlay()).toBeNull()
      vi.advanceTimersByTime(1000)
      expect(lastScene().setGameState.mock.calls.length).toBeGreaterThan(calls)
    })

    it.each(['Escape', 'KeyP'])('la touche %s bascule la pause', async (code) => {
      render(BomberGame, { props: { map, players: makePlayers() } })
      lastGame().boot()

      window.dispatchEvent(new KeyboardEvent('keydown', { code }))
      await flush()
      expect(overlay()).toBeTruthy()
      expect(lastScene().setPaused).toHaveBeenLastCalledWith(true)

      window.dispatchEvent(new KeyboardEvent('keydown', { code }))
      await flush()
      expect(overlay()).toBeNull()
      expect(lastScene().setPaused).toHaveBeenLastCalledWith(false)
    })

    it('ignore une touche maintenue (répétition) pour ne pas clignoter', async () => {
      render(BomberGame, { props: { map, players: makePlayers() } })
      lastGame().boot()
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP' }))
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', repeat: true }))
      await flush()
      expect(overlay()).toBeTruthy()
    })

    it('ignore les touches de jeu pendant la pause', async () => {
      render(BomberGame, { props: { map, players: makePlayers() } })
      lastGame().boot()
      await fireEvent.click(pauseButton())
      const calls = lastScene().setGameState.mock.calls.length

      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }))
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }))
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }))
      expect(lastScene().setGameState).toHaveBeenCalledTimes(calls)
      expect(bombTimer()).toBeUndefined()
    })

    it("ne pilote plus la scène après le démontage", async () => {
      const { unmount } = render(BomberGame, { props: { map, players: makePlayers() } })
      lastGame().boot()
      unmount()
      const calls = lastScene().setPaused.mock.calls.length
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }))
      await flush()
      expect(lastScene().setPaused).toHaveBeenCalledTimes(calls)
    })
  })
})

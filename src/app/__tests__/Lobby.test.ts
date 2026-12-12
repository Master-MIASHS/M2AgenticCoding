// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import type { GameRecord } from '../historyStore.svelte'
import { dailySeed } from '../leaderboard'

// Le classement lit l'historique, chargé depuis localStorage à l'import : stockage en mémoire, installé avant.
await vi.hoisted(async () => {
  const { installMemoryStorage } = await import('./memoryStorage')
  installMemoryStorage()
})

const { default: Lobby } = await import('../Lobby.svelte')
const { clearHistory, recordGame } = await import('../historyStore.svelte')

beforeEach(() => clearHistory())
afterEach(cleanup)

describe('Lobby', () => {
  it('affiche la sélection par défaut et transmet la configuration choisie', async () => {
    const onStart = vi.fn()
    render(Lobby, { onStart })
    const summary = within(screen.getByRole('complementary'))
    expect(summary.getByText("Terrain d'entraînement")).toBeTruthy()
    expect(summary.getByText('1')).toBeTruthy()
    await fireEvent.click(screen.getByRole('radio', { name: /Usine abandonnée/ }))
    await fireEvent.click(screen.getByRole('radio', { name: '2 joueurs' }))
    expect(summary.getByText('Usine abandonnée')).toBeTruthy()
    expect(summary.getByText('2')).toBeTruthy()
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    expect(onStart).toHaveBeenCalledExactlyOnceWith({ levelId: 'abandoned-factory', playerCount: 2, enemyMode: 'base' })
    expect(screen.getByRole('status')).toBeTruthy()
    await fireEvent.click(screen.getByRole('radio', { name: /Labyrinthe volcanique/ }))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('restaure une configuration et transmet les modifications suivantes', async () => {
    const onStart = vi.fn()
    render(Lobby, { onStart, initialConfig: { levelId: 'volcanic-labyrinth', playerCount: 2 } })
    const summary = within(screen.getByRole('complementary'))
    expect(summary.getByText('Labyrinthe volcanique')).toBeTruthy()
    expect(summary.getByText('2')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    await fireEvent.click(screen.getByRole('radio', { name: /Usine abandonnée/ }))
    await fireEvent.click(screen.getByRole('radio', { name: '1 joueur' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    expect(onStart).toHaveBeenCalledExactlyOnceWith({ levelId: 'abandoned-factory', playerCount: 1, enemyMode: 'base' })
  })

  it('revient au premier niveau si la configuration référence un niveau inconnu', async () => {
    const onStart = vi.fn()
    render(Lobby, { onStart, initialConfig: { levelId: 'inconnu', playerCount: 2 } })
    expect((screen.getByRole('radio', { name: /Terrain d'entraînement/ }) as HTMLInputElement).checked).toBe(true)
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    expect(onStart).toHaveBeenCalledExactlyOnceWith({ levelId: 'training-ground', playerCount: 2, enemyMode: 'base' })
  })
})

describe('Lobby — ennemis et seed', () => {
  const seedInput = () => screen.getByRole('textbox', { name: /Seed/ }) as HTMLInputElement
  const start = () => fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))

  it('propose les ennemis Classiques par défaut, avec une explication', () => {
    render(Lobby)
    expect((screen.getByRole('radio', { name: /Classiques/ }) as HTMLInputElement).checked).toBe(true)
    expect(screen.getByRole('radio', { name: /Adaptatifs/ })).toBeTruthy()
    expect(screen.getByRole('radio', { name: /RL/ })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Type d’ennemis' }).textContent).toMatch(/Classiques/)
  })

  it('prévient que les ennemis RL ne blessent pas au contact', async () => {
    render(Lobby)
    expect(screen.queryByText(/ne blessent pas au contact/)).toBeNull()
    await fireEvent.click(screen.getByRole('radio', { name: /RL/ }))
    expect(screen.getByText(/ne blessent pas au contact/)).toBeTruthy()
  })

  it.each([
    [/Adaptatifs/, 'adaptive'],
    [/RL/, 'rl'],
  ] as const)('transmet le mode d’ennemis choisi (%s)', async (name, enemyMode) => {
    const onStart = vi.fn()
    render(Lobby, { onStart })
    await fireEvent.click(screen.getByRole('radio', { name }))
    await start()
    expect(onStart).toHaveBeenCalledExactlyOnceWith({ levelId: 'training-ground', playerCount: 1, enemyMode })
  })

  it('seed vide : aucune seed transmise (partie aléatoire)', async () => {
    const onStart = vi.fn()
    render(Lobby, { onStart })
    expect(seedInput().value).toBe('')
    await fireEvent.input(seedInput(), { target: { value: '   ' } })
    await start()
    expect(onStart).toHaveBeenCalledExactlyOnceWith({ levelId: 'training-ground', playerCount: 1, enemyMode: 'base' })
  })

  it('seed remplie : transmise comme nombre entier', async () => {
    const onStart = vi.fn()
    render(Lobby, { onStart })
    await fireEvent.input(seedInput(), { target: { value: ' 1234 ' } })
    await start()
    expect(onStart).toHaveBeenCalledExactlyOnceWith({
      levelId: 'training-ground',
      playerCount: 1,
      enemyMode: 'base',
      seed: 1234,
    })
  })

  it.each(['abc', '12.5', '-3', '1e3', '99999999999999999999'])('seed invalide (%s) : refusée avec un message', async (value) => {
    const onStart = vi.fn()
    render(Lobby, { onStart })
    await fireEvent.input(seedInput(), { target: { value } })
    await start()
    expect(onStart).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(/entier/)
    expect(seedInput().getAttribute('aria-invalid')).toBe('true')

    await fireEvent.input(seedInput(), { target: { value: '7' } })
    expect(screen.queryByRole('alert')).toBeNull()
    await start()
    expect(onStart).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ seed: 7 }))
  })

  it('restaure le mode et la seed de la configuration précédente', async () => {
    const onStart = vi.fn()
    render(Lobby, { onStart, initialConfig: { levelId: 'training-ground', playerCount: 1, enemyMode: 'adaptive', seed: 42 } })
    expect((screen.getByRole('radio', { name: /Adaptatifs/ }) as HTMLInputElement).checked).toBe(true)
    expect(seedInput().value).toBe('42')
    await start()
    expect(onStart).toHaveBeenCalledExactlyOnceWith({
      levelId: 'training-ground',
      playerCount: 1,
      enemyMode: 'adaptive',
      seed: 42,
    })
  })

  it('« Défi du jour » remplit la seed du jour, transmise au départ', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 12, 15, 0))
    try {
      const onStart = vi.fn()
      render(Lobby, { onStart })
      await fireEvent.click(screen.getByRole('button', { name: 'Défi du jour' }))
      const expected = dailySeed(new Date(2026, 11, 12))
      expect(seedInput().value).toBe(String(expected))
      await start()
      expect(onStart.mock.lastCall?.[0].seed).toBe(expected)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Lobby — meilleurs temps', () => {
  beforeEach(() => clearHistory())

  const win = (overrides: Partial<GameRecord>): GameRecord => ({
    endedAt: '2026-12-12T18:00:00.000Z',
    levelId: 'training-ground',
    playerCount: 1,
    winnerId: 'p1',
    durationMs: 60_000,
    ...overrides,
  })

  const seedInput = () => screen.getByRole('textbox', { name: /Seed/ }) as HTMLInputElement
  const board = () => within(screen.getByRole('region', { name: 'Meilleurs temps' }))

  it('classe les victoires solo du niveau choisi, du plus rapide au plus lent, avec leur seed', async () => {
    recordGame(win({ durationMs: 95_000, seed: 11, endedAt: 'a' }))
    recordGame(win({ durationMs: 42_000, seed: 22, endedAt: 'b' }))
    recordGame(win({ durationMs: 10_000, winnerId: null, seed: 33, endedAt: 'c' }))
    recordGame(win({ durationMs: 5_000, levelId: 'abandoned-factory', seed: 44, endedAt: 'd' }))
    render(Lobby)

    const rows = board().getAllByRole('listitem')
    expect(rows.map((r) => r.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      expect.stringMatching(/0:42.*22/),
      expect.stringMatching(/1:35.*11/),
    ])

    await fireEvent.click(screen.getByRole('radio', { name: /Usine abandonnée/ }))
    expect(board().getAllByRole('listitem')).toHaveLength(1)
  })

  it('« Rejouer cette seed » remplit la seed', async () => {
    recordGame(win({ seed: 2024 }))
    render(Lobby)
    await fireEvent.click(board().getByRole('button', { name: /Rejouer la seed 2024/ }))
    expect(seedInput().value).toBe('2024')
  })

  it('peut se limiter au défi du jour', async () => {
    recordGame(win({ seed: dailySeed(new Date()), durationMs: 70_000 }))
    recordGame(win({ seed: 5, durationMs: 30_000 }))
    render(Lobby)
    expect(board().getAllByRole('listitem')).toHaveLength(2)

    await fireEvent.click(board().getByRole('checkbox', { name: 'Défi du jour seulement' }))
    expect(board().getAllByRole('listitem')).toHaveLength(1)
    expect(board().getByText(/1:10/)).toBeTruthy()
  })

  it('sans victoire solo, l’indique', () => {
    render(Lobby)
    expect(board().getByText(/Aucune victoire/)).toBeTruthy()
  })
})

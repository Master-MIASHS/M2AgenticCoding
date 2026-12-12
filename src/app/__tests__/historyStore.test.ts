// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameRecord } from '../historyStore.svelte'

// Avant tout import du module testé, qui lit localStorage à son chargement.
await vi.hoisted(async () => {
  const { installMemoryStorage } = await import('./memoryStorage')
  installMemoryStorage()
})

const KEY = 'boom:history'

// L'historique est lu dans localStorage au chargement du module : on le recharge à chaque test.
async function freshModule() {
  vi.resetModules()
  return import('../historyStore.svelte')
}

function game(overrides: Partial<GameRecord> = {}): GameRecord {
  return {
    endedAt: '2026-11-17T18:00:00.000Z',
    levelId: 'training-ground',
    playerCount: 2,
    winnerId: 'p1',
    durationMs: 65_000,
    ...overrides,
  }
}

beforeEach(() => localStorage.clear())

describe('historyStore', () => {
  it('démarre vide sans historique enregistré', async () => {
    const { history } = await freshModule()
    expect(history).toEqual([])
  })

  it('enregistre une partie, la plus récente en premier', async () => {
    const { history, recordGame } = await freshModule()
    recordGame(game({ endedAt: '2026-11-17T18:00:00.000Z' }))
    recordGame(game({ endedAt: '2026-11-17T18:05:00.000Z', winnerId: 'p2' }))

    expect(history.map((g) => g.winnerId)).toEqual(['p2', 'p1'])
    expect(JSON.parse(localStorage.getItem(KEY)!)).toHaveLength(2)
  })

  it('relit l’historique enregistré', async () => {
    localStorage.setItem(KEY, JSON.stringify([game({ winnerId: 'p2' })]))
    const { history } = await freshModule()
    expect(history).toEqual([game({ winnerId: 'p2' })])
  })

  it('ne garde que les MAX_GAMES dernières parties', async () => {
    const { history, recordGame, MAX_GAMES } = await freshModule()
    for (let i = 0; i < MAX_GAMES + 5; i += 1) {
      recordGame(game({ endedAt: new Date(Date.UTC(2026, 10, 17, 18, i)).toISOString() }))
    }

    expect(history).toHaveLength(MAX_GAMES)
    expect(history[0].endedAt).toBe(new Date(Date.UTC(2026, 10, 17, 18, MAX_GAMES + 4)).toISOString())
  })

  it('ignore un contenu illisible et les entrées mal formées', async () => {
    localStorage.setItem(KEY, '{pas du json')
    expect((await freshModule()).history).toEqual([])

    localStorage.setItem(KEY, JSON.stringify([game(), { levelId: 42 }, null]))
    expect((await freshModule()).history).toEqual([game()])
  })

  it('efface l’historique', async () => {
    const { history, recordGame, clearHistory } = await freshModule()
    recordGame(game())
    clearHistory()

    expect(history).toEqual([])
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([])
  })

  it('classe une fin sans vainqueur en défaite en solo, en égalité à plusieurs', async () => {
    const { outcomeOf } = await freshModule()
    expect(outcomeOf(game({ winnerId: 'p1' }))).toBe('victory')
    expect(outcomeOf(game({ winnerId: null, playerCount: 1 }))).toBe('defeat')
    expect(outcomeOf(game({ winnerId: null, playerCount: 2 }))).toBe('draw')
  })

  it('compte les victoires par joueur, les défaites et les égalités', async () => {
    const { summarize } = await freshModule()
    const summary = summarize([
      game({ winnerId: 'p1' }),
      game({ winnerId: 'p2' }),
      game({ winnerId: 'p1' }),
      game({ winnerId: null, playerCount: 1 }),
      game({ winnerId: null, playerCount: 2 }),
    ])

    expect(summary).toEqual({ games: 5, winsByPlayer: { p1: 2, p2: 1 }, defeats: 1, draws: 1 })
  })

  describe('bilan de partie (champs optionnels)', () => {
    const detailed = (): GameRecord =>
      game({
        playerCount: 1,
        winnerId: null,
        deathCause: 'trap',
        enemiesKilled: 2,
        cratesDestroyed: 7,
        itemsPicked: 3,
        seed: 1234,
        enemyMode: 'adaptive',
      })

    it('enregistre et relit cause de la mort, statistiques, seed et mode des ennemis', async () => {
      const { recordGame } = await freshModule()
      recordGame(detailed())

      expect((await freshModule()).history).toEqual([detailed()])
    })

    it('charge toujours un historique ancien, sans ces champs', async () => {
      const old = { endedAt: '2026-11-17T18:00:00.000Z', levelId: 'training-ground', playerCount: 1, winnerId: 'p1', durationMs: 1000 }
      localStorage.setItem(KEY, JSON.stringify([old]))

      expect((await freshModule()).history).toEqual([old])
    })

    it('écarte une entrée dont un champ optionnel est mal formé', async () => {
      localStorage.setItem(
        KEY,
        JSON.stringify([detailed(), game({ seed: 'abc' as unknown as number }), game({ deathCause: 'chute' as never })]),
      )

      expect((await freshModule()).history).toEqual([detailed()])
    })
  })
})

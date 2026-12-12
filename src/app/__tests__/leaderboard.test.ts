import { describe, expect, it } from 'vitest'
import type { GameRecord } from '../historyStore.svelte'
import { BEST_TIMES_LIMIT, bestTimes, dailySeed } from '../leaderboard'

function game(overrides: Partial<GameRecord> = {}): GameRecord {
  return {
    endedAt: '2026-12-12T18:00:00.000Z',
    levelId: 'training-ground',
    playerCount: 1,
    winnerId: 'p1',
    durationMs: 60_000,
    seed: 42,
    ...overrides,
  }
}

describe('bestTimes — classement du plus rapide', () => {
  it('ne garde que les victoires solo du niveau, triées par durée croissante', () => {
    const records = [
      game({ durationMs: 90_000, endedAt: 'a' }),
      game({ durationMs: 30_000, endedAt: 'b' }),
      game({ durationMs: 10_000, winnerId: null, endedAt: 'défaite' }),
      game({ durationMs: 5_000, playerCount: 2, endedAt: 'duel' }),
      game({ durationMs: 1_000, levelId: 'abandoned-factory', endedAt: 'autre niveau' }),
      game({ durationMs: 45_000, endedAt: 'c' }),
    ]

    expect(bestTimes(records, 'training-ground').map((r) => r.endedAt)).toEqual(['b', 'c', 'a'])
  })

  it('limite le classement au top 5', () => {
    const records = Array.from({ length: 8 }, (_, i) => game({ durationMs: (8 - i) * 1000, endedAt: String(i) }))

    const top = bestTimes(records, 'training-ground')
    expect(BEST_TIMES_LIMIT).toBe(5)
    expect(top.map((r) => r.durationMs)).toEqual([1000, 2000, 3000, 4000, 5000])
  })

  it('peut se limiter à une seed (défi du jour)', () => {
    const records = [game({ seed: 1, durationMs: 1000 }), game({ seed: 7, durationMs: 2000 }), game({ seed: undefined })]

    expect(bestTimes(records, 'training-ground', { seed: 7 }).map((r) => r.seed)).toEqual([7])
  })

  it('accepte un historique ancien sans seed', () => {
    const old = game()
    delete old.seed
    expect(bestTimes([old], 'training-ground')).toHaveLength(1)
  })
})

describe('dailySeed — seed du défi du jour', () => {
  it('est la même toute la journée (date locale)', () => {
    expect(dailySeed(new Date(2026, 11, 12, 0, 1))).toBe(dailySeed(new Date(2026, 11, 12, 23, 59)))
  })

  it('change d’un jour à l’autre', () => {
    const seeds = new Set(Array.from({ length: 30 }, (_, i) => dailySeed(new Date(2026, 11, 1 + i))))
    expect(seeds.size).toBe(30)
  })

  it('est un entier positif, accepté comme seed par le Lobby', () => {
    const seed = dailySeed(new Date(2026, 11, 12))
    expect(Number.isSafeInteger(seed)).toBe(true)
    expect(seed).toBeGreaterThanOrEqual(0)
  })

  it('est déterministe', () => {
    expect(dailySeed(new Date(2026, 0, 2))).toBe(dailySeed(new Date(2026, 0, 2)))
  })
})

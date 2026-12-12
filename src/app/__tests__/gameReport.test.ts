import { describe, expect, it } from 'vitest'
import type { GameState } from '../../../types/GameState'
import type { Player } from '../../../types/Player'
import { createEmptyMap } from '../../generation/grid'
import { deathCauseLabel, playerReports } from '../gameReport'

function player(id: string, overrides: Partial<Player> = {}): Player {
  return { id, position: { x: 1, y: 1 }, direction: 'down', speed: 1, alive: true, ...overrides }
}

function state(players: Player[], stats?: GameState['stats']): GameState {
  return { map: createEmptyMap(5, 5), players, bombs: [], explosions: [], tick: 12, status: 'lost', stats }
}

describe('playerReports — bilan de fin de partie lu dans le GameState', () => {
  it('donne, par joueur, la cause de la mort et les statistiques du Core (clé absente = 0)', () => {
    const final = state(
      [player('p1', { alive: false, deathCause: 'enemy', deathSourceId: 'g1' }), player('p2')],
      { enemiesKilled: { p1: 2 }, cratesDestroyed: { p1: 5, p2: 1 }, itemsPicked: { p2: 3 } },
    )

    expect(playerReports(final)).toEqual([
      { playerId: 'p1', deathCause: 'enemy', deathSourceId: 'g1', enemiesKilled: 2, cratesDestroyed: 5, itemsPicked: 0 },
      { playerId: 'p2', enemiesKilled: 0, cratesDestroyed: 1, itemsPicked: 3 },
    ])
  })

  it('sans statistiques suivies, compte zéro partout', () => {
    expect(playerReports(state([player('p1')]))).toEqual([
      { playerId: 'p1', enemiesKilled: 0, cratesDestroyed: 0, itemsPicked: 0 },
    ])
  })
})

describe('deathCauseLabel — cause de la mort en français', () => {
  it.each([
    ['explosion', 'p2', 'Soufflé par une explosion'],
    ['explosion', 'p1', 'Pris dans sa propre bombe'],
    ['enemy', 'g1', 'Touché par un ennemi'],
    ['sudden-death', undefined, 'Écrasé par la mort subite'],
    ['trap', 'trap', 'Victime d’une caisse piégée'],
  ] as const)('%s (source %s) → %s', (cause, source, label) => {
    expect(deathCauseLabel({ playerId: 'p1', deathCause: cause, deathSourceId: source })).toBe(label)
  })
})

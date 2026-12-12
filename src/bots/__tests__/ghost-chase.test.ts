/**
 * Tests de poursuite du Ghost en partie — équipe Bots/IA
 *
 * Ce que ces tests figurent, sur le VRAI Core (`stepEnemies` + `tick`) :
 *  - le Ghost traverse une caisse (WALL_DESTRUCTIBLE) pour atteindre le
 *    joueur : le Core honore `can_pass_through_destructible_wall`, le
 *    pilote ne la retire plus de la vue ;
 *  - devant un mur indestructible, il ne fait plus d'allers-retours
 *    (A→B→A→B) : quand le pas glouton est bloqué, il suit le plus court
 *    chemin (`firstStepTowards`) et finit par atteindre le joueur ;
 *  - une bombe ou un autre ennemi sur le pas glouton est contourné au lieu
 *    de coller le Ghost à l'obstacle.
 */

import { describe, expect, it } from 'vitest'

import type { BotEntity, BotGameState } from '../../../types/BotStrategy'
import { TileType } from '../../../types/Map'
import type { GameMap, Tile } from '../../../types/Map'
import type { GameState } from '../../../types/GameState'
import type { Player } from '../../../types/Player'
import type { Position } from '../../../types/Position'
import { tick } from '../../core/actions'
import { createInitialState } from '../../core/state'
import { createEnemyMemory, stepEnemies } from '../driver'
import { createAdaptiveGhost } from '../strategies/AdaptiveGhostBot'
import { createGhost, GhostBotStrategy } from '../strategies/GhostBot'

/** Carte rectangulaire : murs sur le pourtour + murs intérieurs optionnels. */
function carte(
  width: number,
  height: number,
  murs: readonly Position[] = [],
  caisses: readonly Position[] = [],
): GameMap {
  const tiles: Tile[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      x === 0 || x === width - 1 || y === 0 || y === height - 1
        ? TileType.WALL
        : TileType.FLOOR,
    ),
  )
  for (const { x, y } of murs) tiles[y][x] = TileType.WALL
  for (const { x, y } of caisses) tiles[y][x] = TileType.WALL_DESTRUCTIBLE
  return { width, height, tiles, spawnPoints: [] }
}

function joueur(x: number, y: number): Player {
  return { id: 'humain', position: { x, y }, direction: 'right', speed: 1, alive: true }
}

const distance = (a: Position, b: Position) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
const cle = (p: Position) => `${p.x},${p.y}`

/**
 * Joue jusqu'à `ticks` tours (ou la fin de manche) et renvoie les positions
 * successives du Ghost, départ compris.
 */
function poursuite(state: GameState, ghostId: string, ticks: number) {
  const memory = createEnemyMemory()
  const positions: Position[] = [state.enemies!.find((e) => e.id === ghostId)!.position]
  let courant = state
  for (let t = 0; t < ticks && courant.status === 'playing'; t += 1) {
    courant = tick(stepEnemies(courant, { tick: t, memory }))
    positions.push(courant.enemies!.find((e) => e.id === ghostId)!.position)
  }
  return { positions, final: courant }
}

/** Le joueur a-t-il été atteint (contact sur sa case, ou mort du contact) ? */
function atteint(final: GameState, positions: readonly Position[], cible: Position): boolean {
  const surLaCase = positions.some((p) => p.x === cible.x && p.y === cible.y)
  const mort = !final.players.find((p) => p.id === 'humain')!.alive
  return surLaCase || mort
}

/** Y a-t-il une séquence A→B→A→B dans le trajet ? */
function allersRetours(positions: readonly Position[]): string | null {
  for (let i = 0; i + 3 < positions.length; i += 1) {
    const [a, b, c, d] = positions.slice(i, i + 4).map(cle)
    if (a !== b && a === c && b === d) return `${a} → ${b} → ${c} → ${d}`
  }
  return null
}

const FANTOMES = [
  ['ghost', createGhost],
  ['adaptive-ghost', createAdaptiveGhost],
] as const

describe.each(FANTOMES)('« %s » en partie (vrai Core)', (_nom, fabrique) => {
  it('traverse une caisse qui le sépare du joueur et l’atteint', () => {
    // Couloir d'une case de haut : la caisse en x=4 est le SEUL passage.
    const cible = { x: 7, y: 1 }
    const state = createInitialState(
      carte(9, 3, [], [{ x: 4, y: 1 }]),
      [joueur(cible.x, cible.y)],
      [fabrique('g', { x: 1, y: 1 })],
    )

    const { positions, final } = poursuite(state, 'g', 12)

    expect(positions.map(cle)).toContain('4,1')
    expect(atteint(final, positions, cible), positions.map(cle).join(' | ')).toBe(true)
  })

  it('contourne un mur indestructible sans allers-retours et atteint le joueur', () => {
    // Mur plein en x=4 de y=1 à y=4 : seul passage par le bas (y=5).
    const cible = { x: 6, y: 2 }
    const depart = { x: 2, y: 2 }
    const murs = [1, 2, 3, 4].map((y) => ({ x: 4, y }))
    const state = createInitialState(
      carte(9, 7, murs),
      [joueur(cible.x, cible.y)],
      [fabrique('g', depart)],
    )

    const { positions, final } = poursuite(state, 'g', 20)
    const trajet = positions.map(cle).join(' | ')

    expect(allersRetours(positions), trajet).toBeNull()
    expect(Math.min(...positions.map((p) => distance(p, cible)))).toBeLessThan(
      distance(depart, cible),
    )
    expect(atteint(final, positions, cible), trajet).toBe(true)
  })
})

describe('GhostBotStrategy — obstacles mobiles sur le pas glouton', () => {
  function vue(map: GameMap, monstres: BotEntity[], extra: Partial<BotGameState> = {}) {
    return {
      map,
      players: [{ id: 'humain', position: { x: 5, y: 2 }, alive: true }],
      monsters: monstres,
      tick: 0,
      ...extra,
    } satisfies BotGameState
  }

  it('ne fonce pas dans une bombe : il la contourne', () => {
    const state = vue(carte(7, 5), [createGhost('g', { x: 1, y: 2 })], {
      bombs: [{ id: 'b', ownerId: 'x', position: { x: 2, y: 2 }, range: 1, timer: 3 }],
    })

    expect(['up', 'down']).toContain(GhostBotStrategy.decide(state, 'g').direction)
  })

  it('ne fonce pas dans un autre ennemi : il le contourne', () => {
    const state = vue(carte(7, 5), [
      createGhost('g', { x: 1, y: 2 }),
      createGhost('autre', { x: 2, y: 2 }),
    ])

    expect(['up', 'down']).toContain(GhostBotStrategy.decide(state, 'g').direction)
  })

  it('va droit vers le joueur en terrain dégagé (caractère conservé)', () => {
    const state = vue(carte(7, 5), [createGhost('g', { x: 1, y: 2 })])

    expect(GhostBotStrategy.decide(state, 'g').direction).toBe('right')
  })
})

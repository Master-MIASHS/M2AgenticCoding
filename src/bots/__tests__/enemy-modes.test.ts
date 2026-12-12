/**
 * Modes d'ennemis (base / adaptatif / RL) — équipe Bots/IA
 *
 * Le Lobby propose trois modes d'ennemis et appelle `spawnBot` avec la
 * clé du mode (`ghost`, `adaptive-ghost`, `rl-ghost`...). Ces tests
 * verrouillent :
 *
 *  1. `enemyTypeFor(base, mode)` renvoie, pour les 6 types × 3 modes,
 *     une clé que `spawnBot` sait créer ;
 *  2. les quatre adaptatifs orchestrés (bomber, slime, sprinter,
 *     gardien) sont instanciables par `spawnBot`, avec le marqueur
 *     `variant: 'adaptative'` et les stats de leur fiche de base ;
 *  3. en partie (`stepEnemies` + `tick`), ces adaptatifs bougent et
 *     finissent par toucher le joueur sur une petite carte.
 */

import { describe, expect, it } from 'vitest'

import { TileType } from '../../../types/Map'
import type { GameMap, Tile } from '../../../types/Map'
import type { Player } from '../../../types/Player'
import type { Position } from '../../../types/Position'
import { tick } from '../../core/actions'
import { createInitialState } from '../../core/state'
import { createEnemyMemory, stepEnemies } from '../driver'
import {
  BASE_ENEMY_TYPES,
  ENEMY_MODES,
  enemyTypeFor,
  spawnBot,
  spawnableBotTypes,
} from '../registry'

const ADAPTATIFS_ORCHESTRES = [
  'adaptive-bomber',
  'adaptive-slime',
  'adaptive-sprinter',
  'adaptive-gardien',
] as const

/** Durée d'un tick de partie, en ms (DEFAULT_TICK_MS de GameController). */
const TICK_MS = 1000

/** Carte rectangulaire : murs sur le pourtour, sol à l'intérieur. */
function carte(width: number, height: number): GameMap {
  const tiles: Tile[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      x === 0 || x === width - 1 || y === 0 || y === height - 1
        ? TileType.WALL
        : TileType.FLOOR,
    ),
  )
  return { width, height, tiles, spawnPoints: [] }
}

function joueur(x: number, y: number): Player {
  return { id: 'humain', position: { x, y }, direction: 'right', speed: 1, alive: true }
}

describe('enemyTypeFor', () => {
  it('couvre les six types de base et les trois modes', () => {
    expect([...BASE_ENEMY_TYPES].sort()).toEqual([
      'bomber',
      'gardien',
      'ghost',
      'slime',
      'sprinter',
      'tracker',
    ])
    expect([...ENEMY_MODES]).toEqual(['base', 'adaptive', 'rl'])
  })

  it('renvoie une clé instanciable par spawnBot pour chaque type × mode', () => {
    const spawnables = spawnableBotTypes()
    for (const base of BASE_ENEMY_TYPES) {
      for (const mode of ENEMY_MODES) {
        const type = enemyTypeFor(base, mode)
        expect(spawnables, `${base} × ${mode}`).toContain(type)
        expect(spawnBot(type, `e-${type}`, { x: 1, y: 1 }).type).toBe(type)
      }
    }
  })

  it('suit les préfixes du registre', () => {
    expect(enemyTypeFor('ghost', 'base')).toBe('ghost')
    expect(enemyTypeFor('bomber', 'adaptive')).toBe('adaptive-bomber')
    expect(enemyTypeFor('slime', 'rl')).toBe('rl-slime')
  })
})

describe.each(ADAPTATIFS_ORCHESTRES)('adaptatif orchestré « %s »', (type) => {
  it('est instanciable par spawnBot, marqué adaptatif, avec les stats de sa fiche', () => {
    expect(spawnableBotTypes()).toContain(type)

    const entite = spawnBot(type, `e-${type}`, { x: 2, y: 3 })
    const base = spawnBot(type.replace('adaptive-', ''), 'b', { x: 2, y: 3 })

    expect(entite).toMatchObject({ id: `e-${type}`, type, position: { x: 2, y: 3 }, alive: true })
    expect(entite.variant).toBe('adaptative')
    expect(entite.stats).toEqual(base.stats)
    expect(entite.abilities).toEqual(base.abilities)
    expect(entite.difficulty).toBe(base.difficulty)
  })

  it('bouge et finit par toucher le joueur sur une petite carte', () => {
    // Petite carte et départ proche : le Slime ne s'agresse qu'à moins
    // de 6 cases (Manhattan), et le contact (#264) tue le joueur.
    // `dt` = durée réelle d'un tick de GameController (DEFAULT_TICK_MS,
    // 1000 ms) : la feinte du Sprinter adaptatif et les temps de
    // récupération sont exprimés en ms.
    const depart: Position = { x: 1, y: 1 }
    const memory = createEnemyMemory()
    let state = createInitialState(carte(7, 5), [joueur(4, 3)], [spawnBot(type, `e-${type}`, depart)])
    let abouge = false

    for (let t = 0; t < 40 && state.status === 'playing'; t += 1) {
      state = tick(stepEnemies(state, { tick: t, memory, dt: TICK_MS }))
      const moi = state.enemies!.find((e) => e.id === `e-${type}`)!
      if (moi.position.x !== depart.x || moi.position.y !== depart.y) abouge = true
    }

    expect(abouge, 'l’ennemi doit bouger').toBe(true)
    expect(state.players[0].alive, 'et finir par toucher le joueur').toBe(false)
  })
})

describe('Sprinter de base', () => {
  it('charge jusque sur la case du joueur au lieu de s’y sonner (contact #264)', () => {
    // La charge s'arrêtait devant un joueur comme devant un mur : le
    // Sprinter restait sonné à côté de lui, sans jamais le toucher.
    const memory = createEnemyMemory()
    let state = createInitialState(carte(7, 5), [joueur(4, 3)], [
      spawnBot('sprinter', 's', { x: 1, y: 3 }),
    ])

    for (let t = 0; t < 10 && state.status === 'playing'; t += 1) {
      state = tick(stepEnemies(state, { tick: t, memory, dt: TICK_MS }))
    }

    expect(state.players[0].alive).toBe(false)
  })
})

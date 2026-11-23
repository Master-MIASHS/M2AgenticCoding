/**
 * Ghost et Tracker adaptatifs en vraie partie — équipe Bots/IA
 *
 * Le point de la revue de PR #198 : le brain adaptatif est muté à
 * chaque décision, alors que l'entité vit dans `state.enemies`, que le
 * Core traite comme immuable. Ces tests font tourner `stepEnemies` sur
 * plusieurs ticks avec des entités créées par `spawnBot` (elles portent
 * donc un brain) et vérifient :
 *
 *  1. l'état reçu par le pilote n'est PAS muté — le brain vit dans la
 *     mémoire du pilote (`EnemyMemory.adaptiveBrains`), cloné au premier
 *     tick et jamais partagé avec l'entité ;
 *  2. les ennemis continuent d'approcher le joueur.
 */

import { describe, expect, it } from 'vitest'

import type { BotEntity } from '../../../types/BotStrategy'
import { TileType } from '../../../types/Map'
import type { GameMap, Tile } from '../../../types/Map'
import type { Player } from '../../../types/Player'
import type { Position } from '../../../types/Position'
import { tick } from '../../core/actions'
import { createInitialState } from '../../core/state'
import { createEnemyMemory, stepEnemies, type AdaptiveBrain } from '../driver'
import { spawnBot } from '../registry'

const TYPES_ADAPTATIFS = ['ghost', 'tracker'] as const

/** Carte rectangulaire : murs sur le pourtout, sol à l'intérieur. */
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

function joueur(id: string, x: number, y: number): Player {
  return { id, position: { x, y }, direction: 'right', speed: 1, alive: true }
}

function distance(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

describe.each(TYPES_ADAPTATIFS)('ennemi adaptatif « %s » en partie', (type) => {
  it('ne mute pas l’état reçu : le brain vit dans la mémoire du pilote', () => {
    const monstre = spawnBot(type, `ennemi-${type}`, { x: 1, y: 1 })
    const porteur = monstre as BotEntity & { brain?: AdaptiveBrain }
    const state = createInitialState(carte(11, 9), [joueur('humain', 9, 7)], [monstre])
    const avant = JSON.stringify(state)

    const memory = createEnemyMemory()
    for (let t = 0; t < 6; t += 1) {
      // Rejouer sur le MÊME état à chaque tick : si le brain était
      // partagé avec l'entité, chaque décision le muterait en cachette
      // et l'état du Core changerait.
      stepEnemies(state, { tick: t, memory })
    }

    expect(JSON.stringify(state)).toBe(avant)

    // Le brain de l'entité est resté vierge…
    expect(porteur.brain?.player.samples).toHaveLength(0)
    // …alors que l'exemplaire du pilote a observé le joueur.
    expect(memory.adaptiveBrains.get(`ennemi-${type}`)?.player.samples.length).toBeGreaterThan(1)
  })

  it('se rapproche du joueur sur quelques ticks', () => {
    const memory = createEnemyMemory()
    let state = createInitialState(
      carte(11, 9),
      [joueur('humain', 9, 7)],
      [spawnBot(type, `ennemi-${type}`, { x: 1, y: 1 })],
    )
    const depart = distance({ x: 1, y: 1 }, { x: 9, y: 7 })

    for (let t = 0; t < 12; t += 1) {
      state = tick(stepEnemies(state, { tick: t, memory }))
    }

    const arrivee = distance(state.enemies!.find((e) => e.id === `ennemi-${type}`)!.position, {
      x: 9,
      y: 7,
    })
    expect(arrivee, `distance ${depart} -> ${arrivee}`).toBeLessThan(depart)
  })
})

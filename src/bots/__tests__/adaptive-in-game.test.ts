/**
 * Ennemis adaptatifs en vraie partie — équipe Bots/IA
 *
 * Le point de la revue de PR #198 : le brain adaptatif est muté à
 * chaque décision, alors que l'entité vit dans `state.enemies`, que le
 * Core traite comme immuable. Ces tests font tourner `stepEnemies` sur
 * plusieurs ticks et vérifient :
 *
 *  1. l'état reçu par le pilote n'est PAS muté — le brain vit dans la
 *     mémoire du pilote, jamais dans l'entité ;
 *  2. les ennemis continuent d'approcher le joueur ;
 *  3. le marqueur `variant` (#256) est conservé là où le rendu le lira
 *     (#250) : entité du GameState (Ghost/Tracker) ou magasin du pilote
 *     (orchestrés).
 *
 * Deux voies sont couvertes, sur les versions ADAPTATIVES (clés
 * `adaptive-*`, mode #198) :
 *  - Ghost et Tracker, par le contrat `BotStrategy` (`spawnBot` crée
 *    l'entité sous sa clé `adaptive-`, le brain est cloné dans
 *    `EnemyMemory.adaptiveBrains`) ;
 *  - Bomber, Sprinter, Gardien et Slime, par la voie orchestrée :
 *    `spawnBot` ne les connaît pas, l'entité est un littéral
 *    `BotEntity` simple sous sa clé `adaptive-` — le brain est créé
 *    dans le magasin orchestré de la mémoire du pilote au premier
 *    tick.
 */

import { describe, expect, it } from 'vitest'

import type { BotEntity } from '../../../types/BotStrategy'
import { TileType } from '../../../types/Map'
import type { GameMap, Tile } from '../../../types/Map'
import type { Player } from '../../../types/Player'
import type { Position } from '../../../types/Position'
import { tick } from '../../core/actions'
import { createInitialState } from '../../core/state'
import { baseTypeOf } from '../rl/definitions'
import { createEnemyMemory, stepEnemies, type AdaptiveBrain } from '../driver'
import { spawnBot } from '../registry'

const TYPES_ADAPTATIFS = ['adaptive-ghost', 'adaptive-tracker'] as const

/** Les quatre types adaptatifs pilotés par la voie orchestrée du pilote. */
const TYPES_ORCHESTRES = ['adaptive-bomber', 'adaptive-sprinter', 'adaptive-gardien', 'adaptive-slime'] as const

/**
 * `spawnBot` ne connaît que Ghost et Tracker : les quatre types
 * orchestrés n'ont pas de définition dans `BOT_REGISTRY`. Le littéral
 * `BotEntity` suffit — le pilote crée son état propre (mode, bouclier,
 * brain) dans la mémoire au premier tick, il ne lit rien d'autre de
 * l'entité que son identifiant, son type, sa position et sa vie.
 */
function ennemiOrchestre(type: string, id: string, position: Position): BotEntity {
  return {
    id,
    type,
    difficulty: 'Moyen',
    position,
    stats: { speed: 1, hp: 1, damage: 1 },
    abilities: [],
    alive: true,
  }
}

/**
 * Où le pilote garde l'état de chaque type orchestré : les versions
 * adaptatives ont leur magasin dédié (seules elles portent un brain).
 */
const MAGASIN: Record<
  string,
  'adaptiveBombers' | 'adaptiveSprinters' | 'adaptiveGuardians' | 'adaptiveSlimes'
> = {
  'adaptive-bomber': 'adaptiveBombers',
  'adaptive-sprinter': 'adaptiveSprinters',
  'adaptive-gardien': 'adaptiveGuardians',
  'adaptive-slime': 'adaptiveSlimes',
}

/**
 * Positions de départ : le Slime réagit seulement à moins de 6 cases
 * (Manhattan) — (2,2) → (6,4) tombe juste à la frontière, sinon il ne
 * s'agresse jamais dans ces tests. Les autres partent de (1,1) vers
 * (9,7), comme les tests ci-dessus.
 */
function departOrchestre(type: string): { ennemi: Position; joueur: Position } {
  return baseTypeOf(type) === 'slime'
    ? { ennemi: { x: 2, y: 2 }, joueur: { x: 6, y: 4 } }
    : { ennemi: { x: 1, y: 1 }, joueur: { x: 9, y: 7 } }
}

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

  it('conserve le marqueur adaptatif sur l’entité du GameState après des ticks (#256)', () => {
    let state = createInitialState(
      carte(11, 9),
      [joueur('humain', 9, 7)],
      [spawnBot(type, `ennemi-${type}`, { x: 1, y: 1 })],
    )

    const memory = createEnemyMemory()
    for (let t = 0; t < 6; t += 1) {
      state = stepEnemies(state, { tick: t, memory })
    }

    // Le rendu lit `BotEntity.variant` dans le GameState (#250) : le
    // pilote déplace l'ennemi par copie (`{ ...e, position }`), le
    // marqueur doit survivre aux ticks — le test du registre ne couvre
    // que le spawn frais.
    const entite = state.enemies!.find((e) => e.id === `ennemi-${type}`)!
    expect(entite.variant).toBe('adaptative')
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

describe.each(TYPES_ORCHESTRES)('ennemi orchestré « %s » en partie', (type) => {
  it('ne mute pas l’état reçu : le brain vit dans la mémoire du pilote', () => {
    const { ennemi: position, joueur: positionJoueur } = departOrchestre(type)
    const ennemi = ennemiOrchestre(type, `ennemi-${type}`, position)
    const state = createInitialState(
      carte(11, 9),
      [joueur('humain', positionJoueur.x, positionJoueur.y)],
      [ennemi],
    )
    const avant = JSON.stringify(state)

    const memory = createEnemyMemory()
    for (let t = 0; t < 6; t += 1) {
      // Rejouer sur le MÊME état à chaque tick : si le brain était
      // partagé avec l'état, chaque décision le muterait en cachette.
      stepEnemies(state, { tick: t, memory })
    }

    expect(JSON.stringify(state)).toBe(avant)

    // L'entité ne porte pas de brain (BotEntity n'a pas ce champ)…
    expect((ennemi as { brain?: unknown }).brain).toBeUndefined()
    // …il est dans le magasin orchestré de la mémoire du pilote, et il
    // a observé le joueur.
    expect(
      memory.orchestrated[MAGASIN[type]].get(`ennemi-${type}`)?.brain.player.samples.length,
    ).toBeGreaterThan(1)
  })

  it('pose le marqueur adaptatif sur l’entité du magasin piloté (#256)', () => {
    const { ennemi: position, joueur: positionJoueur } = departOrchestre(type)
    const state = createInitialState(
      carte(11, 9),
      [joueur('humain', positionJoueur.x, positionJoueur.y)],
      [ennemiOrchestre(type, `ennemi-${type}`, position)],
    )

    const memory = createEnemyMemory()
    for (let t = 0; t < 2; t += 1) {
      stepEnemies(state, { tick: t, memory })
    }

    // L'entité du GameState ne porte pas le champ (le pilote garde son
    // état propre, jamais dans l'état) : c'est l'exemplaire du magasin
    // orchestré, créé au premier tick, qui porte le marqueur — miroir
    // de `BotEntity.variant` (#256).
    expect(memory.orchestrated[MAGASIN[type]].get(`ennemi-${type}`)?.variant).toBe('adaptative')
  })

  it('se rapproche du joueur sur quelques ticks', () => {
    const { ennemi: position, joueur: positionJoueur } = departOrchestre(type)
    const memory = createEnemyMemory()
    let state = createInitialState(
      carte(11, 9),
      [joueur('humain', positionJoueur.x, positionJoueur.y)],
      [ennemiOrchestre(type, `ennemi-${type}`, position)],
    )
    const depart = distance(position, positionJoueur)

    for (let t = 0; t < 12; t += 1) {
      state = tick(stepEnemies(state, { tick: t, memory }))
    }

    const arrivee = distance(
      state.enemies!.find((e) => e.id === `ennemi-${type}`)!.position,
      positionJoueur,
    )
    expect(arrivee, `distance ${depart} -> ${arrivee}`).toBeLessThan(depart)
  })
})

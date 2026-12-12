/**
 * Tests du pilote d'ennemis — équipe Bots/IA
 *
 * Ce que ces tests doivent prouver, parce que c'est le reproche d'origine
 * (#147, #199) : branché ainsi, un ennemi BOUGE VRAIMENT en partie, et il
 * se rapproche du joueur au lieu de tourner en rond.
 *
 * Les ennemis sont lus dans `state.enemies`, champ ajouté par #207.
 */

import { describe, expect, it } from 'vitest'

import type { BotEntity } from '../../../types/BotStrategy'
import { TileType } from '../../../types/Map'
import type { GameMap, Tile } from '../../../types/Map'
import type { GameState } from '../../../types/GameState'
import type { Player } from '../../../types/Player'
import type { Position } from '../../../types/Position'
import { movePlayer as corePlayerMove, tick } from '../../core/actions'
import { createInitialState } from '../../core/state'
import { BOMB_FUSION_TICKS } from '../../objects/config'
import { ORCHESTRATED_TYPES } from '../deps'
import {
  CAPACITES_NON_HONOREES_PAR_LE_CORE,
  applyEnemyBomb,
  applyEnemyMove,
  canEnemyMoveTo,
  createEnemyMemory,
  enemyRefs,
  stepEnemies,
  toBotGameState,
} from '../driver'
import { registeredBotTypes } from '../registry'
import { takeShieldHit } from '../strategies/gardienBot'

/** Carte rectangulaire : murs sur le pourtour, sol à l'intérieur. */
function carte(width: number, height: number, destructibles: readonly Position[] = []): GameMap {
  const tiles: Tile[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      x === 0 || x === width - 1 || y === 0 || y === height - 1
        ? TileType.WALL
        : TileType.FLOOR,
    ),
  )
  for (const { x, y } of destructibles) tiles[y][x] = TileType.WALL_DESTRUCTIBLE
  return { width, height, tiles, spawnPoints: [] }
}

function joueur(id: string, x: number, y: number): Player {
  return { id, position: { x, y }, direction: 'right', speed: 1, alive: true }
}

/**
 * Ennemi de test, construit à la main : `spawnBot` ne connaît que les
 * types du registre, pas les quatre types orchestrés.
 */
function ennemi(type: string, x: number, y: number, id = `enemy-${type}-1`): BotEntity {
  return {
    id,
    type,
    difficulty: 'Moyen',
    position: { x, y },
    stats: { speed: 1, hp: 1, damage: 1 },
    abilities: type === 'ghost' ? ['can_pass_through_destructible_wall'] : ['none'],
    alive: true,
  }
}

function distance(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

/** Tous les types jouables, par les deux voies. */
const TOUS_LES_TYPES = [...registeredBotTypes(), ...ORCHESTRATED_TYPES]

/* ================================================================
 * 1. LE CŒUR : LES ENNEMIS BOUGENT, ET ILS APPROCHENT
 * ================================================================ */

describe.each(TOUS_LES_TYPES)('ennemi « %s » en partie', (type) => {
  const id = `enemy-${type}-1`

  it('quitte sa case de départ', () => {
    const memory = createEnemyMemory()
    let state = createInitialState(carte(11, 9), [joueur('humain', 9, 7)], [ennemi(type, 1, 1)])

    for (let t = 0; t < 10; t += 1) {
      state = tick(stepEnemies(state, { tick: t, memory }))
    }

    expect(state.enemies!.find((e) => e.id === id)!.position).not.toEqual({ x: 1, y: 1 })
  })

  it('se rapproche du joueur', () => {
    const memory = createEnemyMemory()
    let state = createInitialState(carte(11, 9), [joueur('humain', 9, 7)], [ennemi(type, 1, 1)])
    const depart = distance({ x: 1, y: 1 }, { x: 9, y: 7 })

    for (let t = 0; t < 12; t += 1) {
      state = tick(stepEnemies(state, { tick: t, memory }))
    }

    const self = state.enemies!.find((e) => e.id === id)!
    const arrivee = distance(self.position, { x: 9, y: 7 })
    expect(arrivee, `distance ${depart} -> ${arrivee}`).toBeLessThan(depart)
  })

  it('ne reste pas figé sur place', () => {
    // Propriété vraie pour les six : quel que soit son rôle, un ennemi ne
    // doit pas rejouer indéfiniment une action sans effet.
    const memory = createEnemyMemory()
    let state = createInitialState(carte(11, 9), [joueur('humain', 9, 7)], [ennemi(type, 1, 1)])
    const visitees = new Set<string>()

    for (let t = 0; t < 10; t += 1) {
      state = tick(stepEnemies(state, { tick: t, memory }))
      const p = state.enemies!.find((e) => e.id === id)!.position
      visitees.add(`${p.x},${p.y}`)
    }

    expect(visitees.size, `cases visitées : ${[...visitees].join(' | ')}`).toBeGreaterThan(1)
  })
})

/**
 * Le contournement d'obstacle ne concerne que les ennemis qui PLANIFIENT
 * leur trajet — ceux qui passent par le BFS de `firstStepTowards`.
 *
 * Le Sprinter en est exclu par conception : il charge en ligne droite et
 * reste sonné contre un obstacle, c'est tout son intérêt. Le Gardien aussi :
 * il tient une zone, il ne poursuit pas. Leur demander de contourner serait
 * leur demander d'être un autre ennemi.
 */
const TYPES_QUI_PLANIFIENT = ['ghost', 'tracker', 'bomber'] as const

describe.each(TYPES_QUI_PLANIFIENT)('ennemi « %s » — trajet', (type) => {
  it('contourne un mur destructible au lieu de s’y coller', () => {
    const id = `enemy-${type}-1`
    const memory = createEnemyMemory()
    let state = createInitialState(
      carte(9, 5, [{ x: 3, y: 2 }]),
      [joueur('humain', 7, 2)],
      [ennemi(type, 1, 2)],
    )

    for (let t = 0; t < 12; t += 1) {
      state = tick(stepEnemies(state, { tick: t, memory }))
    }

    expect(state.enemies!.find((e) => e.id === id)!.position).not.toEqual({ x: 2, y: 2 })
  })
})

/* ================================================================
 * 2. GARDE-FOUS DU PILOTE
 * ================================================================ */

describe('stepEnemies — garde-fous', () => {
  it('ne touche à rien si la partie est finie', () => {
    const base = createInitialState(carte(9, 5), [joueur('humain', 7, 3)], [ennemi('ghost', 1, 1)])
    const fini = { ...base, status: 'won' as const }

    expect(stepEnemies(fini)).toBe(fini)
  })

  it('ignore un ennemi mort', () => {
    const mort: BotEntity = { ...ennemi('ghost', 1, 1), alive: false }
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 3)], [mort])

    const apres = stepEnemies(state)
    expect(apres.enemies!.find((e) => e.id === 'enemy-ghost-1')!.position).toEqual({ x: 1, y: 1 })
  })

  it('ne fait rien quand l’état ne porte aucun ennemi', () => {
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 3)])
    expect(stepEnemies(state)).toBe(state)
  })

  it('ignore par défaut un type inconnu, sans faire tomber le tick', () => {
    const state = createInitialState(
      carte(9, 5),
      [joueur('humain', 7, 3)],
      [ennemi('dragon', 1, 1)],
    )
    expect(() => stepEnemies(state)).not.toThrow()
  })

  it('signale un type inconnu si on le demande explicitement', () => {
    const state = createInitialState(
      carte(9, 5),
      [joueur('humain', 7, 3)],
      [ennemi('dragon', 1, 1)],
    )
    expect(() => stepEnemies(state, { onUnknownType: 'throw' })).toThrow(/inconnu/)
  })

  it('ne mute pas l’état reçu', () => {
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 3)], [ennemi('ghost', 1, 1)])
    const avant = JSON.stringify(state)

    stepEnemies(state)
    expect(JSON.stringify(state)).toBe(avant)
  })

  it('fait jouer plusieurs ennemis sans qu’ils se superposent', () => {
    const memory = createEnemyMemory()
    let state = createInitialState(
      carte(11, 9),
      [joueur('humain', 9, 7)],
      [ennemi('ghost', 1, 1), ennemi('tracker', 1, 2)],
    )

    for (let t = 0; t < 8; t += 1) {
      state = tick(stepEnemies(state, { tick: t, memory }))
    }

    const positions = state.enemies!.map((e) => `${e.position.x},${e.position.y}`)
    expect(new Set(positions).size).toBe(positions.length)
  })

  it('limite le tour aux ennemis demandés', () => {
    const state = createInitialState(
      carte(11, 9),
      [joueur('humain', 9, 7)],
      [ennemi('ghost', 1, 1), ennemi('tracker', 5, 5)],
    )

    const apres = stepEnemies(state, { only: ['enemy-ghost-1'] })

    expect(apres.enemies!.find((e) => e.id === 'enemy-tracker-1')!.position).toEqual({ x: 5, y: 5 })
  })
})

/* ================================================================
 * 3. DÉPLACEMENT D'UN ENNEMI
 * ================================================================ */

describe('applyEnemyMove', () => {
  it('déplace l’ennemi d’une case', () => {
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 3)], [ennemi('ghost', 2, 2)])

    expect(applyEnemyMove(state, 'enemy-ghost-1', 'right').enemies![0].position).toEqual({
      x: 3,
      y: 2,
    })
  })

  it('refuse un mur', () => {
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 3)], [ennemi('ghost', 1, 1)])

    expect(applyEnemyMove(state, 'enemy-ghost-1', 'up')).toBe(state)
  })

  it('refuse la case d’un autre ennemi', () => {
    // `canMoveTo` ne regarde que les joueurs : la collision entre ennemis
    // est ajoutée par `canEnemyMoveTo`, sinon ils se superposeraient.
    const state = createInitialState(
      carte(9, 5),
      [joueur('humain', 7, 3)],
      [ennemi('ghost', 2, 2), ennemi('tracker', 3, 2)],
    )

    expect(canEnemyMoveTo(state, 'enemy-ghost-1', { x: 3, y: 2 })).toBe(false)
    expect(applyEnemyMove(state, 'enemy-ghost-1', 'right')).toBe(state)
  })

  it('peut entrer sur la case d’un joueur vivant, et le joueur meurt au contact', () => {
    // #232 / #244 : le contact marche dans les deux sens. Un ennemi qui avance sur
    // un joueur l'atteint ; c'est resolveGameRules (Core) qui applique la mort.
    const state = createInitialState(carte(9, 5), [joueur('humain', 3, 2)], [ennemi('ghost', 2, 2)])

    expect(canEnemyMoveTo(state, 'enemy-ghost-1', { x: 3, y: 2 })).toBe(true)
    const next = applyEnemyMove(state, 'enemy-ghost-1', 'right')
    expect(next.enemies?.[0].position).toEqual({ x: 3, y: 2 })
    expect(next.players[0].alive).toBe(false)
  })

  it.each(['adaptive-ghost', 'adaptive-tracker', 'adaptive-bomber'])(
    'un ennemi adaptatif (%s) peut entrer sur la case d’un joueur, qui meurt au contact',
    (type) => {
      // L'exception de contact ne vaut que pour les bots RL (rl-*) : les variantes adaptatives,
      // contractuelles (ghost, tracker) comme orchestrées (bomber), doivent atteindre le joueur.
      const adaptatif = ennemi(type, 2, 2)
      const state = createInitialState(carte(9, 5), [joueur('humain', 3, 2)], [adaptatif])

      expect(canEnemyMoveTo(state, adaptatif.id, { x: 3, y: 2 })).toBe(true)
      const next = applyEnemyMove(state, adaptatif.id, 'right')
      expect(next.enemies?.[0].position).toEqual({ x: 3, y: 2 })
      expect(next.players[0].alive).toBe(false)
    },
  )

  it('exception : un bot RL ne peut pas entrer sur la case d’un joueur (politiques entraînées avant #244)', () => {
    const rl = { ...ennemi('ghost', 2, 2), type: 'rl-ghost' }
    const state = createInitialState(carte(9, 5), [joueur('humain', 3, 2)], [rl])

    expect(canEnemyMoveTo(state, rl.id, { x: 3, y: 2 })).toBe(false)
  })

  it('laisse le Core appliquer les dégâts quand le joueur marche sur l’ennemi', () => {
    // #207 : un joueur sur la même case qu'un ennemi vivant meurt. Ce n'est
    // pas le pilote qui le décide — c'est `resolveGameRules`.
    const state = createInitialState(carte(9, 5), [joueur('humain', 2, 2)], [ennemi('ghost', 3, 2)])

    const apres = corePlayerMove(state, 'humain', 'right')

    expect(apres.players[0].position).toEqual({ x: 3, y: 2 })
    expect(apres.players[0].alive).toBe(false)
  })

  it('meurt s’il entre dans le souffle d’une explosion active', () => {
    // L'explosion n'existe que pendant le tick où la bombe saute. Si
    // `applyEnemyMove` renvoyait `{ ...state, enemies }` sans repasser par
    // `resolveGameRules`, l'ennemi qui s'avance dans le souffle
    // survivrait : ce test le verrouille.
    const base = createInitialState(carte(9, 5), [joueur('humain', 7, 3)], [ennemi('ghost', 1, 2)])
    const state = { ...base, explosions: [{ id: 'exp-1', position: { x: 3, y: 2 }, range: 1 }] }

    const apres = applyEnemyMove(state, 'enemy-ghost-1', 'right')

    expect(apres.enemies![0].position).toEqual({ x: 2, y: 2 })
    expect(apres.enemies![0].alive).toBe(false)
  })

  it('ne déplace pas un ennemi mort', () => {
    // `stepEnemies` écarte les ennemis morts en amont, mais `applyEnemyMove`
    // est exportée et peut être appelée directement : la garde doit rester
    // ici aussi.
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 3)], [
      { ...ennemi('ghost', 2, 2), alive: false },
    ])

    expect(applyEnemyMove(state, 'enemy-ghost-1', 'right')).toBe(state)
  })

  it('ne fait rien si la partie est finie', () => {
    const base = createInitialState(carte(9, 5), [joueur('humain', 7, 3)], [ennemi('ghost', 2, 2)])
    const fini = { ...base, status: 'lost' as const }

    expect(applyEnemyMove(fini, 'enemy-ghost-1', 'right')).toBe(fini)
  })
})

describe('applyEnemyBomb', () => {
  it('fait poser une bombe à l’ennemi', () => {
    // DÉFAUT CORRIGÉ : `placeBomb` du Core ne cherche le poseur que dans
    // `state.players`. Appelé pour un ennemi, il ne faisait rien — le
    // Bomber était inoffensif et aucun test ne le voyait.
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 2)], [ennemi('bomber', 2, 2)])

    const apres = applyEnemyBomb(state, 'enemy-bomber-1')

    expect(apres.bombs).toHaveLength(1)
    expect(apres.bombs[0].ownerId).toBe('enemy-bomber-1')
    expect(apres.bombs[0].position).toEqual({ x: 2, y: 2 })
  })

  it('reprend la portée de la fiche de l’ennemi', () => {
    const avecPortee: BotEntity = {
      ...ennemi('bomber', 2, 2),
      stats: { speed: 1, hp: 1, damage: 1, range: 2 },
    }
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 2)], [avecPortee])

    expect(applyEnemyBomb(state, 'enemy-bomber-1').bombs[0].range).toBe(2)
  })

  it('refuse une seconde bombe sur la même case', () => {
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 2)], [ennemi('bomber', 2, 2)])

    const une = applyEnemyBomb(state, 'enemy-bomber-1')
    expect(applyEnemyBomb(une, 'enemy-bomber-1')).toBe(une)
  })

  it('ne fait rien pour un ennemi mort, absent, ou partie finie', () => {
    const mort: BotEntity = { ...ennemi('bomber', 2, 2), alive: false }
    const avecMort = createInitialState(carte(9, 5), [joueur('humain', 7, 2)], [mort])
    expect(applyEnemyBomb(avecMort, 'enemy-bomber-1')).toBe(avecMort)

    const vide = createInitialState(carte(9, 5), [joueur('humain', 7, 2)])
    expect(applyEnemyBomb(vide, 'enemy-bomber-1')).toBe(vide)

    const base = createInitialState(carte(9, 5), [joueur('humain', 7, 2)], [ennemi('bomber', 2, 2)])
    const fini = { ...base, status: 'lost' as const }
    expect(applyEnemyBomb(fini, 'enemy-bomber-1')).toBe(fini)
  })

  it('le Bomber pose réellement une bombe en partie, et elle tue', () => {
    // Bout en bout : c'est ce qui prouve que le Bomber n'est plus inoffensif.
    const memory = createEnemyMemory()
    let state = createInitialState(carte(9, 5), [joueur('humain', 3, 2)], [ennemi('bomber', 1, 2)])
    let posees = 0

    for (let t = 0; t < 20; t += 1) {
      const avant = state.bombs.length
      state = tick(stepEnemies(state, { tick: t, memory, dt: 100 }))
      if (state.bombs.length > avant) posees += state.bombs.length - avant
    }

    expect(posees, 'le Bomber doit poser au moins une bombe').toBeGreaterThan(0)
    expect(state.players[0].alive, 'et finir par toucher le joueur').toBe(false)
  })
})

/* ================================================================
 * 4. GARDIEN ET SLIME — COMPORTEMENTS PROPRES
 * ================================================================ */

describe('Gardien en partie', () => {
  it('conserve son bouclier d’un tick au suivant', () => {
    // Piège relevé en revue de #208 : tout état propre qui ne passe pas par
    // l'OrchestratedStore est recréé — donc perdu — à chaque tick.
    const memory = createEnemyMemory()
    let state = createInitialState(
      carte(11, 9),
      [joueur('humain', 9, 7)],
      [ennemi('gardien', 5, 4)],
    )

    for (let t = 0; t < 3; t += 1) {
      state = tick(stepEnemies(state, { tick: t, memory, dt: 100 }))
    }

    const gardien = memory.orchestrated.guardians.get('enemy-gardien-1')
    expect(gardien, 'le Gardien doit vivre dans la mémoire du pilote').toBeDefined()

    takeShieldHit(gardien!)
    const apresCoup = gardien!.shieldHealth
    expect(apresCoup).toBeLessThan(gardien!.maxShieldHealth)

    tick(stepEnemies(state, { tick: 3, memory, dt: 100 }))

    const encore = memory.orchestrated.guardians.get('enemy-gardien-1')!
    expect(encore.shieldHealth, 'le bouclier abîmé ne doit pas être réinitialisé').toBe(apresCoup)
  })

  it('oriente son bouclier vers le joueur', () => {
    const memory = createEnemyMemory()
    let state = createInitialState(
      carte(11, 9),
      [joueur('humain', 9, 4)],
      [ennemi('gardien', 5, 4)],
    )

    for (let t = 0; t < 4; t += 1) {
      state = tick(stepEnemies(state, { tick: t, memory, dt: 100 }))
    }

    const gardien = memory.orchestrated.guardians.get('enemy-gardien-1')!
    // Le joueur est à droite : direction · (joueur − moi) doit être positif.
    const vers = { x: 9 - gardien.position.x, y: 4 - gardien.position.y }
    expect(gardien.direction.dx * vers.x + gardien.direction.dy * vers.y).toBeGreaterThan(0)
  })

  it('fait avancer son cooldown de bouclier avec le temps', () => {
    const memory = createEnemyMemory()
    const state = createInitialState(
      carte(11, 9),
      [joueur('humain', 9, 7)],
      [ennemi('gardien', 5, 4)],
    )

    const apres = tick(stepEnemies(state, { tick: 0, memory, dt: 100 }))
    const gardien = memory.orchestrated.guardians.get('enemy-gardien-1')!
    takeShieldHit(gardien)
    const cooldownInitial = gardien.shieldCooldown
    expect(cooldownInitial).toBeGreaterThan(0)

    tick(stepEnemies(apres, { tick: 1, memory, dt: 500 }))

    expect(memory.orchestrated.guardians.get('enemy-gardien-1')!.shieldCooldown).toBeLessThan(
      cooldownInitial,
    )
  })
})

describe('Slime en partie', () => {
  it('garde son cap tant que la voie est libre', () => {
    const memory = createEnemyMemory()
    const state = createInitialState(
      carte(13, 5),
      [joueur('humain', 11, 2)],
      [ennemi('slime', 2, 2)],
    )

    const apres = tick(stepEnemies(state, { tick: 0, memory }))
    const premier = { ...memory.orchestrated.slimes.get('enemy-slime-1')!.direction! }

    tick(stepEnemies(apres, { tick: 1, memory }))
    const second = memory.orchestrated.slimes.get('enemy-slime-1')!.direction!

    expect(second).toEqual(premier)
  })

  it('change de cap quand le Core refuse son déplacement', () => {
    const memory = createEnemyMemory()
    let state = createInitialState(carte(7, 5), [joueur('humain', 1, 2)], [ennemi('slime', 5, 2)])
    const caps = new Set<string>()

    for (let t = 0; t < 8; t += 1) {
      state = tick(stepEnemies(state, { tick: t, memory }))
      const dir = memory.orchestrated.slimes.get('enemy-slime-1')!.direction
      if (dir) caps.add(`${dir.dx},${dir.dy}`)
    }

    expect(caps.size, `caps essayés : ${[...caps].join(' | ')}`).toBeGreaterThan(1)
  })

  it('reste immobile une fois mort', () => {
    const memory = createEnemyMemory()
    const mort: BotEntity = { ...ennemi('slime', 3, 2), alive: false }
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 2)], [mort])

    expect(stepEnemies(state, { memory }).enemies![0].position).toEqual({ x: 3, y: 2 })
  })
})

/* ================================================================
 * 5. LA VUE DONNÉE AUX STRATÉGIES
 * ================================================================ */

describe('toBotGameState', () => {
  it('expose les ennemis et les joueurs séparément', () => {
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 3)], [ennemi('ghost', 1, 1)])

    const vue = toBotGameState(state)

    expect(vue.monsters.map((m) => m.id)).toEqual(['enemy-ghost-1'])
    expect(vue.players.map((p) => p.id)).toEqual(['humain'])
  })

  it('n’annonce pas les capacités que le Core n’honore pas', () => {
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 3)], [ennemi('ghost', 2, 3)])

    const [ghost] = toBotGameState(state).monsters

    for (const capacite of CAPACITES_NON_HONOREES_PAR_LE_CORE) {
      expect(ghost.abilities).not.toContain(capacite)
    }
  })

  it('transmet la traversée des caisses, que le Core honore désormais', () => {
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 3)], [ennemi('ghost', 2, 3)])

    const [ghost] = toBotGameState(state).monsters

    // `canMoveTo` laisse entrer dans une caisse un ennemi qui porte la
    // capacité : la stratégie doit la voir pour traverser au lieu de contourner.
    expect(ghost.abilities).toContain('can_pass_through_destructible_wall')
    expect(CAPACITES_NON_HONOREES_PAR_LE_CORE).not.toContain('can_pass_through_destructible_wall')
  })

  it('reprend le tick de l’état, ou celui qu’on lui passe', () => {
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 3)], [ennemi('ghost', 1, 1)])

    expect(toBotGameState({ ...state, tick: 7 }).tick).toBe(7)
    expect(toBotGameState(state, 42).tick).toBe(42)
  })
})

describe('enemyRefs', () => {
  it('liste les ennemis chargés avec leur type', () => {
    const state = createInitialState(
      carte(9, 5),
      [joueur('humain', 7, 3)],
      [ennemi('ghost', 1, 1), ennemi('tracker', 1, 2)],
    )

    expect(enemyRefs(state)).toEqual([
      { id: 'enemy-ghost-1', type: 'ghost' },
      { id: 'enemy-tracker-1', type: 'tracker' },
    ])
  })

  it('renvoie une liste vide sans ennemi', () => {
    expect(enemyRefs(createInitialState(carte(9, 5), [joueur('humain', 1, 1)]))).toEqual([])
  })
})

/* ================================================================
 * CAPACITÉ EN BOMBES
 * ================================================================ */

describe('applyEnemyBomb — capacité', () => {
  /**
   * Régression (revue de #243). `applyEnemyBomb` ne refusait qu'une case
   * déjà occupée : rien ne comptait les bombes déjà posées par l'ennemi.
   * Un Bomber pouvait donc en laisser une sur chaque case traversée,
   * alors que sa fiche lui accorde `bombCapacity: 1`.
   */
  function etatAvecBomber(): GameState {
    const map = carte(9, 9)
    const bomber: BotEntity = {
      id: 'bomber-1',
      type: 'bomber',
      difficulty: 'Moyen',
      position: { x: 1, y: 1 },
      stats: { speed: 1, hp: 1, damage: 0, range: 2 },
      abilities: ['none'],
      alive: true,
    }
    return createInitialState(map, [joueur('p1', 7, 7)], [bomber])
  }

  it('refuse une seconde bombe tant que la première est active', () => {
    let state = etatAvecBomber()

    state = applyEnemyBomb(state, 'bomber-1')
    expect(state.bombs).toHaveLength(1)

    // L'ennemi avance d'une case : la case est libre, mais sa bombe
    // précédente n'a pas encore explosé.
    state = applyEnemyMove(state, 'bomber-1', 'right')
    state = applyEnemyBomb(state, 'bomber-1')

    expect(state.bombs).toHaveLength(1)
  })

  it('ne compte que les bombes de cet ennemi', () => {
    let state = etatAvecBomber()
    const premier = (state.enemies ?? [])[0]
    const autre: BotEntity = { ...premier, id: 'bomber-2', position: { x: 5, y: 5 } }
    state = { ...state, enemies: [...(state.enemies ?? []), autre] }

    state = applyEnemyBomb(state, 'bomber-1')
    state = applyEnemyBomb(state, 'bomber-2')

    // Deux ennemis, une bombe chacun : la limite est par poseur.
    expect(state.bombs).toHaveLength(2)
  })

  it('autorise à nouveau la pose une fois la bombe résolue', () => {
    let state = etatAvecBomber()

    state = applyEnemyBomb(state, 'bomber-1')

    // Hors de la croix d'explosion : le souffle suit les deux axes depuis
    // (1,1), seule une case en diagonale met l'ennemi à l'abri.
    state = applyEnemyMove(state, 'bomber-1', 'right')
    state = applyEnemyMove(state, 'bomber-1', 'down')

    // On laisse la mèche aller au bout : la bombe quitte `state.bombs`.
    for (let t = 0; t < BOMB_FUSION_TICKS + 1; t += 1) state = tick(state)
    expect(state.bombs).toHaveLength(0)
    expect((state.enemies ?? [])[0].alive).toBe(true)

    state = applyEnemyBomb(state, 'bomber-1')
    expect(state.bombs).toHaveLength(1)
  })
})

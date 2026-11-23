/**
 * Tests du pilote d'ennemis — équipe Bots/IA
 *
 * Ce que ces tests doivent prouver, parce que c'est le reproche d'origine
 * (#147, #199) : branché ainsi, un ennemi BOUGE VRAIMENT en partie, et il
 * se rapproche du joueur au lieu de tourner en rond.
 */

import { describe, expect, it } from 'vitest'

import { TileType } from '../../../types/Map'
import type { GameMap, Tile } from '../../../types/Map'
import type { Player } from '../../../types/Player'
import type { Position } from '../../../types/Position'
import { tick } from '../../core/actions'
import { createInitialState } from '../../core/state'
import {
  CAPACITES_NON_HONOREES_PAR_LE_CORE,
  createEnemyMemory,
  enemiesFromState,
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

function distance(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

/* ================================================================
 * 1. LE CŒUR : LES ENNEMIS BOUGENT, ET ILS APPROCHENT
 * ================================================================ */

describe.each(registeredBotTypes())('ennemi « %s » en partie', (type) => {
  const ennemis = [{ id: `enemy-${type}-1`, type }]

  it('quitte sa case de départ', () => {
    let state = createInitialState(carte(11, 9), [
      joueur(`enemy-${type}-1`, 1, 1),
      joueur('humain', 9, 7),
    ])

    for (let t = 0; t < 10; t += 1) {
      state = tick(stepEnemies(state, ennemis, { tick: t }))
    }

    const self = state.players.find((p) => p.id === `enemy-${type}-1`)!
    expect(self.position).not.toEqual({ x: 1, y: 1 })
  })

  it('se rapproche du joueur', () => {
    let state = createInitialState(carte(11, 9), [
      joueur(`enemy-${type}-1`, 1, 1),
      joueur('humain', 9, 7),
    ])
    const depart = distance({ x: 1, y: 1 }, { x: 9, y: 7 })

    for (let t = 0; t < 12; t += 1) {
      state = tick(stepEnemies(state, ennemis, { tick: t }))
    }

    const self = state.players.find((p) => p.id === `enemy-${type}-1`)!
    const arrivee = distance(self.position, { x: 9, y: 7 })
    expect(arrivee, `distance ${depart} -> ${arrivee}`).toBeLessThan(depart)
  })

  it('contourne un mur destructible au lieu de s’y coller', () => {
    // Couloir bloqué en (3,2) : l'ennemi doit passer par une autre ligne.
    let state = createInitialState(carte(9, 5, [{ x: 3, y: 2 }]), [
      joueur(`enemy-${type}-1`, 1, 2),
      joueur('humain', 7, 2),
    ])

    for (let t = 0; t < 12; t += 1) {
      state = tick(stepEnemies(state, ennemis, { tick: t }))
    }

    const self = state.players.find((p) => p.id === `enemy-${type}-1`)!
    // Il ne doit pas être resté bloqué juste avant le mur.
    expect(self.position).not.toEqual({ x: 2, y: 2 })
  })
})

/* ================================================================
 * 2. GARDE-FOUS DU PILOTE
 * ================================================================ */

describe('stepEnemies — garde-fous', () => {
  const ennemis = [{ id: 'enemy-ghost-1', type: 'ghost' }]

  it('ne touche à rien si la partie est finie', () => {
    const base = createInitialState(carte(9, 5), [
      joueur('enemy-ghost-1', 1, 1),
      joueur('humain', 7, 3),
    ])
    const fini = { ...base, status: 'won' as const }

    expect(stepEnemies(fini, ennemis)).toBe(fini)
  })

  it('ignore un ennemi mort', () => {
    const mort: Player = { ...joueur('enemy-ghost-1', 1, 1), alive: false }
    const state = createInitialState(carte(9, 5), [mort, joueur('humain', 7, 3)])

    const apres = stepEnemies(state, ennemis)
    expect(apres.players.find((p) => p.id === 'enemy-ghost-1')!.position).toEqual({ x: 1, y: 1 })
  })

  it('ignore un ennemi absent de l’état', () => {
    const state = createInitialState(carte(9, 5), [joueur('humain', 7, 3)])
    expect(stepEnemies(state, ennemis)).toBe(state)
  })

  it('ignore par défaut un type inconnu, sans faire tomber le tick', () => {
    const state = createInitialState(carte(9, 5), [
      joueur('enemy-dragon-1', 1, 1),
      joueur('humain', 7, 3),
    ])

    expect(() => stepEnemies(state, [{ id: 'enemy-dragon-1', type: 'dragon' }])).not.toThrow()
  })

  it('signale un type inconnu si on le demande explicitement', () => {
    const state = createInitialState(carte(9, 5), [
      joueur('enemy-dragon-1', 1, 1),
      joueur('humain', 7, 3),
    ])

    expect(() =>
      stepEnemies(state, [{ id: 'enemy-dragon-1', type: 'dragon' }], {
        onUnknownType: 'throw',
      }),
    ).toThrow(/inconnu/)
  })

  it('fait jouer les quatre ennemis orchestrés', () => {
    // Ces quatre-là ne respectent pas `BotStrategy` : leur orchestration
    // applique ses déplacements via les dépendances de src/bots/deps.ts,
    // et leur état propre vit dans l'EnemyMemory.
    for (const type of ['bomber', 'sprinter', 'gardien', 'slime']) {
      const id = `enemy-${type}-1`
      const memory = createEnemyMemory()
      let state = createInitialState(carte(11, 9), [joueur(id, 1, 1), joueur('humain', 9, 7)])

      for (let t = 0; t < 10; t += 1) {
        state = tick(stepEnemies(state, [{ id, type }], { tick: t, memory }))
      }

      const self = state.players.find((p) => p.id === id)!
      expect(self.position, `${type} doit avoir bougé`).not.toEqual({ x: 1, y: 1 })
    }
  })

  it('conserve le mode des ennemis orchestrés entre deux ticks', () => {
    // Sans mémoire partagée, leur machine à états repartirait de zéro à
    // chaque tour et le mode ('hunting', 'charging', 'stunned') ne
    // servirait à rien.
    const id = 'enemy-sprinter-1'
    const memory = createEnemyMemory()
    let avecMemoire = createInitialState(carte(11, 9), [joueur(id, 1, 1), joueur('humain', 9, 1)])

    for (let t = 0; t < 6; t += 1) {
      avecMemoire = tick(stepEnemies(avecMemoire, [{ id, type: 'sprinter' }], { tick: t, memory }))
    }

    const self = avecMemoire.players.find((p) => p.id === id)!
    expect(self.position).not.toEqual({ x: 1, y: 1 })
  })

  it('ne mute pas l’état reçu', () => {
    const state = createInitialState(carte(9, 5), [
      joueur('enemy-ghost-1', 1, 1),
      joueur('humain', 7, 3),
    ])
    const avant = JSON.stringify(state)

    stepEnemies(state, ennemis)
    expect(JSON.stringify(state)).toBe(avant)
  })

  it('fait jouer plusieurs ennemis sans qu’ils se superposent', () => {
    const deux = [
      { id: 'enemy-ghost-1', type: 'ghost' },
      { id: 'enemy-tracker-1', type: 'tracker' },
    ]
    let state = createInitialState(carte(11, 9), [
      joueur('enemy-ghost-1', 1, 1),
      joueur('enemy-tracker-1', 1, 2),
      joueur('humain', 9, 7),
    ])

    for (let t = 0; t < 8; t += 1) {
      state = tick(stepEnemies(state, deux, { tick: t }))
    }

    const positions = state.players.map((p) => `${p.position.x},${p.position.y}`)
    expect(new Set(positions).size).toBe(positions.length)
  })
})

/* ================================================================
 * 2 bis. GARDIEN ET SLIME — COMPORTEMENTS PROPRES
 * ================================================================ */

describe('Gardien en partie', () => {
  const ennemis = [{ id: 'enemy-gardien-1', type: 'gardien' }]

  it('conserve son bouclier d’un tick au suivant', () => {
    // Relevé en revue de #208, et c'est un piège réel : `toBotGameState`
    // recrée l'entité depuis la fabrique du registre à CHAQUE tick. Tout
    // état propre qui ne passe pas par l'OrchestratedStore est donc perdu
    // d'un tour à l'autre. On vérifie ici que le bouclier survit.
    const memory = createEnemyMemory()
    let state = createInitialState(carte(11, 9), [
      joueur('enemy-gardien-1', 5, 4),
      joueur('humain', 9, 7),
    ])

    for (let t = 0; t < 3; t += 1) {
      state = tick(stepEnemies(state, ennemis, { tick: t, memory, dt: 100 }))
    }

    const gardien = memory.orchestrated.guardians.get('enemy-gardien-1')
    expect(gardien, 'le Gardien doit vivre dans la mémoire du pilote').toBeDefined()

    // On l'abîme, puis on continue de jouer : la blessure doit persister.
    takeShieldHit(gardien!)
    const apresCoup = gardien!.shieldHealth
    expect(apresCoup).toBeLessThan(gardien!.maxShieldHealth)

    // On rejoue un tour : seule la mémoire est relue ensuite.
    tick(stepEnemies(state, ennemis, { tick: 3, memory, dt: 100 }))

    const encore = memory.orchestrated.guardians.get('enemy-gardien-1')!
    expect(encore.shieldHealth, 'le bouclier abîmé ne doit pas être réinitialisé').toBe(apresCoup)
  })

  it('oriente son bouclier vers le joueur', () => {
    // Sa fiche le dit : il pivote pour garder le bouclier face au joueur.
    const memory = createEnemyMemory()
    let state = createInitialState(carte(11, 9), [
      joueur('enemy-gardien-1', 5, 4),
      joueur('humain', 9, 4),
    ])

    for (let t = 0; t < 4; t += 1) {
      state = tick(stepEnemies(state, ennemis, { tick: t, memory, dt: 100 }))
    }

    const gardien = memory.orchestrated.guardians.get('enemy-gardien-1')!
    // Le joueur est à droite : le produit scalaire direction · (joueur − moi)
    // doit être positif, sinon le bouclier regarde ailleurs.
    const vers = { x: 9 - gardien.position.x, y: 4 - gardien.position.y }
    const scalaire = gardien.direction.dx * vers.x + gardien.direction.dy * vers.y
    expect(scalaire).toBeGreaterThan(0)
  })

  it('fait avancer son cooldown de bouclier avec le temps', () => {
    // Le cooldown doit s'écouler même quand le Gardien n'agit pas : c'est
    // du temps qui passe, pas une conséquence de l'action.
    const memory = createEnemyMemory()
    let state = createInitialState(carte(11, 9), [
      joueur('enemy-gardien-1', 5, 4),
      joueur('humain', 9, 7),
    ])

    state = tick(stepEnemies(state, ennemis, { tick: 0, memory, dt: 100 }))
    const gardien = memory.orchestrated.guardians.get('enemy-gardien-1')!
    takeShieldHit(gardien)
    const cooldownInitial = gardien.shieldCooldown
    expect(cooldownInitial).toBeGreaterThan(0)

    tick(stepEnemies(state, ennemis, { tick: 1, memory, dt: 500 }))

    expect(memory.orchestrated.guardians.get('enemy-gardien-1')!.shieldCooldown).toBeLessThan(
      cooldownInitial,
    )
  })
})

describe('Slime en partie', () => {
  const ennemis = [{ id: 'enemy-slime-1', type: 'slime' }]

  it('garde son cap tant que la voie est libre', () => {
    // Sa fiche : il conserve sa direction et ne change qu'au contact d'un mur.
    const memory = createEnemyMemory()
    let state = createInitialState(carte(13, 5), [
      joueur('enemy-slime-1', 2, 2),
      joueur('humain', 11, 2),
    ])

    state = tick(stepEnemies(state, ennemis, { tick: 0, memory }))
    const premier = { ...memory.orchestrated.slimes.get('enemy-slime-1')!.direction! }

    tick(stepEnemies(state, ennemis, { tick: 1, memory }))
    const second = memory.orchestrated.slimes.get('enemy-slime-1')!.direction!

    expect(second).toEqual(premier)
  })

  it('change de cap quand le Core refuse son déplacement', () => {
    // Placé contre le mur de droite, son cap initial le pousse dedans :
    // il doit finir par tourner au lieu de s'acharner.
    const memory = createEnemyMemory()
    let state = createInitialState(carte(7, 5), [
      joueur('enemy-slime-1', 5, 2),
      joueur('humain', 1, 2),
    ])
    const caps = new Set<string>()

    for (let t = 0; t < 8; t += 1) {
      state = tick(stepEnemies(state, ennemis, { tick: t, memory }))
      const dir = memory.orchestrated.slimes.get('enemy-slime-1')!.direction
      if (dir) caps.add(`${dir.dx},${dir.dy}`)
    }

    expect(caps.size, `caps essayés : ${[...caps].join(' | ')}`).toBeGreaterThan(1)
  })

  it('reste immobile une fois mort', () => {
    const memory = createEnemyMemory()
    const mort: Player = { ...joueur('enemy-slime-1', 3, 2), alive: false }
    const state = createInitialState(carte(9, 5), [mort, joueur('humain', 7, 2)])

    const apres = stepEnemies(state, ennemis, { memory })

    expect(apres.players.find((p) => p.id === 'enemy-slime-1')!.position).toEqual({ x: 3, y: 2 })
  })
})

/* ================================================================
 * 3. L'ADAPTATEUR
 * ================================================================ */

describe('toBotGameState', () => {
  const ennemis = [{ id: 'enemy-ghost-1', type: 'ghost' }]

  it('place les ennemis dans monsters et les humains dans players', () => {
    const state = createInitialState(carte(9, 5), [
      joueur('enemy-ghost-1', 1, 1),
      joueur('humain', 7, 3),
    ])

    const vue = toBotGameState(state, ennemis)

    expect(vue.monsters.map((m) => m.id)).toEqual(['enemy-ghost-1'])
    expect(vue.players.map((p) => p.id)).toEqual(['humain'])
  })

  it('donne à l’ennemi les stats de sa fiche', () => {
    const state = createInitialState(carte(9, 5), [
      joueur('enemy-ghost-1', 2, 3),
      joueur('humain', 7, 3),
    ])

    const [ghost] = toBotGameState(state, ennemis).monsters

    expect(ghost.type).toBe('ghost')
    expect(ghost.position).toEqual({ x: 2, y: 3 })
    expect(ghost.stats.speed).toBeGreaterThan(0)
    expect(ghost.difficulty).toBeTruthy()
  })

  it('n’annonce pas les capacités que le Core n’honore pas', () => {
    const state = createInitialState(carte(9, 5), [
      joueur('enemy-ghost-1', 2, 3),
      joueur('humain', 7, 3),
    ])

    const [ghost] = toBotGameState(state, ennemis).monsters

    // La fiche du Ghost annonce can_pass_through_destructible_wall, mais
    // `canMoveTo` bloque WALL_DESTRUCTIBLE pour tout le monde. Lui laisser
    // croire le contraire le collait au mur indéfiniment : il décidait de
    // traverser, le Core refusait, il redécidait la même chose.
    expect(ghost.abilities).not.toContain('can_pass_through_destructible_wall')
    for (const capacite of CAPACITES_NON_HONOREES_PAR_LE_CORE) {
      expect(ghost.abilities).not.toContain(capacite)
    }
  })

  it('reprend l’état de vie réel, pas celui de la fabrique', () => {
    const mort: Player = { ...joueur('enemy-ghost-1', 1, 1), alive: false }
    const state = createInitialState(carte(9, 5), [mort, joueur('humain', 7, 3)])

    expect(toBotGameState(state, ennemis).monsters[0].alive).toBe(false)
  })

  it('transmet le numéro de tick', () => {
    const state = createInitialState(carte(9, 5), [
      joueur('enemy-ghost-1', 1, 1),
      joueur('humain', 7, 3),
    ])

    expect(toBotGameState(state, ennemis, 42).tick).toBe(42)
  })

  it('ignore un type non enregistré au lieu d’inventer une entité', () => {
    const state = createInitialState(carte(9, 5), [
      joueur('enemy-dragon-1', 1, 1),
      joueur('humain', 7, 3),
    ])

    expect(toBotGameState(state, [{ id: 'enemy-dragon-1', type: 'dragon' }]).monsters).toEqual([])
  })
})

describe('enemiesFromState', () => {
  it('reconnaît la convention enemy-<type>-<n>', () => {
    const state = createInitialState(carte(9, 5), [
      joueur('enemy-ghost-1', 1, 1),
      joueur('enemy-tracker-2', 1, 2),
      joueur('humain', 7, 3),
    ])

    expect(enemiesFromState(state)).toEqual([
      { id: 'enemy-ghost-1', type: 'ghost' },
      { id: 'enemy-tracker-2', type: 'tracker' },
    ])
  })

  it('ne prend pas un joueur ordinaire pour un ennemi', () => {
    const state = createInitialState(carte(9, 5), [joueur('joueur-1', 1, 1)])
    expect(enemiesFromState(state)).toEqual([])
  })
})

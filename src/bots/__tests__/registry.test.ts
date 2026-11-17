/**
 * Tests du registre d'ennemis — équipe Bots/IA
 *
 * Le registre vivait dans GhostBot.ts et ne connaissait que le Ghost,
 * ce qui obligeait tout appelant à importer un fichier de bot
 * particulier. Il est désormais centralisé dans src/bots/registry.ts.
 *
 * Ces tests verrouillent surtout une chose : quand un ennemi n'est pas
 * branché, le registre le dit AVEC SA RAISON au lieu d'échouer
 * silencieusement — c'est ce qui rend l'état réel de l'intégration
 * lisible par le Game Core.
 */

import { describe, expect, it } from 'vitest'

import {
  BOTS_NOT_WIRED,
  BOT_REGISTRY,
  botDefinitionFor,
  registeredBotTypes,
  spawnBot,
  strategyFor,
} from '../registry'

describe('ennemis enregistrés', () => {
  it('expose le Ghost et le Tracker', () => {
    expect(registeredBotTypes()).toEqual(['ghost', 'tracker'])
  })

  it('donne une stratégie utilisable pour chacun', () => {
    for (const type of registeredBotTypes()) {
      const strategy = strategyFor(type)
      expect(typeof strategy.decide).toBe('function')
    }
  })

  it('crée une entité cohérente avec le type demandé', () => {
    for (const type of registeredBotTypes()) {
      const entity = spawnBot(type, `${type}-1`, { x: 3, y: 4 })

      expect(entity.id).toBe(`${type}-1`)
      expect(entity.type).toBe(type)
      expect(entity.position).toEqual({ x: 3, y: 4 })
      expect(entity.alive).toBe(true)
    }
  })

  it('ne partage pas la position passée au spawn', () => {
    const position = { x: 1, y: 1 }
    const entity = spawnBot('ghost', 'g1', position)

    position.x = 99
    expect(entity.position.x).toBe(1)
  })

  it('aligne chaque définition sur sa propre clé', () => {
    for (const [key, definition] of Object.entries(BOT_REGISTRY)) {
      expect(definition.type).toBe(key)
    }
  })
})

describe('ennemis pas encore branchés', () => {
  it('couvre les 4 ennemis restants, avec une raison', () => {
    expect(Object.keys(BOTS_NOT_WIRED).sort()).toEqual([
      'bomber',
      'gardien',
      'slime',
      'sprinter',
    ])
    for (const reason of Object.values(BOTS_NOT_WIRED)) {
      expect(reason.length).toBeGreaterThan(10)
    }
  })

  it('ne les enregistre pas', () => {
    for (const type of Object.keys(BOTS_NOT_WIRED)) {
      expect(botDefinitionFor(type)).toBeNull()
    }
  })

  it('explique pourquoi plutôt que d’échouer sèchement', () => {
    expect(() => strategyFor('bomber')).toThrow(/pas encore branch/)
    expect(() => strategyFor('bomber')).toThrow(/BomberDeps/)
    expect(() => spawnBot('gardien', 'g1', { x: 1, y: 1 })).toThrow(/bouclier/)
  })

  it('distingue un ennemi non branché d’un type inconnu', () => {
    expect(() => strategyFor('dragon')).toThrow(/inconnu/)
    expect(botDefinitionFor('dragon')).toBeNull()
  })
})

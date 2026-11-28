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
  ORCHESTRATED_BOT_TYPES,
  botDefinitionFor,
  registeredBotTypes,
  spawnBot,
  strategyFor,
} from '../registry'
import { baseTypeOf, isAdaptiveKey, rlRegistryKeys } from '../rl/definitions'

describe('ennemis enregistrés', () => {
  it('expose le Ghost et le Tracker du mode normal', () => {
    expect(registeredBotTypes()).toContain('ghost')
    expect(registeredBotTypes()).toContain('tracker')
  })

  it('expose les versions adaptatives de Ghost et Tracker sous des clés préfixées', () => {
    // Comme le mode RL : le registre n'a qu'une case par type, donc la
    // version adaptative (#198) porte sa propre clé au lieu de
    // remplacer la version de base.
    for (const cle of ['adaptive-ghost', 'adaptive-tracker']) {
      expect(registeredBotTypes(), cle).toContain(cle)
      expect(typeof strategyFor(cle).decide).toBe('function')
    }
  })

  it('expose les six ennemis du mode RL sous des clés préfixées', () => {
    // Le registre n'a qu'une case par type : sans préfixe, le ghost RL
    // écraserait le ghost de base (et l'adaptatif de #198). Les clés
    // `rl-*` traduisent dans le code les modes décrits en #154 et #155.
    expect(rlRegistryKeys()).toEqual([
      'rl-bomber',
      'rl-gardien',
      'rl-ghost',
      'rl-slime',
      'rl-sprinter',
      'rl-tracker',
    ])
    for (const cle of rlRegistryKeys()) {
      expect(registeredBotTypes(), cle).toContain(cle)
      expect(typeof strategyFor(cle).decide).toBe('function')
    }
  })

  it('ne fait pas se marcher dessus les modes', () => {
    // 'ghost', 'adaptive-ghost' et 'rl-ghost' coexistent et résolvent
    // vers trois définitions différentes : c'est tout l'intérêt des
    // clés distinctes.
    expect(botDefinitionFor('ghost')).not.toBe(botDefinitionFor('adaptive-ghost'))
    expect(botDefinitionFor('ghost')).not.toBe(botDefinitionFor('rl-ghost'))
    expect(botDefinitionFor('adaptive-ghost')).not.toBe(botDefinitionFor('rl-ghost'))
    expect(botDefinitionFor('rl-ghost')).not.toBeNull()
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

  it('pose le marqueur adaptatif sur les entités adaptatives, et sur elles seules (#256)', () => {
    // Contrat de #256 : `variant: 'adaptative'` est renseigné à la
    // création des ennemis adaptatifs — c'est ce que le rendu lit pour
    // les distinguer des ennemis de base (#250) — et reste absent sur
    // tous les autres modes (de base, RL), y compris sur le littéral
    // des quatre types orchestrés.
    for (const type of registeredBotTypes()) {
      const entite = spawnBot(type, `e-${type}`, { x: 2, y: 3 })

      if (isAdaptiveKey(type)) {
        expect(entite.variant, type).toBe('adaptative')
      } else {
        expect(entite.variant, type).toBeUndefined()
      }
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

describe('couverture des six ennemis', () => {
  it('BOTS_NOT_WIRED est vide : les six sont jouables', () => {
    // Les quatre derniers l'ont été par la voie orchestrée du pilote, qui
    // conserve leur état propre (mode, bouclier, direction en vecteur).
    expect(Object.keys(BOTS_NOT_WIRED)).toEqual([])
  })

  it('les six types de base se répartissent entre les deux voies', () => {
    // On ne compte que le mode de base : les clés `adaptive-*` et `rl-*`
    // sont d'autres modes des mêmes ennemis.
    const base = [
      ...registeredBotTypes().filter((t) => baseTypeOf(t) === t),
      ...ORCHESTRATED_BOT_TYPES,
    ].sort()
    expect(base).toEqual(['bomber', 'gardien', 'ghost', 'slime', 'sprinter', 'tracker'])
  })

  it('aucun type n’est dans les deux voies à la fois', () => {
    for (const type of ORCHESTRATED_BOT_TYPES) {
      expect(registeredBotTypes(), type).not.toContain(type)
    }
  })

  it('signale un type réellement inconnu', () => {
    expect(() => strategyFor('dragon')).toThrow(/inconnu/)
    expect(botDefinitionFor('dragon')).toBeNull()
  })
})

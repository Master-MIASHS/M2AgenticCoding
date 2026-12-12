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
  spawnableBotTypes,
  strategyFor,
} from '../registry'
import { baseTypeOf, isAdaptiveKey, isRlKey, rlRegistryKeys } from '../rl/definitions'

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

  it('pose le marqueur de mode : adaptatif ↔ adaptative, RL ↔ rl, base ↔ absent (#256)', () => {
    // Contrat de #256 : `variant: 'adaptative'` est renseigné à la
    // création des ennemis adaptatifs — c'est ce que le rendu lit pour
    // les distinguer des ennemis de base (#250). Les six RL portent de
    // même `variant: 'rl'`. Le champ reste absent sur le mode de base,
    // y compris sur le littéral des quatre types orchestrés. On parcourt donc spawnableBotTypes() :
    // registeredBotTypes() n'inclut pas les orchestrés (bomber, sprinter,
    // gardien, slime), qui passent par createOrchestratedEntity().
    const types = spawnableBotTypes()
    for (const orchestre of ['bomber', 'sprinter', 'gardien', 'slime']) {
      expect(types, orchestre).toContain(orchestre)
    }

    for (const type of types) {
      const entite = spawnBot(type, `e-${type}`, { x: 2, y: 3 })

      if (isAdaptiveKey(type)) {
        expect(entite.variant, type).toBe('adaptative')
      } else if (isRlKey(type)) {
        expect(entite.variant, type).toBe('rl')
      } else {
        expect(entite.variant, type).toBeUndefined()
      }
    }
  })

  it('expose les six types dans chacun des trois modes (base, adaptatif, RL)', () => {
    // Le Lobby choisit un mode d'ennemis et appelle spawnBot avec la clé
    // du mode : les 18 clés doivent être instanciables, y compris les
    // quatre adaptatifs orchestrés (adaptive-bomber, -slime, -sprinter,
    // -gardien), qui passent par createOrchestratedEntity().
    const types = spawnableBotTypes()
    const base = ['bomber', 'gardien', 'ghost', 'slime', 'sprinter', 'tracker']
    expect(types.filter((t) => baseTypeOf(t) === t).sort()).toEqual(base)
    expect(types.filter(isAdaptiveKey).map(baseTypeOf).sort()).toEqual(base)
    expect(types.filter(isRlKey).map(baseTypeOf).sort()).toEqual(base)
    expect(types).toHaveLength(18)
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

  it('spawnBot crée une entité pour chacun des six types de base', () => {
    // On ne compte que le mode normal : les clés `rl-*` (cf. #243) et
    // `adaptive-*` sont d'autres modes des mêmes ennemis.
    const base = spawnableBotTypes().filter((t) => baseTypeOf(t) === t)
    expect(base.sort()).toEqual(['bomber', 'gardien', 'ghost', 'slime', 'sprinter', 'tracker'])
    for (const type of base) {
      const entity = spawnBot(type, `${type}-1`, { x: 3, y: 4 })
      expect(entity).toMatchObject({ id: `${type}-1`, type, position: { x: 3, y: 4 }, alive: true })
      expect(entity.stats.hp).toBeGreaterThan(0)
      expect(entity.abilities.length).toBeGreaterThan(0)
    }
  })

  it('reprend les stats de la fiche pour un ennemi orchestré', () => {
    const bomber = spawnBot('bomber', 'b1', { x: 1, y: 1 })
    expect(bomber.stats).toEqual({ speed: 1, hp: 1, damage: 0, range: 2 })
    expect(bomber.abilities).toEqual(['can_place_bomb', 'is_immune_to_own_explosion'])
    expect(spawnBot('gardien', 'g1', { x: 1, y: 1 }).stats.hp).toBe(2)
  })

  it('signale un type réellement inconnu', () => {
    expect(() => spawnBot('dragon', 'd1', { x: 0, y: 0 })).toThrow(/inconnu/)
    expect(() => strategyFor('dragon')).toThrow(/inconnu/)
    expect(botDefinitionFor('dragon')).toBeNull()
  })
})

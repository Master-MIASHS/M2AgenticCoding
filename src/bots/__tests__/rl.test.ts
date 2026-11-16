/**
 * Tests du mode RL — équipe Bots/IA
 *
 * Lancer : npm test
 *
 * On vérifie quatre choses, dans cet ordre d'importance :
 *   1. la politique committée est reproductible (sinon le fichier
 *      généré et le code ont divergé) ;
 *   2. l'agent entraîné fait mieux qu'un agent sans politique
 *      (sinon l'apprentissage ne sert à rien) ;
 *   3. `decide` est pure et déterministe, et n'apprend pas en partie ;
 *   4. la sérialisation de la Q-table est fidèle et validée.
 */

import { describe, expect, it } from 'vitest'

import { createRLBot, fallbackAction } from '../rl/agent'
import { DIRECTIONS, encodeObservation, isInBlastRange, neighbour } from '../rl/observation'
import { QTable } from '../rl/qtable'
import { AGENT_ID, TARGET_ID, bomberEpisode, buildTrainingMap } from '../rl/scenarios'
import { applyAction, trainPolicy } from '../rl/train'
import { RL_ACTIONS } from '../rl/types'
import type { RLAction, RLPolicy } from '../rl/types'
import { RL_BOMBER_POLICY } from '../rl/policies/rlBomberPolicy'
import {
  RL_BOMBER_ACTIONS,
  RLBomberBotStrategy,
  rlBomberReward,
} from '../strategies/RLbomberBot'
import { rlBotTypes, rlStrategyFor } from '../mode'
import { createInitialState } from '../../core/state'
import { tick } from '../../core/actions'
import type { Direction } from '../../../types/Direction'
import type { Player } from '../../../types/Player'

/** Rejoue l'entraînement exact qui a produit la politique committée. */
function retrainBomber(): RLPolicy {
  return trainPolicy({
    bot: RL_BOMBER_POLICY.bot,
    reward: rlBomberReward,
    actions: RL_BOMBER_ACTIONS,
    episodes: RL_BOMBER_POLICY.episodes,
    maxTicks: 40,
    makeEpisode: bomberEpisode,
    seed: RL_BOMBER_POLICY.seed,
  }).policy
}

function player(id: string, x: number, y: number): Player {
  return { id, position: { x, y }, direction: 'right', speed: 1, alive: true }
}

/* ================================================================
 * 1. REPRODUCTIBILITÉ DE LA POLITIQUE COMMITTÉE
 * ================================================================ */

describe('politique committée du RLbomberBot', () => {
  it('est reproductible à l’identique', () => {
    const fresh = retrainBomber()

    // Si ce test échoue, c'est que la récompense, la discrétisation ou les
    // scénarios ont changé : il faut régénérer rlBomberPolicy.ts.
    expect(Object.keys(fresh.q).sort()).toEqual(Object.keys(RL_BOMBER_POLICY.q).sort())
    for (const [state, row] of Object.entries(fresh.q)) {
      expect(RL_BOMBER_POLICY.q[state]).toEqual(row)
    }
  })

  it('déclare les actions dans l’ordre canonique', () => {
    expect(RL_BOMBER_POLICY.actions).toEqual(RL_ACTIONS)
  })

  it('a réellement appris quelque chose', () => {
    const rows = Object.values(RL_BOMBER_POLICY.q)
    expect(rows.length).toBeGreaterThan(50)
    // Une table de zéros signifierait que l'entraînement n'a rien propagé.
    expect(rows.some((row) => row.some((value) => value !== 0))).toBe(true)
  })
})

/* ================================================================
 * 2. L'APPRENTISSAGE APPORTE QUELQUE CHOSE
 * ================================================================ */

describe('apport de l’apprentissage', () => {
  /** Récompense cumulée d'une stratégie sur une série d'épisodes fixés. */
  function evaluate(decide: (stateKey: ReturnType<typeof createInitialState>, id: string) => RLAction): number {
    let total = 0

    for (let index = 0; index < 24; index += 1) {
      const { state: initial, selfId } = bomberEpisode(index)
      let state = initial

      for (let step = 0; step < 20; step += 1) {
        if (encodeObservation(state, selfId) === null || state.status !== 'playing') break
        const action = decide(state, selfId)
        const before = state
        const after = tick(applyAction(before, selfId, action))
        total += rlBomberReward(before, after, selfId, action)
        state = after
      }
    }

    return total
  }

  it('la politique entraînée bat une politique vide', () => {
    const untrained = createRLBot(
      'bomber',
      { bot: 'vide', seed: 0, episodes: 0, actions: RL_ACTIONS, q: {} },
      RL_BOMBER_ACTIONS,
    )

    const trainedScore = evaluate((state, id) => RLBomberBotStrategy.decide(state, id))
    const untrainedScore = evaluate((state, id) => untrained.decide(state, id))

    expect(trainedScore).toBeGreaterThan(untrainedScore)
  })

  it('la politique entraînée bat une action constante', () => {
    const trainedScore = evaluate((state, id) => RLBomberBotStrategy.decide(state, id))
    const alwaysUp = evaluate(() => 'up')

    expect(trainedScore).toBeGreaterThan(alwaysUp)
  })
})

/* ================================================================
 * 3. COMPORTEMENT EN PARTIE : PUR, DÉTERMINISTE, SANS APPRENTISSAGE
 * ================================================================ */

describe('decide en partie', () => {
  it('est déterministe', () => {
    const { state, selfId } = bomberEpisode(2)
    const first = RLBomberBotStrategy.decide(state, selfId)

    for (let repeat = 0; repeat < 5; repeat += 1) {
      expect(RLBomberBotStrategy.decide(state, selfId)).toBe(first)
    }
  })

  it('ne modifie ni l’état de jeu ni la politique', () => {
    const { state, selfId } = bomberEpisode(3)
    const snapshot = JSON.stringify(state)
    const policyBefore = JSON.stringify(RLBomberBotStrategy.policy)

    RLBomberBotStrategy.decide(state, selfId)

    expect(JSON.stringify(state)).toBe(snapshot)
    expect(JSON.stringify(RLBomberBotStrategy.policy)).toBe(policyBefore)
  })

  it('renvoie une action permise, y compris sur un état inconnu', () => {
    // Carte volontairement différente des scénarios d'entraînement.
    const map = buildTrainingMap(11, 9, [{ x: 4, y: 4 }, { x: 5, y: 4 }])
    const state = createInitialState(map, [player(AGENT_ID, 1, 1), player(TARGET_ID, 9, 7)])

    const action = RLBomberBotStrategy.decide(state, AGENT_ID)
    expect(RL_BOMBER_ACTIONS).toContain(action)
  })

  it('renvoie "wait" si l’agent est mort ou absent', () => {
    const map = buildTrainingMap(7, 5)
    const dead: Player = { ...player(AGENT_ID, 1, 1), alive: false }
    const state = createInitialState(map, [dead, player(TARGET_ID, 5, 3)])

    expect(RLBomberBotStrategy.decide(state, AGENT_ID)).toBe('wait')
    expect(RLBomberBotStrategy.decide(state, 'inconnu')).toBe('wait')
  })
})

/* ================================================================
 * 4. REPLI, OBSERVATION ET SÉRIALISATION
 * ================================================================ */

describe('repli heuristique', () => {
  it('rejoint une case hors souffle quand il en existe une', () => {
    // Carte assez grande pour qu'une case voisine échappe à la croix :
    // la bombe en (1,2) couvre x=1..4 sur y=2 et y=1..3 sur x=1. En plaçant
    // l'agent en (5,2), sa voisine (6,2) est hors de portée.
    const map = buildTrainingMap(11, 5)
    let state = createInitialState(map, [player(AGENT_ID, 1, 2), player(TARGET_ID, 9, 2)])
    state = applyAction(state, AGENT_ID, 'bomb')
    state = applyAction(state, AGENT_ID, 'right')
    state = applyAction(state, AGENT_ID, 'right')
    state = applyAction(state, AGENT_ID, 'right')

    // L'agent est en (4,2), dernière case couverte par le souffle.
    expect(isInBlastRange(state, { x: 4, y: 2 })).toBe(true)
    expect(isInBlastRange(state, { x: 5, y: 2 })).toBe(false)

    // On n'impose pas LAQUELLE des issues sûres il prend — plusieurs le sont,
    // et l'ordre canonique tranche. Ce qui compte : il sort du souffle.
    const action = fallbackAction(state, AGENT_ID, RL_ACTIONS)
    expect(DIRECTIONS).toContain(action)
    expect(isInBlastRange(state, neighbour({ x: 4, y: 2 }, action as Direction))).toBe(false)
  })

  it('s’écarte de la bombe même sans case sûre à portée', () => {
    // Carte 7×5 : une bombe de portée 3 en (1,2) couvre toutes les voisines
    // accessibles. Le repli doit quand même s'éloigner, pas attendre.
    const map = buildTrainingMap(7, 5)
    let state = createInitialState(map, [player(AGENT_ID, 1, 2), player(TARGET_ID, 5, 2)])
    state = applyAction(state, AGENT_ID, 'bomb')

    expect(isInBlastRange(state, { x: 1, y: 2 })).toBe(true)

    // Les trois voisines accessibles — (1,1), (1,3), (2,2) — sont toutes dans
    // le souffle ET toutes à distance 1 de la bombe : aucune n'est meilleure.
    // L'exigence est donc qu'il BOUGE, l'ordre canonique tranchant l'égalité.
    const action = fallbackAction(state, AGENT_ID, RL_ACTIONS)
    expect(action).not.toBe('wait')
    expect(DIRECTIONS).toContain(action)
  })

  it('se rapproche de la cible quand rien ne menace', () => {
    const map = buildTrainingMap(9, 5)
    const state = createInitialState(map, [player(AGENT_ID, 1, 2), player(TARGET_ID, 7, 2)])

    expect(fallbackAction(state, AGENT_ID, RL_ACTIONS)).toBe('right')
  })
})

describe('observation', () => {
  it('distingue deux situations différentes', () => {
    const map = buildTrainingMap(7, 5)
    const near = createInitialState(map, [player(AGENT_ID, 1, 2), player(TARGET_ID, 2, 2)])
    const far = createInitialState(map, [player(AGENT_ID, 1, 2), player(TARGET_ID, 5, 2)])

    expect(encodeObservation(near, AGENT_ID)).not.toBe(encodeObservation(far, AGENT_ID))
  })

  it('donne la même clé pour deux états identiques', () => {
    const { state, selfId } = bomberEpisode(5)
    const { state: twin } = bomberEpisode(5)

    expect(encodeObservation(state, selfId)).toBe(encodeObservation(twin, selfId))
  })
})

describe('sérialisation de la Q-table', () => {
  it('fait un aller-retour fidèle', () => {
    const table = new QTable(RL_ACTIONS)
    table.set('etat-a', 'bomb', 12.5)
    table.set('etat-b', 'left', -3)

    const restored = QTable.fromPolicy(table.toPolicy({ bot: 't', seed: 1, episodes: 1 }))

    expect(restored.get('etat-a', 'bomb')).toBe(12.5)
    expect(restored.get('etat-b', 'left')).toBe(-3)
    expect(restored.get('etat-a', 'up')).toBe(0)
  })

  it('refuse une politique dont les lignes ont la mauvaise longueur', () => {
    const corrupt: RLPolicy = {
      bot: 'casse',
      seed: 0,
      episodes: 0,
      actions: RL_ACTIONS,
      q: { 'etat-x': [1, 2] },
    }

    expect(() => QTable.fromPolicy(corrupt)).toThrow(/corrompue/)
  })

  it('ne tranche jamais une égalité au hasard', () => {
    const table = new QTable(RL_ACTIONS)
    table.set('egalite', 'down', 5)
    table.set('egalite', 'right', 5)

    // 'right' précède 'down' dans RL_ACTIONS : c'est lui qui gagne, toujours.
    expect(table.greedy('egalite')).toBe('right')
  })

  it('signale un état inconnu plutôt que de renvoyer une action arbitraire', () => {
    const table = new QTable(RL_ACTIONS)
    expect(table.greedy('jamais-vu')).toBeNull()
  })
})

/* ================================================================
 * 5. REGISTRE DE MODE
 * ================================================================ */

describe('registre du mode RL', () => {
  it('expose le bomber', () => {
    expect(rlBotTypes()).toContain('bomber')
    expect(rlStrategyFor('bomber')).toBe(RLBomberBotStrategy)
  })

  it('renvoie null pour un ennemi sans version apprise', () => {
    expect(rlStrategyFor('ghost')).toBeNull()
  })
})

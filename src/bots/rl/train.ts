/**
 * ============================================================
 * Entraînement hors-ligne (Q-learning tabulaire)
 * ------------------------------------------------------------
 * L'environnement est le VRAI Core : `movePlayer`, `placeBomb` et
 * `tick`. L'agent apprend donc exactement les règles que la partie
 * appliquera, murs et souffles compris.
 *
 * Exploration SANS aléatoire. `AGENT.md` impose `createRng` de
 * src/generation/rng.ts comme unique PRNG du projet, or ce fichier
 * n'est pas encore sur main (PR #114). Plutôt que d'en redéfinir un
 * — précisément ce que le contrat interdit — on explore en
 * tourniquet : au début l'agent essaie chaque action tour à tour,
 * puis de plus en plus rarement au profit de sa politique. C'est
 * déterministe, ça couvre tout l'espace d'actions, et l'entraînement
 * est reproductible au bit près.
 *
 * `exploreEvery` reste injectable : le jour où #114 sera fusionnée,
 * une exploration epsilon-greedy s'y branche sans toucher au reste.
 * ============================================================
 */

import type { GameState } from '../../../types/GameState'
import { tick } from '../../core/actions'
import { applyEnemyBomb, applyEnemyMove, toBotGameState } from '../driver'
import { fallbackAction } from './agent'
import { encodeObservation, isInBlastRange } from './observation'
import { QTable } from './qtable'
import { RL_ACTIONS } from './types'
import type { RLAction, RLPolicy, RLRewardFn } from './types'

/** Un épisode d'entraînement : un état de départ et l'entité apprise. */
export interface Episode {
  readonly state: GameState
  readonly selfId: string
}

export interface TrainConfig {
  /** Identifiant écrit dans la politique (ex. 'rl-bomber'). */
  readonly bot: string
  /** Récompense propre à cet ennemi. */
  readonly reward: RLRewardFn
  /** Actions permises à cet ennemi. */
  readonly actions?: readonly RLAction[]
  /** Nombre d'épisodes. */
  readonly episodes: number
  /** Coupe-circuit : ticks maximum par épisode. */
  readonly maxTicks?: number
  /** Taux d'apprentissage. */
  readonly alpha?: number
  /** Facteur d'actualisation. */
  readonly gamma?: number
  /** Construit l'épisode `index` (cartes et placements variés). */
  readonly makeEpisode: (index: number) => Episode
  /**
   * Comportement des autres joueurs à chaque tick. Par défaut ils ne
   * bougent pas : simplification assumée pour un premier entraînement,
   * à remplacer par un adversaire scripté quand le mode sera jouable.
   */
  readonly opponents?: (state: GameState, selfId: string) => GameState
  /** Graine, uniquement consignée dans la politique pour la traçabilité. */
  readonly seed?: number
}

/** Applique une action de l'agent via les actions du Core. */
export function applyAction(state: GameState, selfId: string, action: RLAction): GameState {
  if (action === 'wait') return state
  // L'agent est un ENNEMI (`state.enemies`) depuis #207 : `movePlayer` et
  // `placeBomb` du Core ne le verraient pas. On passe par les équivalents du
  // pilote, qui valident avec `canMoveTo` et laissent `resolveGameRules`
  // trancher les conséquences.
  if (action === 'bomb') return applyEnemyBomb(state, selfId)
  return applyEnemyMove(state, selfId, action)
}

/**
 * Période d'exploration : 1 au premier épisode (l'agent essaie tout),
 * puis de plus en plus longue, donc de plus en plus rare.
 */
function explorePeriod(episode: number, episodes: number, actionCount: number): number {
  const progress = episodes <= 1 ? 1 : episode / (episodes - 1)
  return 1 + Math.floor(progress * actionCount * 4)
}

/** L'agent est-il sous un souffle actif ? */
function selfInDanger(vue: ReturnType<typeof toBotGameState>, selfId: string): boolean {
  const self = vue.monsters.find((m) => m.id === selfId)
  return self !== undefined && self.alive && isInBlastRange(vue, self.position)
}

export interface TrainResult {
  readonly policy: RLPolicy
  /** Nombre d'états distincts rencontrés. */
  readonly states: number
  /** Récompense cumulée moyenne par épisode : doit monter si l'agent apprend. */
  readonly averageReturn: number
}

/** Entraîne une politique et la renvoie figée. */
export function trainPolicy(config: TrainConfig): TrainResult {
  const actions = config.actions ?? RL_ACTIONS
  const maxTicks = config.maxTicks ?? 40
  const alpha = config.alpha ?? 0.3
  const gamma = config.gamma ?? 0.9
  const opponents = config.opponents ?? ((state) => state)

  const table = new QTable(actions)
  let exploreCursor = 0
  let totalReturn = 0

  for (let episode = 0; episode < config.episodes; episode += 1) {
    const { state: initial, selfId } = config.makeEpisode(episode)
    const period = explorePeriod(episode, config.episodes, actions.length)

    let state = initial
    let episodeReturn = 0

    for (let step = 0; step < maxTicks; step += 1) {
      const observation = encodeObservation(toBotGameState(state), selfId)
      if (observation === null || state.status !== 'playing') break

      // Tourniquet au début, politique ensuite — SAUF en danger.
      //
      // Un tourniquet aveugle ne découvre jamais une séquence de plusieurs
      // pas. Pour le Bomber, c'était disqualifiant : il posait une bombe
      // tous les six pas sans jamais fuir, mourait dans 100 % des épisodes
      // d'exploration, et apprenait donc — très rationnellement — à ne
      // JAMAIS poser. `bomb` ne gagnait plus que dans 2 de ses 181 états.
      //
      // On guide donc l'exploration : sous un souffle, l'agent emprunte
      // l'heuristique de fuite (`fallbackAction`, déjà utilisée en partie
      // sur un état inconnu) au lieu de tirer une action au hasard. Il vit
      // ainsi de vraies séquences « poser puis s'échapper », et le
      // Q-learning peut enfin leur attribuer leur valeur.
      //
      // Ce n'est pas de l'aléatoire — AGENT.md le réserve à `createRng`,
      // toujours pas sur main (PR #114) — mais une politique de
      // comportement, déterministe et guidée.
      const vue = toBotGameState(state)
      const enDanger = selfInDanger(vue, selfId)
      const explore = step % period === 0

      const action = enDanger
        ? fallbackAction(vue, selfId, actions)
        : explore
          ? actions[exploreCursor++ % actions.length]
          : (table.greedy(observation, actions) ?? actions[exploreCursor++ % actions.length])

      const before = state
      const after = tick(opponents(applyAction(before, selfId, action), selfId))
      const reward = config.reward(toBotGameState(before), toBotGameState(after), selfId, action)
      episodeReturn += reward

      const nextObservation = encodeObservation(toBotGameState(after), selfId)
      const terminal = nextObservation === null || after.status !== 'playing'
      const bootstrap = terminal ? 0 : gamma * table.maxValue(nextObservation)

      const current = table.get(observation, action)
      table.set(observation, action, current + alpha * (reward + bootstrap - current))

      state = after
      if (terminal) break
    }

    totalReturn += episodeReturn
  }

  return {
    policy: table.toPolicy({
      bot: config.bot,
      seed: config.seed ?? 0,
      episodes: config.episodes,
    }),
    states: table.size,
    averageReturn: config.episodes === 0 ? 0 : totalReturn / config.episodes,
  }
}

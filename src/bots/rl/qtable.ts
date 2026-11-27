/**
 * ============================================================
 * Q-table creuse et sérialisable
 * ------------------------------------------------------------
 * Un dictionnaire { clé d'état -> valeur de chaque action }. Seuls
 * les états réellement visités sont stockés : la table reste donc
 * petite même si l'espace théorique fait plusieurs milliers d'états.
 *
 * `toPolicy` / `fromPolicy` encadrent la sérialisation JSON. Le
 * chargement VÉRIFIE l'ordre des actions : une politique entraînée
 * avec un autre ordre donnerait des décisions silencieusement
 * fausses, ce qui est exactement le genre de bug qu'on a déjà payé
 * cher sur le TrackerBot.
 * ============================================================
 */

import { RL_ACTIONS } from './types'
import type { QTableData, RLAction, RLPolicy, RLStateKey } from './types'

export class QTable {
  private readonly values = new Map<RLStateKey, number[]>()

  constructor(
    /** Actions que cette table couvre, dans l'ordre. */
    private readonly actions: readonly RLAction[] = RL_ACTIONS,
  ) {}

  /** Valeurs de toutes les actions pour cet état (zéros si inconnu). */
  rowOf(state: RLStateKey): number[] {
    const existing = this.values.get(state)
    if (existing) return existing
    const fresh = new Array<number>(this.actions.length).fill(0)
    this.values.set(state, fresh)
    return fresh
  }

  /** Vrai si l'état a déjà été rencontré : utile pour détecter l'inconnu en partie. */
  knows(state: RLStateKey): boolean {
    return this.values.has(state)
  }

  get(state: RLStateKey, action: RLAction): number {
    const index = this.actions.indexOf(action)
    if (index < 0) return 0
    return this.rowOf(state)[index]
  }

  set(state: RLStateKey, action: RLAction, value: number): void {
    const index = this.actions.indexOf(action)
    if (index < 0) return
    this.rowOf(state)[index] = value
  }

  /** Meilleure valeur atteignable depuis cet état. */
  maxValue(state: RLStateKey): number {
    if (!this.values.has(state)) return 0
    return Math.max(...this.rowOf(state))
  }

  /**
   * Action de plus forte valeur parmi `allowed`. Les égalités sont
   * tranchées par l'ordre de `this.actions`, jamais au hasard : deux
   * exécutions donnent la même partie.
   *
   * Renvoie `null` si l'état est inconnu ou si toutes les actions
   * permises y valent exactement 0 — l'appelant décide alors d'un
   * repli plutôt que de jouer un argmax arbitraire.
   */
  greedy(state: RLStateKey, allowed: readonly RLAction[] = this.actions): RLAction | null {
    if (!this.values.has(state)) return null

    const row = this.rowOf(state)
    let best: RLAction | null = null
    let bestValue = Number.NEGATIVE_INFINITY

    for (const action of this.actions) {
      if (!allowed.includes(action)) continue
      const value = row[this.actions.indexOf(action)]
      if (value > bestValue) {
        best = action
        bestValue = value
      }
    }

    return bestValue === 0 ? null : best
  }

  get size(): number {
    return this.values.size
  }

  /** Fige la table en politique sérialisable. */
  toPolicy(meta: { bot: string; seed: number; episodes: number }): RLPolicy {
    const q: QTableData = {}
    // Clés triées : le JSON produit est stable d'un entraînement à l'autre,
    // donc les diffs Git restent lisibles.
    for (const state of [...this.values.keys()].sort()) {
      q[state] = [...this.rowOf(state)]
    }
    return { ...meta, actions: [...this.actions], q }
  }

  /** Recharge une politique figée, en validant sa forme. */
  static fromPolicy(policy: RLPolicy): QTable {
    const table = new QTable(policy.actions)

    for (const [state, row] of Object.entries(policy.q)) {
      if (row.length !== policy.actions.length) {
        throw new Error(
          `Politique « ${policy.bot} » corrompue : l'état ${state} porte ${row.length} valeurs ` +
            `pour ${policy.actions.length} actions.`,
        )
      }
      table.values.set(state, [...row])
    }

    return table
  }
}

/**
 * ============================================================
 * Agent RL à politique figée
 * ------------------------------------------------------------
 * En partie, l'agent LIT sa Q-table et ne l'écrit jamais : le mode
 * RL est reproductible, et deux parties identiques se déroulent à
 * l'identique.
 *
 * Reste le cas d'un état jamais vu à l'entraînement. Une table
 * creuse y répondrait 0 partout, et un argmax sur des zéros
 * reviendrait à jouer la première action de la liste — soit
 * « monter », indéfiniment, contre un mur. On y substitue donc un
 * repli heuristique explicite et déterministe.
 * ============================================================
 */

import type { Direction } from '../../../types/Direction'
import type { BotGameState } from '../../../types/BotStrategy'
import type { Position } from '../../../types/Position'
import { QTable } from './qtable'
import {
  DIRECTIONS,
  encodeObservation,
  findTarget,
  isInBlastRange,
} from './observation'
import { canEnterTile, manhattan, neighbour } from '../shared'
import { isMove } from './rewardKit'
import type { RLAction, RLBotStrategy, RLPolicy } from './types'

/**
 * Actions qui CHANGENT quelque chose dans l'état courant.
 *
 * Sans ce filtre, l'argmax peut élire une action sans effet — typiquement
 * un déplacement vers un mur. Et c'est un piège sans retour : se cogner
 * ne coûte rien (la distance à la cible ne change pas, donc récompense
 * nulle) alors que s'éloigner coûte vraiment. Une politique figée élit
 * donc le mur, reste sur place, retrouve le même état, et s'y bloque
 * indéfiniment. C'est ce qui figeait le Bomber.
 *
 * On ne garde donc que :
 *   - les directions où le Core accepterait le déplacement ;
 *   - 'bomb' si la case est libre, donc si la pose aboutirait ;
 *   - 'wait', mais SEULEMENT sous un souffle.
 *
 * Cette dernière restriction est la même leçon, apprise une seconde fois.
 * Le Ghost s'était déjà figé en valorisant `wait` 41.3 contre 41.0 pour le
 * meilleur déplacement, et on la lui avait retirée. Le Tracker est tombé
 * dans le même trou dès que le contact est devenu possible : il errait
 * cinq tours puis jouait `wait` indéfiniment. Attendre ne change rien à
 * l'état, donc l'état suivant est identique, donc la décision aussi —
 * une politique figée n'en sort jamais.
 *
 * Attendre reste permis quand l'agent est DANS un souffle : laisser une
 * bombe exploser à côté plutôt que de courir dedans est une vraie
 * décision, et c'est le seul cas où ne rien faire fait changer le monde.
 */
export function effectiveActions(
  state: BotGameState,
  selfId: string,
  allowed: readonly RLAction[],
): RLAction[] {
  const self = state.monsters.find((e) => e.id === selfId)
  if (!self) return []

  return allowed.filter((action) => {
    if (action === 'wait') return isInBlastRange(state, self.position)
    if (action === 'bomb') {
      return !(state.bombs ?? []).some(
        (bomb) => bomb.position.x === self.position.x && bomb.position.y === self.position.y,
      )
    }
    return canEnterTile(state.map, neighbour(self.position, action))
  })
}

/**
 * Repli quand la politique ne connaît pas l'état : survivre d'abord,
 * approcher ensuite. Volontairement simple — son rôle est d'éviter
 * l'absurde, pas de concurrencer la politique apprise.
 */
export function fallbackAction(
  state: BotGameState,
  selfId: string,
  allowed: readonly RLAction[],
): RLAction {
  const self = state.monsters.find((e) => e.id === selfId)
  if (!self || !self.alive) return 'wait'

  const moves = DIRECTIONS.filter(
    (direction) => allowed.includes(direction) && canEnterTile(state.map, neighbour(self.position, direction)),
  )

  // 1. En danger : première case voisine sûre, dans l'ordre canonique.
  if (isInBlastRange(state, self.position)) {
    const escape = moves.find((direction) => !isInBlastRange(state, neighbour(self.position, direction)))
    if (escape) return escape

    // Aucune voisine hors souffle — fréquent sur une petite carte, où une
    // bombe de portée 3 couvre toute la croix. Plutôt que d'attendre la mort
    // sur place, on s'écarte le plus possible de la bombe la plus proche :
    // le souffle peut encore s'arrêter sur un mur, et la fuite continue au
    // tick suivant.
    if (moves.length > 0 && (state.bombs ?? []).length > 0) {
      let best = moves[0]
      let bestDistance = -1
      for (const direction of moves) {
        const cell = neighbour(self.position, direction)
        const distance = Math.min(
          ...(state.bombs ?? []).map((bomb) => manhattan(cell, bomb.position)),
        )
        if (distance > bestDistance) {
          best = direction
          bestDistance = distance
        }
      }
      return best
    }

    return allowed.includes('wait') ? 'wait' : (moves[0] ?? 'wait')
  }

  // 2. Hors de danger : se rapprocher de la cible sans entrer dans un souffle.
  const target = findTarget(state, selfId)
  if (target) {
    const safe = moves.filter((direction) => !isInBlastRange(state, neighbour(self.position, direction)))
    let best: RLAction | null = null
    let bestDistance = manhattan(self.position, target.position)

    for (const direction of safe) {
      const distance = manhattan(neighbour(self.position, direction), target.position)
      if (distance < bestDistance) {
        best = direction
        bestDistance = distance
      }
    }
    if (best) return best
  }

  return allowed.includes('wait') ? 'wait' : (moves[0] ?? 'wait')
}

/**
 * Marge en dessous de laquelle deux valeurs Q sont considérées comme
 * équivalentes : 2 % de la valeur maximale.
 *
 * L'entraînement laisse du bruit. Un argmax STRICT transforme ce bruit en
 * comportement : le Ghost choisissait `right` avec 52.06 contre 51.59, puis
 * `left` avec 48.92 contre 48.74, et oscillait indéfiniment entre deux
 * cases sans jamais approcher sa cible. Des écarts de 0,2 sur des valeurs
 * autour de 50 ne sont pas une préférence apprise.
 */
const TIE_MARGIN_RATIO = 0.02

/**
 * Meilleure action, les quasi-égalités étant départagées en faveur de la
 * PROGRESSION vers la cible.
 *
 * C'est ce qui casse les cycles d'une politique figée et sans mémoire :
 * l'observation ne dit pas d'où l'agent vient, donc rien n'empêche deux
 * états voisins de se renvoyer la balle. À valeur Q équivalente, on préfère
 * donc se rapprocher. Le départage final suit l'ordre canonique des
 * actions, jamais le hasard : deux parties identiques restent identiques.
 */
function bestActionTowardsTarget(
  table: QTable,
  observation: string,
  state: BotGameState,
  selfId: string,
  possibles: readonly RLAction[],
): RLAction | null {
  if (possibles.length === 0) return null

  const valeurs = possibles.map((action) => table.get(observation, action))
  const max = Math.max(...valeurs)
  // Table creuse : un état inconnu vaut 0 partout, l'appelant doit alors
  // passer au repli heuristique plutôt que de jouer un argmax arbitraire.
  if (max === 0) return null

  const marge = Math.abs(max) * TIE_MARGIN_RATIO
  const exAequo = possibles.filter((_, i) => max - valeurs[i] <= marge)
  if (exAequo.length === 1) return exAequo[0]

  const self = state.monsters.find((e) => e.id === selfId)
  const target = self ? findTarget(state, selfId) : null
  if (!self || !target) return exAequo[0]

  let meilleure = exAequo[0]
  let meilleureDistance = Number.POSITIVE_INFINITY
  for (const action of exAequo) {
    // 'bomb' et 'wait' ne déplacent pas : elles ne progressent jamais.
    // `isMove` exclut 'bomb' et 'wait' : le reste est bien une Direction.
    const cible = isMove(action)
      ? neighbour(self.position, action as Direction)
      : self.position
    const distance = manhattan(cible, target.position)
    if (distance < meilleureDistance) {
      meilleure = action
      meilleureDistance = distance
    }
  }

  return meilleure
}


/**
 * Longueur de la piste gardée derrière chaque ennemi.
 *
 * Quatre cases, parce que c'est la taille du plus petit cycle qu'une
 * politique figée peut tenir indéfiniment : un carré. Deux ne suffisent
 * pas — c'est ce que couvrait déjà `direction`, et le Tracker passait
 * quand même : (1,1) → (2,1) → (2,2) → (1,2) → (1,1), avec des écarts de
 * Q francs, donc pas du bruit qu'une marge d'ex aequo pourrait absorber.
 */
const LONGUEUR_PISTE = 4

/**
 * Mémoire de déplacement d'un ennemi : les dernières cases occupées.
 *
 * ⚠️ C'est un état caché, porté par la stratégie et non par `BotGameState`.
 * C'est délibéré : l'alternative serait d'ajouter un champ au contrat
 * partagé, pour un besoin qui ne concerne que les politiques figées. La
 * piste est indexée par identifiant d'ennemi et repart de zéro dès que la
 * case courante n'est pas voisine de la précédente — nouvelle partie,
 * réapparition, ou simple saut. Le déterminisme est préservé : même suite
 * d'appels, même décisions.
 */
function suivrePiste(
  pistes: Map<string, Position[]>,
  selfId: string,
  position: Position,
): readonly Position[] {
  const precedente = pistes.get(selfId) ?? []
  const derniere = precedente[precedente.length - 1]

  const continue_ =
    derniere === undefined ||
    Math.abs(derniere.x - position.x) + Math.abs(derniere.y - position.y) <= 1

  const piste = continue_ ? [...precedente, position] : [position]
  const taillee = piste.slice(-LONGUEUR_PISTE)
  pistes.set(selfId, taillee)

  // La case courante n'est pas un obstacle pour elle-même.
  return taillee.slice(0, -1)
}

/**
 * Actions qui ne ramènent pas l'ennemi sur ses pas.
 *
 * Renvoie `possibles` inchangé si toutes mènent sur la piste : dans un
 * couloir sans issue, revenir en arrière est la seule chose à faire, et
 * un ennemi immobile serait pire qu'un ennemi qui recule.
 */
function actionsHorsPiste(
  state: BotGameState,
  selfId: string,
  possibles: readonly RLAction[],
  piste: readonly Position[],
): readonly RLAction[] {
  if (piste.length === 0) return possibles

  const self = state.monsters.find((e) => e.id === selfId)
  if (!self) return possibles

  const neuves = possibles.filter((action) => {
    if (!isMove(action)) return true
    const cible = neighbour(self.position, action as Direction)
    return !piste.some((vue) => vue.x === cible.x && vue.y === cible.y)
  })

  return neuves.length > 0 ? neuves : possibles
}

/**
 * Construit un ennemi RL jouable à partir d'une politique figée.
 *
 * @param type    type d'ennemi, aligné sur le mode normal (ex. 'bomber')
 * @param policy  politique entraînée hors-ligne
 * @param allowed actions permises à cet ennemi
 */
export function createRLBot(
  type: string,
  policy: RLPolicy,
  allowed: readonly RLAction[] = policy.actions,
): RLBotStrategy {
  const table = QTable.fromPolicy(policy)
  const pistes = new Map<string, Position[]>()

  return {
    type,
    policy,
    decide(state: BotGameState, selfId: string): RLAction {
      const observation = encodeObservation(state, selfId)
      // Agent mort ou absent de l'état : rien à décider. On renvoie 'wait',
      // qui est le no-op universel de `applyAction`, même pour un ennemi dont
      // l'ensemble d'actions ne contient pas 'wait' (le Slime, qui bouge
      // toujours) : il n'y a alors de toute façon aucune action à jouer.
      if (observation === null) return 'wait'

      // L'argmax ne porte que sur les actions praticables : une politique
      // figée élirait sinon un déplacement vers un mur et s'y bloquerait.
      const possibles = effectiveActions(state, selfId, allowed)
      if (possibles.length === 0) return 'wait'

      // Une politique figée qui entre dans un cycle n'en sort JAMAIS : même
      // état, même décision, indéfiniment. On retire donc les retours sur
      // les cases récemment quittées, sauf s'il n'en reste aucune autre.
      const self = state.monsters.find((e) => e.id === selfId)
      const piste = self ? suivrePiste(pistes, selfId, self.position) : []
      const neuves = actionsHorsPiste(state, selfId, possibles, piste)

      return (
        bestActionTowardsTarget(table, observation, state, selfId, neuves) ??
        fallbackAction(state, selfId, allowed)
      )
    },
  }
}

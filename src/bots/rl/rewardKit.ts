/**
 * ============================================================
 * Trousse de récompenses — briques communes aux 6 ennemis RL
 * ------------------------------------------------------------
 * Tous les ennemis partagent les mêmes enjeux de base : ne pas
 * mourir, éviter les souffles, et se rapprocher ou non de leur
 * cible. Ces briques évitent de réécrire ce socle six fois ; chaque
 * RLxxxBot.ts n'ajoute que ce qui le caractérise.
 *
 * ⚠️ LIMITE STRUCTURANTE, valable pour les 6 ennemis.
 * Le Core ne modélise AUCUNE des capacités de leurs fiches :
 *   - pas de vitesse par entité (Ghost 0.5, Sprinter 2.0) ;
 *   - pas de traversée de murs destructibles (Ghost) ;
 *   - pas de bouclier ni de PV multiples (Gardien, 3 PV) ;
 *   - pas d'immunité du poseur (Bomber).
 * `movePlayer` avance d'une case, `resolveGameRules` tue en un coup,
 * et `canMoveTo` bloque tout le monde de la même façon.
 *
 * Les 6 ennemis RL ne se distinguent donc que par trois leviers :
 * leurs ACTIONS permises, leur RÉCOMPENSE, et leurs SCÉNARIOS. Leurs
 * capacités propres resteront invisibles tant que le Core ne les
 * aura pas implémentées — ce n'est pas au mode RL de les simuler
 * dans son coin, sous peine de redéfinir les règles du jeu.
 * ============================================================
 */

import type { BotGameState } from '../../../types/BotStrategy'
import type { BotEntity, BotPlayerRef } from '../../../types/BotStrategy'

import type { Position } from '../../../types/Position'
import { findTarget, isInBlastRange } from './observation'
import { manhattan } from '../shared'
import type { RLAction } from './types'

/** Barème commun. Chaque ennemi peut le surcharger partiellement. */
export const BASE_REWARDS = {
  death: -100,
  kill: 100,
  inDanger: -8,
  idle: -0.2,
} as const

/** Un joueur de l'état, par identifiant. Sert à retrouver la CIBLE. */
export function playerById(state: BotGameState, id: string): BotPlayerRef | undefined {
  return state.players.find((p) => p.id === id)
}

/**
 * L'AGENT lui-même, par identifiant.
 *
 * Un ennemi RL vit dans `state.enemies` depuis #207, pas dans
 * `state.players`. Le confondre avec un joueur était la cause du blocage
 * total du mode RL : l'agent ne se trouvait plus, l'observation renvoyait
 * `null`, et les six répondaient `wait` indéfiniment.
 */
export function selfById(state: BotGameState, id: string): BotEntity | undefined {
  return state.monsters.find((e) => e.id === id)
}

/** Centre géométrique de la carte — repère de garde du Gardien. */
export function mapCentre(state: BotGameState): Position {
  return {
    x: Math.floor(state.map.width / 2),
    y: Math.floor(state.map.height / 2),
  }
}

/**
 * Issue terminale commune : mort de l'agent, ou élimination de sa cible.
 * Renvoie `null` si l'épisode continue, auquel cas l'appelant applique
 * sa propre récompense.
 */
export function terminalReward(
  before: BotGameState,
  after: BotGameState,
  selfId: string,
  rewards: { death: number; kill: number } = BASE_REWARDS,
): number | null {
  const selfBefore = selfById(before, selfId)
  const selfAfter = selfById(after, selfId)
  if (!selfBefore || !selfAfter) return 0

  if (selfBefore.alive && !selfAfter.alive) return rewards.death

  const targetBefore = findTarget(before, selfId)
  if (targetBefore) {
    const targetAfter = playerById(after, targetBefore.id)
    if (targetAfter && !targetAfter.alive) return rewards.kill
  }

  return null
}

/** Pénalité si l'agent termine le tick dans un souffle actif. */
export function dangerPenalty(
  after: BotGameState,
  selfId: string,
  penalty: number = BASE_REWARDS.inDanger,
): number {
  const self = selfById(after, selfId)
  if (!self || !self.alive) return 0
  return isInBlastRange(after, self.position) ? penalty : 0
}

/**
 * Facteur d'actualisation du façonnage, identique au `gamma` de
 * l'entraînement (voir `TrainConfig`). Les deux DOIVENT coïncider : c'est
 * la condition de l'invariance démontrée par Ng et al.
 */
export const SHAPING_GAMMA = 0.9

/**
 * Façonnage par POTENTIEL : `r = γ·Φ(s′) − Φ(s)`, avec `Φ(s)` l'opposé de
 * la distance à la cible.
 *
 * Pourquoi cette forme plutôt qu'un simple « +2 si je me rapproche, −1 si
 * je m'éloigne » : un façonnage par potentiel est *invariant en politique*
 * (Ng, Harada & Russell, 1999). Il ne peut pas créer de comportement optimal
 * que la récompense de fond ne justifie pas, alors qu'un barème asymétrique
 * le pouvait : avec closer 1,5 contre farther −2, tout contournement
 * devenait net négatif et l'agent restait collé au mur.
 *
 * ⚠️ Ce que cette forme ne fait PAS, contrairement à ce qu'on lit souvent :
 * avec γ < 1, un aller-retour ne rapporte pas zéro. Le télescopage n'est
 * exact qu'à γ = 1. Concrètement, à distance 10, avancer puis reculer donne
 * +1,9 puis 0. Ce qui est garanti, c'est que PROGRESSER RAPPORTE
 * STRICTEMENT PLUS QU'OSCILLER (+3,7 contre +1,9 sur deux pas) — et c'est
 * cela qui retire aux cycles leur intérêt, pas une annulation exacte.
 *
 * C'est la correction de fond des oscillations et des blocages : le
 * départage des quasi-égalités dans `agent.ts` les rattrapait après coup,
 * ici ils n'ont plus de raison d'apparaître.
 *
 * `weight` laisse chaque ennemi doser sa pression — multiplier un
 * potentiel par une constante reste un potentiel, donc la propriété tient.
 */
export function potentialShaping(
  before: BotGameState,
  after: BotGameState,
  selfId: string,
  weight: number,
): number {
  const selfBefore = selfById(before, selfId)
  const selfAfter = selfById(after, selfId)
  // On garde la cible d'AVANT : comparer deux cibles différentes rendrait le
  // potentiel incohérent et ferait perdre l'invariance.
  const targetBefore = findTarget(before, selfId)
  if (!selfBefore || !selfAfter || !targetBefore) return 0

  const cibleApres = playerById(after, targetBefore.id)
  if (!cibleApres) return 0

  const phiAvant = -manhattan(selfBefore.position, targetBefore.position)
  const phiApres = -manhattan(selfAfter.position, cibleApres.position)

  return weight * (SHAPING_GAMMA * phiApres - phiAvant)
}

/**
 * Récompense de poursuite : positive si l'agent s'est rapproché de la
 * cible qu'il visait avant d'agir, négative s'il s'en est éloigné.
 *
 * On mesure par rapport à la cible d'AVANT : si elle meurt ou si une
 * autre devient plus proche, comparer deux cibles différentes
 * produirait un signal incohérent.
 */
export function pursuitReward(
  before: BotGameState,
  after: BotGameState,
  selfId: string,
  closer: number,
  farther: number,
): number {
  const selfBefore = selfById(before, selfId)
  const selfAfter = selfById(after, selfId)
  const targetBefore = findTarget(before, selfId)
  if (!selfBefore || !selfAfter || !targetBefore) return 0

  const was = manhattan(selfBefore.position, targetBefore.position)
  const now = manhattan(selfAfter.position, targetBefore.position)
  if (now < was) return closer
  if (now > was) return farther
  return 0
}

/**
 * Prime de contact : l'agent vient d'arriver au corps à corps avec sa
 * cible (distance 1).
 *
 * C'est l'objectif des 4 poursuivants, dont la fiche annonce
 * `damage: 1` infligé au contact. Le Core ne modélise PAS ces dégâts
 * — `resolveGameRules` ne tue que par explosion — donc le contact n'a
 * aucun effet en jeu aujourd'hui. On le récompense quand même, pour
 * que la politique apprenne le bon objectif : le jour où le Core
 * appliquera les dégâts au contact, ces agents sauront déjà le
 * chercher, sans réentraînement.
 *
 * La cible occupant sa case, `canMoveTo` empêche de toute façon de
 * marcher dessus : la distance 1 est le plus près qu'on puisse être.
 */
export function contactReward(
  before: BotGameState,
  after: BotGameState,
  selfId: string,
  bonus: number,
): number {
  const selfBefore = selfById(before, selfId)
  const selfAfter = selfById(after, selfId)
  const targetBefore = findTarget(before, selfId)
  if (!selfBefore || !selfAfter || !targetBefore) return 0

  const was = manhattan(selfBefore.position, targetBefore.position)
  const now = manhattan(selfAfter.position, targetBefore.position)
  return now === 1 && was > 1 ? bonus : 0
}

/** Vrai si l'action est un déplacement (et non 'bomb' ni 'wait'). */
export function isMove(action: RLAction): boolean {
  return action !== 'bomb' && action !== 'wait'
}

/** Vrai si les deux positions partagent une ligne ou une colonne. */
export function isAligned(a: Position, b: Position): boolean {
  return a.x === b.x || a.y === b.y
}

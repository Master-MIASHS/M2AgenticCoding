/**
 * ============================================================
 * Pilote des ennemis — le point d'entrée pour le Game Core
 * ------------------------------------------------------------
 * Les six stratégies existent et sont testées, mais rien ne les
 * appelle : en partie, aucun ennemi ne bouge (#199, signalé en
 * #147). Ce fichier comble ce manque depuis le périmètre Bots.
 *
 * Tout tient en un appel, à placer dans la boucle de jeu à côté
 * de `tick(state)` :
 *
 *   state = stepEnemies(state, { memory })
 *
 * ── Les ennemis viennent de `state.enemies` ───────────────────
 *
 * Champ ajouté au contrat par #207. Une première version de ce
 * pilote les représentait comme des `Player`, faute de modèle :
 * ce contournement est supprimé, et avec lui ses effets de bord —
 * un ennemi comptait comme survivant, pouvait être désigné
 * vainqueur, et aurait été dessiné avec un sprite de joueur.
 *
 * ── Ce que ce fichier ne décide pas ───────────────────────────
 *
 * Aucune règle de jeu. La validation d'un déplacement vient de
 * `canMoveTo`, et ses CONSÉQUENCES — dégâts au contact, mort dans
 * un souffle, fin de manche — de `resolveGameRules`, que #207 a
 * étendu aux ennemis. Le pilote déplace, le Core décide.
 *
 * ⚠️ SEUL MANQUE CÔTÉ CORE : il n'existe pas d'action
 * `moveEnemy(state, enemyId, direction)` ; `movePlayer` ne touche
 * que `state.players`. `applyEnemyMove` ci-dessous en tient lieu,
 * en déléguant tout ce qui peut l'être. À remplacer par une action
 * du Core dès qu'elle existera — demandé dans #199.
 * ============================================================
 */

import type { BotEntity, BotGameState, BotPlayerRef } from '../../types/BotStrategy'
import type { Direction } from '../../types/Direction'
import type { GameState } from '../../types/GameState'
import type { Position } from '../../types/Position'
import { canMoveTo, resolveGameRules } from '../core/rules'
import {
  BOMB_DEFAULT_DAMAGE,
  BOMB_DEFAULT_RANGE,
  BOMB_FUSION_TICKS,
  BOMB_MAX_PER_PLAYER,
} from '../objects/config'
import { ENEMY_CONFIGS } from '../characters/enemyConfig'
import type { EnemyType } from '../characters/enemyConfig'
import { baseTypeOf, isAdaptiveKey, isRlKey } from './rl/definitions'
import {
  createDepsContext,
  createOrchestratedStore,
  isOrchestratedType,
  stepOrchestratedEnemy,
} from './deps'
import type { OrchestratedStore } from './deps'
import { botDefinitionFor, strategyFor } from './registry'
import { neighbour } from './shared'
import {
  createAdaptiveGhostBrain,
  type AdaptiveGhostBrain,
} from './strategies/AdaptiveGhostBot'
import {
  createAdaptiveTrackerBrain,
  type AdaptiveTrackerBrain,
} from './strategies/AdaptiveTrackerBot'

/**
 * Capacités que les fiches d'ennemis annoncent mais que le Core
 * n'implémente pas — et qu'il faut donc retirer de la vue donnée aux
 * stratégies.
 *
 * Sans ce filtre, le résultat est un blocage net, observé dès le premier
 * test d'intégration : le Ghost consulte
 * `can_pass_through_destructible_wall`, juge le mur franchissable, décide
 * d'avancer… et `canMoveTo` refuse, parce que le Core bloque
 * WALL_DESTRUCTIBLE pour tout le monde. Il redécide la même chose au tick
 * suivant et reste collé au mur indéfiniment.
 *
 * Mentir à une stratégie sur ce que le monde permet produit toujours ce
 * genre d'impasse. Tant que le Core n'honore pas une capacité, l'ennemi
 * doit raisonner sans elle — et il contourne alors le mur, ce qui est un
 * comportement correct, à défaut d'être celui de sa fiche.
 *
 * Les dégâts au contact n'y figurent plus : #207 les implémente dans
 * `resolveGameRules`. Liste à vider de même à mesure que le Core avance.
 */
export const CAPACITES_NON_HONOREES_PAR_LE_CORE: readonly string[] = [
  // canMoveTo bloque WALL_DESTRUCTIBLE sans regarder les capacités.
  'can_pass_through_destructible_wall',
  // Aucune destruction de bloc par déplacement côté Core.
  'can_destroy_blocks',
]

/** Un ennemi de l'état, réduit à ce dont le pilote a besoin. */
export interface EnemyRef {
  readonly id: string
  readonly type: string
}

/** Les ennemis chargés dans l'état, vivants ou non. */
export function enemiesOf(state: GameState): readonly BotEntity[] {
  return state.enemies ?? []
}

/** Références des ennemis chargés — pratique pour les appelants et les tests. */
export function enemyRefs(state: GameState): EnemyRef[] {
  return enemiesOf(state).map((enemy) => ({ id: enemy.id, type: enemy.type }))
}

/**
 * Construit la vue que les stratégies consomment (`BotGameState`).
 *
 * Depuis #207, l'écart avec `GameState` est mince : les ennemis et le tick
 * y sont. Seules les capacités non honorées sont retirées — le jour où
 * cette liste sera vide, cette fonction ne sera plus qu'une projection.
 */
export function toBotGameState(state: GameState, tick?: number): BotGameState {
  const players: BotPlayerRef[] = state.players.map((p) => ({
    id: p.id,
    position: p.position,
    alive: p.alive,
  }))

  const monsters: BotEntity[] = enemiesOf(state).map((enemy) => ({
    ...enemy,
    abilities: enemy.abilities.filter(
      (capacite) => !CAPACITES_NON_HONOREES_PAR_LE_CORE.includes(capacite),
    ),
  }))

  return {
    map: state.map,
    players,
    monsters,
    tick: tick ?? state.tick ?? 0,
    // Sans les bombes, une stratégie ne peut pas voir le danger.
    bombs: state.bombs,
    explosions: state.explosions,
  }
}

/**
 * Un ennemi peut-il entrer sur cette case ?
 *
 * `canMoveTo` couvre le terrain, les bombes et les joueurs, mais il
 * raisonne sur `state.players` : il ignore les collisions entre ennemis,
 * qu'on ajoute donc ici.
 */
export function canEnemyMoveTo(state: GameState, enemyId: string, position: Position): boolean {
  // Un ennemi peut entrer sur la case d'un joueur vivant : c'est le contact (#232, #244).
  // Sauf les bots RL : leurs politiques (src/bots/rl/policies) ont été entraînées avec
  // l'ancienne règle, et réentraînées avec celle-ci elles ne font plus mieux qu'une
  // politique vide. TODO(Bots/IA) : adapter leurs récompenses, réentraîner, retirer l'exception.
  const enemy = enemiesOf(state).find((e) => e.id === enemyId)
  // 'rl' : type de l'agent pendant l'entraînement (rl/scenarios.ts).
  const blockedByPlayers = enemy !== undefined && (enemy.type === 'rl' || isRlKey(enemy.type))
  if (!canMoveTo(state, enemyId, position, { blockedByPlayers })) return false

  return !enemiesOf(state).some(
    (autre) =>
      autre.alive &&
      autre.id !== enemyId &&
      autre.position.x === position.x &&
      autre.position.y === position.y,
  )
}

/**
 * Déplace un ennemi d'une case et renvoie le nouvel état.
 *
 * Tient lieu du `moveEnemy` que le Core n'expose pas encore. Les
 * conséquences ne sont pas décidées ici : on repasse par
 * `resolveGameRules`, exactement comme `movePlayer` le fait pour un
 * joueur. C'est le Core qui applique les dégâts au contact et la fin de
 * manche.
 */
export function applyEnemyMove(
  state: GameState,
  enemyId: string,
  direction: Direction,
): GameState {
  if (state.status !== 'playing') return state

  const enemy = enemiesOf(state).find((e) => e.id === enemyId)
  if (!enemy || !enemy.alive) return state

  const cible = neighbour(enemy.position, direction)
  if (!canEnemyMoveTo(state, enemyId, cible)) return state

  // On met aussi à jour l'orientation, comme `movePlayer` le fait pour un
  // joueur : c'est la mémoire dont les stratégies se servent pour ne pas
  // faire demi-tour indéfiniment.
  const enemies = enemiesOf(state).map((e) =>
    e.id === enemyId ? { ...e, position: cible, direction } : e,
  )

  return resolveGameRules({ ...state, enemies })
}

/** Un brain adaptatif (Ghost ou Tracker), muté en place à chaque décision. */
export type AdaptiveBrain = AdaptiveGhostBrain | AdaptiveTrackerBrain

/**
 * Fabriques des brains adaptatifs, par type de BASE d'ennemi.
 *
 * Le pilote est le seul endroit qui CRÉE un brain : les stratégies ne
 * font que le muter. C'est ce qui garantit qu'aucune référence brain
 * n'est partagée avec le `GameState` — voir `adaptiveBrains`.
 *
 * La clé du registre porte le préfixe `adaptive-` ; on la résout avec
 * `baseTypeOf` avant de venir ici, comme pour toute lecture par type.
 */
const ADAPTIVE_BRAIN_FACTORIES: Readonly<Record<string, () => AdaptiveBrain>> = {
  ghost: createAdaptiveGhostBrain,
  tracker: createAdaptiveTrackerBrain,
}

/**
 * Nombre de bombes qu'un ennemi peut avoir posées en même temps.
 *
 * La valeur vient de sa fiche dans `src/characters/enemyConfig.ts` — le
 * Bomber a `bombCapacity: 1` — et retombe sur la capacité par défaut de
 * Bombs/Objects quand la fiche ne dit rien. Un ennemi RL porte une clé
 * préfixée (`rl-bomber`), d'où le passage par `baseTypeOf` : les deux
 * modes jouent le même personnage, avec les mêmes limites.
 */
function bombCapacityOf(enemy: BotEntity): number {
  const fiche = ENEMY_CONFIGS[baseTypeOf(enemy.type) as EnemyType]
  return fiche?.bombCapacity ?? BOMB_MAX_PER_PLAYER
}

/**
 * Fait poser une bombe à un ennemi, et renvoie le nouvel état.
 *
 * ⚠️ DÉFAUT CORRIGÉ ICI. `placeBomb` du Core ne cherche le poseur que dans
 * `state.players` : appelé avec l'identifiant d'un ennemi, il ne faisait
 * RIEN, silencieusement. Le Bomber était donc inoffensif depuis le passage
 * à `state.enemies` — vérifié, zéro bombe posée en vingt ticks — et aucun
 * test ne le voyait, faute de tester la pose.
 *
 * Les valeurs ne sont pas inventées : mèche et portée par défaut viennent
 * de `src/objects/config.ts`, la configuration centrale de Bombs/Objects,
 * qui prévoit explicitement que « les ennemis surchargent ces valeurs par
 * défaut avec leurs propres stats ». On lit donc la portée et les dégâts de
 * la fiche de l'ennemi quand elle les précise.
 *
 * À remplacer par une action du Core (`placeBombForEnemy`) dès qu'elle
 * existera — demandé dans #199, comme `moveEnemy`.
 */
export function applyEnemyBomb(state: GameState, enemyId: string): GameState {
  if (state.status !== 'playing') return state

  const enemy = enemiesOf(state).find((e) => e.id === enemyId)
  if (!enemy || !enemy.alive) return state

  // Une seule bombe par case, comme le fait le Core pour un joueur.
  const occupee = state.bombs.some(
    (b) => b.position.x === enemy.position.x && b.position.y === enemy.position.y,
  )
  if (occupee) return state

  // ...et pas plus de bombes actives que sa fiche ne l'autorise. Sans ce
  // plafond, un Bomber pouvait en semer une sur chaque case traversée,
  // alors que `bombCapacity: 1` lui en accorde une seule : la case libre
  // suffisait, personne ne comptait les bombes déjà posées.
  const posees = state.bombs.filter((b) => b.ownerId === enemyId).length
  if (posees >= bombCapacityOf(enemy)) return state

  const bombe = {
    id: crypto.randomUUID(),
    ownerId: enemyId,
    position: { ...enemy.position },
    range: enemy.stats.range ?? BOMB_DEFAULT_RANGE,
    timer: BOMB_FUSION_TICKS,
    damage: enemy.stats.damage ?? BOMB_DEFAULT_DAMAGE,
  }

  return { ...state, bombs: [...state.bombs, bombe] }
}

/**
 * Mémoire du pilote entre deux ticks.
 *
 * Le Bomber, le Sprinter, le Gardien et le Slime gardent un état propre
 * que `BotEntity` ne porte pas : mode de leur machine à états, bouclier et
 * cooldown, cap en vecteur. Leur version adaptative (#198, clé
 * `adaptive-*`) va plus loin : son brain d'observation est créé par le
 * pilote au premier tick et porté par l'entité du magasin (`orchestrated`)
 * — jamais dans le `GameState`. Les versions adaptatives du Ghost et du
 * Tracker y gardent aussi leur brain d'observation (cloné, voir
 * `adaptiveBrains`). L'appelant conserve donc ce magasin d'un tick au
 * suivant — sans lui, ces ennemis repartiraient de zéro à chaque tour et
 * leurs mémoires ne serviraient à rien.
 */
export interface EnemyMemory {
  readonly orchestrated: OrchestratedStore
  /**
   * Le Ghost et le Tracker adaptatifs MUTENT leur brain à chaque
   * décision (observation du joueur, compteur de stagnation). Or
   * l'entité vit dans `state.enemies`, que le Core traite comme
   * immuable : un brain partagé serait muté en cachette à chaque tick.
   *
   * Le pilote garde donc un exemplaire PAR IDENTIFIANT ici, et l'attache
   * à la vue consommée par la stratégie. Si l'entité porte déjà un brain
   * (`createAdaptiveGhost` / `createAdaptiveTracker`), on en clone un —
   * jamais la référence — au premier tick.
   */
  readonly adaptiveBrains: Map<string, AdaptiveBrain>
}

/** Crée la mémoire à passer à `stepEnemies` tout au long d'une partie. */
export function createEnemyMemory(): EnemyMemory {
  return { orchestrated: createOrchestratedStore(), adaptiveBrains: new Map() }
}

export interface StepEnemiesOptions {
  /** Numéro du tick, transmis aux stratégies. Par défaut `state.tick`. */
  readonly tick?: number
  /**
   * Mémoire conservée entre les ticks, pour les ennemis orchestrés.
   * Omise, elle est recréée à chaque appel et leur machine à états repart
   * de zéro.
   */
  readonly memory?: EnemyMemory
  /** Durée du tick en ms, transmise aux orchestrations. */
  readonly dt?: number
  /**
   * Par défaut, un ennemi d'un type inconnu est ignoré : le pilote ne doit
   * pas faire tomber la partie parce qu'un type n'a pas de stratégie.
   */
  readonly onUnknownType?: 'ignore' | 'throw'
  /** Restreint le tour à ces ennemis. Par défaut, tous ceux de l'état. */
  readonly only?: readonly string[]
}

/**
 * Fait jouer un tour à chaque ennemi vivant et renvoie le nouvel état.
 *
 * Les ennemis jouent dans l'ordre de `state.enemies`, et chacun décide à
 * partir de l'état déjà modifié par les précédents : deux ennemis ne
 * peuvent donc pas viser la même case au même tick.
 *
 * Fonction pure : elle ne mute pas l'état reçu.
 */
export function stepEnemies(state: GameState, options: StepEnemiesOptions = {}): GameState {
  if (state.status !== 'playing') return state

  const memoire = options.memory ?? createEnemyMemory()
  let courant = state

  for (const depart of enemiesOf(state)) {
    if (options.only && !options.only.includes(depart.id)) continue

    const enemy = enemiesOf(courant).find((e) => e.id === depart.id)
    if (!enemy || !enemy.alive) continue

    const vue = toBotGameState(courant, options.tick)

    // Voie ORCHESTRÉE : ces ennemis appliquent eux-mêmes leurs
    // déplacements via leurs dépendances, au lieu de renvoyer une
    // intention. Ils ne respectent pas `BotStrategy`.
    if (isOrchestratedType(enemy.type)) {
      const ctx = createDepsContext(courant)
      stepOrchestratedEnemy(
        ctx,
        memoire.orchestrated,
        { id: enemy.id, type: enemy.type },
        vue,
        options.dt ?? 16,
      )
      courant = ctx.state
      continue
    }

    // Voie CONTRAT : l'ennemi renvoie une BotAction, le pilote l'applique.
    const definition = botDefinitionFor(enemy.type)
    if (!definition) {
      if (options.onUnknownType === 'throw') strategyFor(enemy.type)
      continue
    }

    // Les versions adaptatives de Ghost et Tracker mutent leur brain à
    // chaque décision : il vit donc dans la mémoire du pilote (voir
    // EnemyMemory.adaptiveBrains), pas dans l'entité. On l'attache à la
    // vue, que la stratégie consomme — l'état du Core reste intact.
    // Seules les clés `adaptive-*` en ont : les clés nues et `rl-*`
    // n'en portent pas, et on ne doit pas en créer.
    const fabrique = isAdaptiveKey(enemy.type)
      ? ADAPTIVE_BRAIN_FACTORIES[baseTypeOf(enemy.type)]
      : undefined
    if (fabrique) {
      let brain = memoire.adaptiveBrains.get(enemy.id)
      if (!brain) {
        const porteur = enemy as { brain?: AdaptiveBrain }
        brain = porteur.brain ? structuredClone(porteur.brain) : fabrique()
        memoire.adaptiveBrains.set(enemy.id, brain)
      }
      const vueMonstre = vue.monsters.find((m) => m.id === enemy.id)
      if (vueMonstre) (vueMonstre as { brain?: AdaptiveBrain }).brain = brain
    }

    const action = definition.strategy.decide(vue, enemy.id)

    if (action.bomb) {
      courant = applyEnemyBomb(courant, enemy.id)
    }
    if (action.direction !== 'none') {
      courant = applyEnemyMove(courant, enemy.id, action.direction)
    }
  }

  return courant
}

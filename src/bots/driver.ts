/**
 * ============================================================
 * Pilote des ennemis — le point d'entrée pour le Game Core
 * ------------------------------------------------------------
 * Les six stratégies existent et sont testées, mais rien ne les
 * appelait : en partie, aucun ennemi ne bougeait (voir #199, et le
 * signalement en #147). Ce fichier comble ce manque DEPUIS LE
 * PÉRIMÈTRE BOTS, sans toucher au Core ni au GameController.
 *
 * Tout tient en un appel :
 *
 *   state = stepEnemies(state, enemies)
 *
 * à placer dans la boucle de jeu, à côté de `tick(state)`.
 *
 * ── Comment les ennemis sont représentés ──────────────────────
 *
 * Comme des `Player` du `GameState`, avec des identifiants dédiés
 * (`enemy-ghost-1`...). C'est ce qui rend l'intégration possible
 * SANS modifier `types/GameState.ts`, qui ne modélise aucun
 * monstre : le Core sait déjà déplacer un joueur, gérer ses
 * collisions et le tuer dans un souffle. On réutilise tout ça.
 *
 * ── Ce que ce fichier NE fait PAS, délibérément ───────────────
 *
 * Il n'applique aucune règle de jeu lui-même : il appelle
 * `movePlayer` du Core. Lire et appeler l'API publique du Core
 * n'est pas sortir du périmètre Bots ; la modifier le serait.
 *
 * ⚠️ POINT À TRANCHER HORS PÉRIMÈTRE BOTS, signalé dans #199 :
 * `resolveGameRules` traite tous les joueurs symétriquement
 * (`survivors === 1` ⇒ victoire). Avec un humain et trois ennemis,
 * si l'humain meurt il reste trois survivants et la partie ne
 * s'arrête pas. La correction appartient à Core/Rules ou au
 * GameController — pas ici.
 * ============================================================
 */

import type {
  BotAction,
  BotEntity,
  BotGameState,
  BotPlayerRef,
} from '../../types/BotStrategy'
import type { Direction } from '../../types/Direction'
import type { GameState } from '../../types/GameState'
import { movePlayer } from '../core/actions'
import { botDefinitionFor, strategyFor } from './registry'
import {
  createDepsContext,
  createOrchestratedStore,
  isOrchestratedType,
  stepOrchestratedEnemy,
} from './deps'
import type { OrchestratedStore } from './deps'

/**
 * Capacités que les fiches d'ennemis annoncent mais que le Core
 * n'implémente PAS — et qu'il faut donc retirer de la vue donnée aux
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
 * À retirer de cette liste à mesure que le Core les implémente (#199).
 */
export const CAPACITES_NON_HONOREES_PAR_LE_CORE: readonly string[] = [
  // canMoveTo bloque WALL_DESTRUCTIBLE sans regarder les capacités.
  'can_pass_through_destructible_wall',
  // Aucune destruction de bloc par déplacement côté Core.
  'can_destroy_blocks',
]

/** Un ennemi présent dans `state.players`, et son type d'ennemi. */
export interface EnemyRef {
  /** Identifiant dans `state.players`. */
  readonly id: string
  /** Type d'ennemi tel que le registre le connaît ('ghost', 'tracker'...). */
  readonly type: string
}

/**
 * Construit la vue que les stratégies consomment (`BotGameState`) à
 * partir du `GameState` du Core.
 *
 * C'est ici que vit l'écart entre les deux modèles, et nulle part
 * ailleurs : le `GameState` n'a que `players`, le contrat des bots
 * veut `monsters` et un `tick`. Le jour où Core/Rules modélisera les
 * ennemis, c'est cette seule fonction qui disparaîtra.
 *
 * Les caractéristiques de chaque ennemi (stats, capacités, difficulté)
 * ne sont pas inventées : elles viennent de la fabrique du registre,
 * seule `alive` et la position étant reprises de l'état réel.
 */
export function toBotGameState(
  state: GameState,
  enemies: readonly EnemyRef[],
  tick = 0,
): BotGameState {
  const identifiants = new Set(enemies.map((e) => e.id))

  const monsters: BotEntity[] = []
  for (const enemy of enemies) {
    const joueur = state.players.find((p) => p.id === enemy.id)
    const definition = botDefinitionFor(enemy.type)
    // Un ennemi absent de l'état, ou d'un type non enregistré, est ignoré
    // plutôt que de faire échouer tout le tick.
    if (!joueur || !definition) continue

    const entite = definition.create(enemy.id, joueur.position)
    monsters.push({
      ...entite,
      alive: joueur.alive,
      // On n'annonce que ce que le Core sait honorer : voir
      // CAPACITES_NON_HONOREES_PAR_LE_CORE.
      abilities: entite.abilities.filter(
        (capacite) => !CAPACITES_NON_HONOREES_PAR_LE_CORE.includes(capacite),
      ),
    })
  }

  // Les joueurs, au sens des stratégies, sont les entités qui ne sont PAS
  // des ennemis : c'est ce que les bots prennent pour cible.
  const players: BotPlayerRef[] = state.players
    .filter((p) => !identifiants.has(p.id))
    .map((p) => ({ id: p.id, position: p.position, alive: p.alive }))

  return { map: state.map, players, monsters, tick }
}

/** Vrai si l'action demande un déplacement effectif. */
function estUnDeplacement(action: BotAction): action is BotAction & { direction: Direction } {
  return action.direction !== 'none'
}

/**
 * Mémoire du pilote entre deux ticks.
 *
 * Le Bomber et le Sprinter gardent un mode ('hunting', 'charging',
 * 'stunned') que `BotEntity` ne porte pas. L'appelant conserve donc ce
 * magasin d'un tick au suivant — sans lui, ces deux ennemis repartiraient
 * de zéro à chaque tour et leur machine à états ne servirait à rien.
 */
export interface EnemyMemory {
  readonly orchestrated: OrchestratedStore
}

/** Crée la mémoire à passer à `stepEnemies` tout au long d'une partie. */
export function createEnemyMemory(): EnemyMemory {
  return { orchestrated: createOrchestratedStore() }
}

export interface StepEnemiesOptions {
  /** Numéro du tick courant, transmis aux stratégies. */
  readonly tick?: number
  /**
   * Types d'ennemis à ignorer silencieusement. Par défaut, un type non
   * enregistré est ignoré : le pilote ne doit pas faire tomber la partie
   * parce qu'un ennemi n'a pas encore sa stratégie branchée.
   */
  readonly onUnknownType?: 'ignore' | 'throw'
  /**
   * Mémoire conservée entre les ticks, pour les ennemis orchestrés.
   * Omise, elle est recréée à chaque appel et leur machine à états
   * repart de zéro.
   */
  readonly memory?: EnemyMemory
  /** Durée du tick en ms, transmise aux orchestrations. */
  readonly dt?: number
}

/**
 * Fait jouer un tour à chaque ennemi vivant et renvoie le nouvel état.
 *
 * Les ennemis sont traités dans l'ordre reçu, et chacun décide à partir
 * de l'état déjà modifié par les précédents : deux ennemis ne peuvent
 * donc pas viser la même case au même tick.
 *
 * Fonction PURE au sens du Core : elle ne mute rien, elle enchaîne les
 * `movePlayer` qui renvoient chacun un nouvel état.
 */
export function stepEnemies(
  state: GameState,
  enemies: readonly EnemyRef[],
  options: StepEnemiesOptions = {},
): GameState {
  if (state.status !== 'playing') return state

  const memoire = options.memory ?? createEnemyMemory()
  let courant = state

  for (const enemy of enemies) {
    const joueur = courant.players.find((p) => p.id === enemy.id)
    if (!joueur || !joueur.alive) continue

    const vue = toBotGameState(courant, enemies, options.tick ?? 0)

    // Voie ORCHESTRÉE : le Bomber et le Sprinter appliquent eux-mêmes
    // leurs déplacements via leurs dépendances, au lieu de renvoyer une
    // intention. Ils ne respectent donc pas `BotStrategy`.
    if (isOrchestratedType(enemy.type)) {
      const ctx = createDepsContext(courant)
      stepOrchestratedEnemy(ctx, memoire.orchestrated, { id: enemy.id, type: enemy.type }, vue, options.dt ?? 16)
      courant = ctx.state
      continue
    }

    // Voie CONTRAT : l'ennemi renvoie une BotAction, le pilote l'applique.
    const definition = botDefinitionFor(enemy.type)
    if (!definition) {
      if (options.onUnknownType === 'throw') strategyFor(enemy.type)
      continue
    }

    const action = definition.strategy.decide(vue, enemy.id)

    if (estUnDeplacement(action)) {
      courant = movePlayer(courant, enemy.id, action.direction)
    }
  }

  return courant
}

/**
 * Déduit les ennemis d'un état à partir d'une convention de nommage
 * `enemy-<type>-<n>`, pour les appelants qui ne tiennent pas eux-mêmes
 * la liste.
 *
 * Pratique pour câbler la boucle de jeu sans structure supplémentaire,
 * mais la forme explicite (`EnemyRef[]`) reste préférable.
 */
export function enemiesFromState(state: GameState): EnemyRef[] {
  const refs: EnemyRef[] = []

  for (const joueur of state.players) {
    const parties = joueur.id.split('-')
    if (parties.length < 3 || parties[0] !== 'enemy') continue
    refs.push({ id: joueur.id, type: parties[1] })
  }

  return refs
}

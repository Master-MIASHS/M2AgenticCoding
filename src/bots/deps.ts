/**
 * ============================================================
 * Dépendances du Bomber et du Sprinter
 * ------------------------------------------------------------
 * `bomberBot.ts` et `sprinterBot.ts` ne contiennent que
 * l'orchestration : tout leur comportement arrive par `BomberDeps`
 * et `SprinterDeps`, qu'aucun module n'implémentait. C'est la seule
 * raison pour laquelle ces deux ennemis figuraient dans
 * `BOTS_NOT_WIRED` et ne pouvaient rien décider.
 *
 * Ce fichier les implémente, DEPUIS LE PÉRIMÈTRE BOTS :
 *   - les règles de jeu viennent du Core, en lecture
 *     (`canMoveTo`, `isHitByExplosion`) ou via son API publique
 *     (`movePlayer`, `placeBomb`) ;
 *   - la géométrie et le BFS viennent de `./shared`, jamais
 *     réécrits.
 *
 * ── Le pont entre deux styles ─────────────────────────────────
 *
 * Les deux interfaces sont MUTANTES (`moveTowards` déplace
 * l'entité, `placeBomb` ne renvoie rien) alors que le Core est
 * IMMUABLE (chaque action renvoie un nouvel état). D'où le
 * contexte ci-dessous : il porte l'état courant, que chaque
 * dépendance remplace, et synchronise la position de l'entité
 * après coup. Les stratégies n'ont pas à le savoir.
 * ============================================================
 */

import type { BotGameState, BotPlayerRef } from '../../types/BotStrategy'
import type { Direction } from '../../types/Direction'
import type { GameState } from '../../types/GameState'
import type { Position } from '../../types/Position'
import { applyEnemyBomb, applyEnemyMove, canEnemyMoveTo } from './driver'
import { isHitByExplosion } from '../core/rules'
import { baseTypeOf, isAdaptiveKey, isRlKey } from './rl/definitions'
import { BOMBER_STATS, updateBomber } from './strategies/bomberBot'
import type { Bomber, BomberDeps } from './strategies/bomberBot'
import { SPRINTER_STATS, updateSprinter } from './strategies/sprinterBot'
import type { Sprinter } from './strategies/sprinterBot'
import {
  createAdaptiveBomberBrain,
  updateAdaptiveBomber,
  type AdaptiveBomber,
} from './strategies/AdaptiveBomberBot'
import {
  createAdaptiveSprinterBrain,
  updateAdaptiveSprinter,
  type AdaptiveSprinter,
  type AdaptiveSprinterDeps,
} from './strategies/AdaptiveSprinterBot'
import {
  createAdaptiveGuardianBrain,
  decideAdaptiveGuardianAction,
  type AdaptiveGuardianState,
} from './strategies/AdaptiveGardienBot'
import {
  createAdaptiveSlimeBrain,
  decideAdaptiveSlimeAction,
  type AdaptiveSlimeState,
} from './strategies/AdaptiveSlimeBot'
import {
  createGuardian,
  decideGuardianAction,
  manageShield,
  tickShieldCooldown,
} from './strategies/gardienBot'
import type { GuardianState } from './strategies/gardienBot'
import {
  changeDirection as changeSlimeDirection,
  createSlime,
  decideSlimeAction,
} from './strategies/slimeBot'
import type { SlimeState } from './strategies/slimeBot'
import {
  DIRECTION_OFFSETS,
  canEnterTile,
  findNearestPlayer,
  firstStepTowards,
  manhattan,
  neighbour,
  tileAt,
  walkableDirections,
} from './shared'
import { TileType } from '../../types/Map'

/**
 * État partagé entre les dépendances d'un même tick.
 *
 * `state` est remplacé à chaque action du Core — c'est lui qui fait le
 * pont entre les interfaces mutantes des stratégies et l'immuabilité du
 * Core. `stunTimers` garde les temps de récupération des Sprinters, que
 * `Sprinter` ne porte pas (il n'a qu'un `mode`).
 */
export interface DepsContext {
  state: GameState
  readonly stunTimers: Map<string, number>
}

/** Crée un contexte pour un tick donné. */
export function createDepsContext(state: GameState): DepsContext {
  return { state, stunTimers: new Map() }
}

/** Durée de récupération après un choc contre un mur, en ms. */
const STUN_MS = 600

/* ============================================================
 * Outils communs
 * ============================================================ */

/** Vue bots de l'état courant, pour les dépendances qui en consomment une. */
function vue(ctx: DepsContext): BotGameState {
  return { map: ctx.state.map, players: [], monsters: [], tick: 0 }
}

/**
 * Déplace l'entité via le Core, puis recopie sa position réelle.
 *
 * Si le Core refuse (mur, bombe, autre joueur), la position ne change
 * pas — et l'entité le reflète, au lieu de croire qu'elle a bougé.
 */
function deplacer(
  ctx: DepsContext,
  entite: { id: string; position: Position; direction: Direction },
  direction: Direction,
): boolean {
  const avant = entite.position
  // Depuis #207 les ennemis vivent dans `state.enemies`, que `movePlayer`
  // ne touche pas : on passe par `applyEnemyMove`, qui valide avec
  // `canMoveTo` puis laisse `resolveGameRules` trancher les conséquences.
  ctx.state = applyEnemyMove(ctx.state, entite.id, direction)

  const apres = (ctx.state.enemies ?? []).find((e) => e.id === entite.id)?.position
  if (!apres) return false

  entite.position = { ...apres }
  entite.direction = direction

  return apres.x !== avant.x || apres.y !== avant.y
}

/** Les cases couvertes par une bombe donnée atteignent-elles `cell` ? */
function souffleAtteint(ctx: DepsContext, bombe: { id: string; position: Position; range: number }, cell: Position): boolean {
  return isHitByExplosion(
    ctx.state.map,
    { id: bombe.id, position: bombe.position, range: bombe.range },
    cell,
  )
}

/** Première direction menant à une case hors de tout souffle actif. */
function fuirLeDanger(ctx: DepsContext, from: Position, id: string): Direction | null {
  const options = walkableDirections({ ...vue(ctx), map: ctx.state.map }, from)
  const sures = options.filter((direction) => {
    const cible = neighbour(from, direction)
    return !ctx.state.bombs.some((b) => souffleAtteint(ctx, b, cible))
  })
  if (sures.length > 0) return sures[0]

  // Aucune case sûre : on s'écarte le plus possible de la bombe la plus
  // proche plutôt que d'attendre sur place.
  let meilleure: Direction | null = null
  let meilleureDistance = -1
  for (const direction of options) {
    const cible = neighbour(from, direction)
    const d = Math.min(...ctx.state.bombs.map((b) => manhattan(cible, b.position)))
    if (d > meilleureDistance) {
      meilleure = direction
      meilleureDistance = d
    }
  }

  void id
  return meilleure
}

/** Patrouille : garder le cap si possible, sinon première issue. */
function patrouiller(
  ctx: DepsContext,
  entite: { id: string; position: Position; direction: Direction },
): void {
  const options = walkableDirections({ ...vue(ctx), map: ctx.state.map }, entite.position)
  if (options.length === 0) return

  const cap = options.includes(entite.direction) ? entite.direction : options[0]
  deplacer(ctx, entite, cap)
}

/* ============================================================
 * Bomber
 * ============================================================ */

/**
 * Implémente `BomberDeps` sur les règles du Core.
 *
 * ⚠️ `placeBomb` ignore les arguments `position` et `range` : le
 * `placeBomb` du Core pose toujours sur la case du poseur, avec sa
 * constante `BOMB_RANGE`. La portée annoncée par la fiche du Bomber
 * (2) n'est donc pas respectée — c'est le Core qui décide, et le
 * corriger sortirait du périmètre Bots.
 */
export function createBomberDeps(ctx: DepsContext): BomberDeps {
  return {
    findNearestPlayer(state: BotGameState, from: Position): BotPlayerRef | null {
      return findNearestPlayer(state, from)
    },

    isInBlastRange(_state, from: Position, target: Position, range: number): boolean {
      // Bombe hypothétique posée en `from` : la cible serait-elle touchée ?
      return souffleAtteint(ctx, { id: 'hypothetique', position: from, range }, target)
    },

    canPlaceBombNow(_state, bomber: Bomber): boolean {
      if (!bomber.canPlaceBomb) return false
      return !ctx.state.bombs.some(
        (b) => b.position.x === bomber.position.x && b.position.y === bomber.position.y,
      )
    },

    placeBomb(_state, ownerId: string): void {
      // Le `placeBomb` du Core ne regarde que `state.players` : pour un
      // ennemi il ne faisait rien. Voir `applyEnemyBomb`.
      ctx.state = applyEnemyBomb(ctx.state, ownerId)
    },

    isNearOwnBombs(_state, bomber: Bomber): boolean {
      return ctx.state.bombs
        .filter((b) => b.ownerId === bomber.id)
        .some((b) => souffleAtteint(ctx, b, bomber.position))
    },

    avoidOwnBombs(bomber: Bomber): void {
      const fuite = fuirLeDanger(ctx, bomber.position, bomber.id)
      if (fuite) deplacer(ctx, bomber, fuite)
    },

    moveTowards(bomber: Bomber, _state, target: Position): void {
      const pas = firstStepTowards(ctx.state.map, bomber.position, target)
      if (pas && pas !== 'none') deplacer(ctx, bomber, pas)
    },

    patrol(bomber: Bomber): void {
      patrouiller(ctx, bomber)
    },
  }
}

/* ============================================================
 * Sprinter
 * ============================================================ */

/**
 * Implémente `AdaptiveSprinterDeps` sur les règles du Core.
 *
 * ⚠️ `isDestructibleBlock` renvoie toujours `false` et `destroyBlock`
 * ne fait rien : la capacité `can_destroy_blocks` n'est pas modélisée
 * par le Core, et rien dans son API publique ne permet de modifier la
 * carte. Prétendre le contraire collerait le Sprinter contre un bloc
 * qu'il croirait pouvoir détruire — le piège où tombait le Ghost devant
 * une caisse avant que le Core n'honore sa traversée (voir
 * `CAPACITES_NON_HONOREES_PAR_LE_CORE`).
 *
 * `moveTowards` (le nouveau dep du Sprinter adaptatif, P1) est
 * implémenté ici, depuis le périmètre Bots : premier pas du BFS
 * partagé (`firstStepTowards`) + déplacement Core (`applyEnemyMove`) —
 * la même recette que `BomberDeps.moveTowards`. La dépendance Core
 * #226 est donc couverte de ce côté ; à valider par Core/Rules.
 */
export function createSprinterDeps(ctx: DepsContext): AdaptiveSprinterDeps {
  return {
    findNearestPlayer(state: BotGameState, from: Position): BotPlayerRef | null {
      return findNearestPlayer(state, from)
    },

    isAligned(a: Position, b: Position): boolean {
      return a.x === b.x || a.y === b.y
    },

    hasLineOfSight(_state, a: Position, b: Position, ignoreDestructible: boolean): boolean {
      if (a.x !== b.x && a.y !== b.y) return false

      const pasX = Math.sign(b.x - a.x)
      const pasY = Math.sign(b.y - a.y)
      const distance = manhattan(a, b)

      for (let i = 1; i < distance; i += 1) {
        const cell = { x: a.x + pasX * i, y: a.y + pasY * i }
        const tuile = tileAt(ctx.state.map, cell)
        if (tuile === TileType.WALL) return false
        if (tuile === TileType.WALL_DESTRUCTIBLE && !ignoreDestructible) return false
        // Une bombe posée coupe aussi la charge.
        if (ctx.state.bombs.some((bo) => bo.position.x === cell.x && bo.position.y === cell.y)) {
          return false
        }
      }

      return true
    },

    directionTowards(from: Position, to: Position): Direction {
      if (to.y < from.y) return 'up'
      if (to.y > from.y) return 'down'
      if (to.x > from.x) return 'right'
      return 'left'
    },

    nextCell(from: Position, direction: Direction): Position {
      return neighbour(from, direction)
    },

    isDestructibleBlock(): boolean {
      // Capacité non modélisée par le Core : on ne la promet pas.
      return false
    },

    destroyBlock(): void {
      // Aucune API publique du Core ne modifie la carte. Hors périmètre.
    },

    isBlocked(_state, cell: Position): boolean {
      if (!canEnterTile(ctx.state.map, cell)) return true
      if (ctx.state.bombs.some((b) => b.position.x === cell.x && b.position.y === cell.y)) {
        return true
      }
      const occupee = (p: { alive: boolean; position: Position }) =>
        p.alive && p.position.x === cell.x && p.position.y === cell.y
      // Un autre ennemi arrête la charge ; un joueur NON : la charge
      // entre sur sa case, c'est le contact (#232, #244, #264). Le
      // compter comme obstacle sonnait le Sprinter juste devant lui.
      return (ctx.state.enemies ?? []).some(occupee)
    },

    chargeStraightLine(sprinter: Sprinter): void {
      // La direction est verrouillée pendant la charge : on avance tout droit.
      deplacer(ctx, sprinter, sprinter.direction)
    },

    stopOnWallCollision(sprinter: Sprinter): void {
      ctx.stunTimers.set(sprinter.id, STUN_MS)
    },

    updateStun(sprinter: Sprinter, dt: number): boolean {
      const restant = (ctx.stunTimers.get(sprinter.id) ?? 0) - dt
      if (restant <= 0) {
        ctx.stunTimers.delete(sprinter.id)
        return true
      }
      ctx.stunTimers.set(sprinter.id, restant)
      return false
    },

    patrol(sprinter: Sprinter): void {
      patrouiller(ctx, sprinter)
    },

    // P1 : file sur la case d'alignement (rangée/colonne du joueur) en
    // contournant les obstacles — même recette que BomberDeps.moveTowards.
    // L'entité réelle est passée, pour que `direction` suit le dernier pas.
    moveTowards(sprinter: Sprinter, _state, target: Position): void {
      const pas = firstStepTowards(ctx.state.map, sprinter.position, target)
      if (pas && pas !== 'none') deplacer(ctx, sprinter, pas)
    },
  }
}

/** Les 4 directions, réexportées pour les appelants qui en ont besoin. */
export const DIRECTIONS: readonly Direction[] = DIRECTION_OFFSETS.map((o) => o.dir)

/* ============================================================
 * Ennemis orchestrés — le pont avec le pilote
 * ============================================================ */

/**
 * Le Bomber, le Sprinter, le Gardien et le Slime ne respectent pas
 * `BotStrategy` : leur orchestration APPLIQUE ses déplacements via les
 * dépendances, au lieu de RENVOYER une intention, et ils travaillent sur
 * un état que `BotEntity` ne porte pas — `mode`, `hp`, drapeaux de
 * capacité pour les deux premiers, bouclier et cooldown pour le Gardien,
 * cap en vecteur pour le Slime.
 *
 * On expose donc une seconde voie, que le pilote emprunte pour ces quatre
 * types. Leur entité vit dans une table annexe, ici.
 */
export type OrchestratedType = 'bomber' | 'sprinter' | 'gardien' | 'slime'

/**
 * Entités orchestrées, conservées entre les ticks, par identifiant.
 *
 * Chaque mode a son magasin : la version de base d'un ennemi et sa
 * version adaptative (#198) partent d'entités différentes — seule la
 * version adaptative porte un brain d'observation, muté à chaque
 * décision. Le brain vit donc dans la mémoire du pilote, jamais dans le
 * `GameState`, qui reste immuable.
 */
export interface OrchestratedStore {
  readonly bombers: Map<string, Bomber>
  readonly sprinters: Map<string, Sprinter>
  /**
   * Le Gardien et le Slime portent un état que `BotEntity` n'a pas :
   * bouclier et cooldown pour l'un, direction en vecteur pour l'autre.
   * C'était la seule raison de leur présence dans BOTS_NOT_WIRED.
   */
  readonly guardians: Map<string, GuardianState>
  readonly slimes: Map<string, SlimeState>
  /**
   * Les mêmes états, en version adaptative (#198) : sur-ensemble de la
   * version de base, avec le brain d'observation créé au premier tick
   * (voir `stepOrchestratedEnemy`).
   */
  readonly adaptiveBombers: Map<string, AdaptiveBomber>
  readonly adaptiveSprinters: Map<string, AdaptiveSprinter>
  readonly adaptiveGuardians: Map<string, AdaptiveGuardianState>
  readonly adaptiveSlimes: Map<string, AdaptiveSlimeState>
  /**
   * Compteurs de rotation, par identifiant.
   *
   * `createGuardian`, `createSlime` et leurs `changeDirection` acceptent
   * une source d'aléa. On leur en passe une DÉTERMINISTE — un simple
   * tourniquet — plutôt que `Math.random` : AGENT.md réserve l'aléatoire
   * à `createRng`, et un pilote reproductible vaut mieux qu'un pilote
   * imprévisible. Ce n'est pas un PRNG, c'est un compteur.
   */
  readonly rotations: Map<string, number>
}

export function createOrchestratedStore(): OrchestratedStore {
  return {
    bombers: new Map(),
    sprinters: new Map(),
    guardians: new Map(),
    slimes: new Map(),
    adaptiveBombers: new Map(),
    adaptiveSprinters: new Map(),
    adaptiveGuardians: new Map(),
    adaptiveSlimes: new Map(),
    rotations: new Map(),
  }
}

/** Les types de base que cette voie prend en charge. */
export const ORCHESTRATED_TYPES: readonly OrchestratedType[] = [
  'bomber',
  'sprinter',
  'gardien',
  'slime',
]

/**
 * Vrai si cette clé désigne un ennemi de la voie orchestrée.
 *
 * Le type de base (`bomber`) et sa version adaptative
 * (`adaptive-bomber`, #198) y passent tous deux : `baseTypeOf` retire
 * le préfixe de mode, et `stepOrchestratedEnemy` choisit ensuite la
 * version à partir de la clé d'origine.
 *
 * Le mode RL est exclu par conception : `rl-bomber` et ses frères
 * passent par le contrat `BotStrategy` (voir src/bots/registry.ts),
 * car leur politique EST leur stratégie — les détourner par ici
 * signifierait qu'ils joueraient le comportement de base sans leur
 * politique.
 */
export function isOrchestratedType(type: string): boolean {
  return (
    !isRlKey(type) && (ORCHESTRATED_TYPES as readonly string[]).includes(baseTypeOf(type))
  )
}

/**
 * Convertit un vecteur `{dx, dy}` en `Direction`.
 *
 * Le Gardien et le Slime raisonnent en vecteurs, le Core en directions
 * cardinales. On privilégie l'axe dominant ; un vecteur nul n'est pas un
 * déplacement.
 */
function vecteurVersDirection(v: { dx: number; dy: number }): Direction | null {
  if (v.dx === 0 && v.dy === 0) return null
  if (Math.abs(v.dx) >= Math.abs(v.dy)) return v.dx > 0 ? 'right' : 'left'
  return v.dy > 0 ? 'down' : 'up'
}

/**
 * Source « aléatoire » déterministe : un tourniquet par identifiant.
 *
 * Ce n'est volontairement PAS un PRNG — AGENT.md réserve l'aléatoire à
 * `createRng`, pas encore sur main (PR #114). Un compteur qui avance
 * suffit à faire tourner un Slime bloqué, et garde le pilote
 * reproductible.
 */
function tourniquet(store: OrchestratedStore, id: string): () => number {
  return () => {
    const n = (store.rotations.get(id) ?? 0) + 1
    store.rotations.set(id, n)
    return (n % 4) / 4
  }
}

/** Fabrique un Bomber de base à partir de sa fiche. */
function nouveauBomber(id: string, position: Position): Bomber {
  return {
    id,
    position: { ...position },
    direction: 'right',
    speed: BOMBER_STATS.speed,
    hp: BOMBER_STATS.hp,
    alive: true,
    range: BOMBER_STATS.range,
    canPlaceBomb: BOMBER_STATS.canPlaceBomb,
    isImmuneToOwnExplosion: BOMBER_STATS.isImmuneToOwnExplosion,
    mode: 'hunting',
  }
}

/**
 * Fabrique un Bomber adaptatif à partir de sa fiche.
 * Le brain est créé ICI, dans la mémoire du pilote — jamais dans le GameState.
 */
function nouveauBomberAdaptatif(id: string, position: Position): AdaptiveBomber {
  return {
    ...nouveauBomber(id, position),
    brain: createAdaptiveBomberBrain(),
    variant: 'adaptative',
  }
}

/** Fabrique un Sprinter de base à partir de sa fiche. */
function nouveauSprinter(id: string, position: Position): Sprinter {
  return {
    id,
    position: { ...position },
    direction: 'right',
    speed: SPRINTER_STATS.speed,
    hp: SPRINTER_STATS.hp,
    alive: true,
    canDestroyBlocks: SPRINTER_STATS.canDestroyBlocks,
    mode: 'patrol',
  }
}

/**
 * Fabrique un Sprinter adaptatif à partir de sa fiche.
 * Le brain est créé ICI, dans la mémoire du pilote — jamais dans le GameState.
 */
function nouveauSprinterAdaptatif(id: string, position: Position): AdaptiveSprinter {
  return {
    ...nouveauSprinter(id, position),
    brain: createAdaptiveSprinterBrain(),
    variant: 'adaptative',
  }
}

/**
 * Fait jouer un tour à un ennemi orchestré. L'état du Core avance dans
 * `ctx.state`, et l'entité conserve son mode d'un tick au suivant.
 *
 * `enemy.type` est la clé du registre : le type de base (`bomber`) ou
 * sa version adaptative (`adaptive-bomber`, #198). Même orchestration
 * pour les deux : c'est la clé qui choisit la version, donc le
 * magasin, et — pour la version adaptative — la création du brain
 * d'observation, qui vit dans la mémoire du pilote, jamais dans le
 * GameState.
 */
export function stepOrchestratedEnemy(
  ctx: DepsContext,
  store: OrchestratedStore,
  enemy: { id: string; type: string },
  botState: BotGameState,
  dt: number,
): void {
  const joueur = (ctx.state.enemies ?? []).find((e) => e.id === enemy.id)
  if (!joueur || !joueur.alive) return

  const type = baseTypeOf(enemy.type)
  if (!isOrchestratedType(type)) return
  // Mode adaptatif (#198) : même orchestration, entité enrichie du
  // brain d'observation, magasin dédié.
  const adaptatif = isAdaptiveKey(enemy.type)

  if (type === 'bomber') {
    if (adaptatif) {
      let bomber = store.adaptiveBombers.get(enemy.id)
      if (!bomber) {
        bomber = nouveauBomberAdaptatif(enemy.id, joueur.position)
        store.adaptiveBombers.set(enemy.id, bomber)
      }
      // On resynchronise depuis l'état réel : le Core a pu le déplacer ou le tuer.
      bomber.position = { ...joueur.position }
      bomber.alive = joueur.alive
      updateAdaptiveBomber(bomber, botState, dt, createBomberDeps(ctx))
      return
    }

    let bomber = store.bombers.get(enemy.id)
    if (!bomber) {
      bomber = nouveauBomber(enemy.id, joueur.position)
      store.bombers.set(enemy.id, bomber)
    }
    // On resynchronise depuis l'état réel : le Core a pu le déplacer ou le tuer.
    bomber.position = { ...joueur.position }
    bomber.alive = joueur.alive
    updateBomber(bomber, botState, dt, createBomberDeps(ctx))
    return
  }

  if (type === 'sprinter') {
    if (adaptatif) {
      let sprinter = store.adaptiveSprinters.get(enemy.id)
      if (!sprinter) {
        sprinter = nouveauSprinterAdaptatif(enemy.id, joueur.position)
        store.adaptiveSprinters.set(enemy.id, sprinter)
      }
      sprinter.position = { ...joueur.position }
      sprinter.alive = joueur.alive
      updateAdaptiveSprinter(sprinter, botState, dt, createSprinterDeps(ctx))
      return
    }

    let sprinter = store.sprinters.get(enemy.id)
    if (!sprinter) {
      sprinter = nouveauSprinter(enemy.id, joueur.position)
      store.sprinters.set(enemy.id, sprinter)
    }
    sprinter.position = { ...joueur.position }
    sprinter.alive = joueur.alive
    updateSprinter(sprinter, botState, dt, createSprinterDeps(ctx))
    return
  }

  // Cible commune au Gardien et au Slime : le joueur vivant le plus proche.
  const cible = findNearestPlayer(botState, joueur.position)

  if (type === 'gardien') {
    if (adaptatif) {
      let gardien = store.adaptiveGuardians.get(enemy.id)
      if (!gardien) {
        // Le brain est créé avec l'entité, dans la mémoire du pilote —
        // jamais dans le GameState.
        gardien = {
          ...createGuardian(joueur.position.x, joueur.position.y, tourniquet(store, enemy.id)),
          brain: createAdaptiveGuardianBrain(),
          variant: 'adaptative',
        }
        store.adaptiveGuardians.set(enemy.id, gardien)
      }
      gardien.position = { ...joueur.position }
      gardien.isDead = !joueur.alive

      // Le cooldown de bouclier avance même sans action : c'est du temps qui passe.
      tickShieldCooldown(gardien, dt)
      manageShield(gardien)

      if (!cible) return

      const action = decideAdaptiveGuardianAction(gardien, cible.position)

      if (action.type === 'rotate' && action.direction) {
        // Pivoter sans se déplacer : le Core n'exprime pas la rotation seule,
        // mais la direction du bouclier est l'état propre du Gardien.
        gardien.direction = { ...action.direction }
        return
      }

      if (action.type === 'move' && action.direction) {
        const direction = vecteurVersDirection(action.direction)
        if (direction) deplacer(ctx, { id: enemy.id, position: gardien.position, direction }, direction)
      }
      return
    }

    let gardien = store.guardians.get(enemy.id)
    if (!gardien) {
      gardien = createGuardian(joueur.position.x, joueur.position.y, tourniquet(store, enemy.id))
      store.guardians.set(enemy.id, gardien)
    }
    gardien.position = { ...joueur.position }
    gardien.isDead = !joueur.alive

    // Le cooldown de bouclier avance même sans action : c'est du temps qui passe.
    tickShieldCooldown(gardien, dt)
    manageShield(gardien)

    if (!cible) return

    const action = decideGuardianAction(gardien, cible.position)

    if (action.type === 'rotate' && action.direction) {
      // Pivoter sans se déplacer : le Core n'exprime pas la rotation seule,
      // mais la direction du bouclier est l'état propre du Gardien.
      gardien.direction = { ...action.direction }
      return
    }

    if (action.type === 'move' && action.direction) {
      const direction = vecteurVersDirection(action.direction)
      if (direction) deplacer(ctx, { id: enemy.id, position: gardien.position, direction }, direction)
    }
    return
  }

  // Slime
  if (adaptatif) {
    let slime = store.adaptiveSlimes.get(enemy.id)
    if (!slime) {
      slime = {
        ...createSlime(joueur.position.x, joueur.position.y, tourniquet(store, enemy.id)),
        brain: createAdaptiveSlimeBrain(),
        variant: 'adaptative',
      }
      store.adaptiveSlimes.set(enemy.id, slime)
    }
    slime.position = { ...joueur.position }
    slime.is_dead = !joueur.alive

    // Le monde que le slime observe : le joueur vivant (ou son absence) et
    // la validité réelle de chaque case (murs, bombes, joueurs, autres ennemis).
    const monde = {
      player: cible ? { x: cible.position.x, y: cible.position.y, alive: cible.alive } : null,
      isWalkable: (pos: Position) => canEnemyMoveTo(ctx.state, enemy.id, pos),
    }
    const actionSlime = decideAdaptiveSlimeAction(slime, monde)
    if (actionSlime.type !== 'move' || !actionSlime.direction) return

    const direction = vecteurVersDirection(actionSlime.direction)
    if (!direction) return

    const aBouge = deplacer(ctx, { id: enemy.id, position: slime.position, direction }, direction)

    // Sa fiche le dit : il change de cap quand il bute sur un mur.
    if (!aBouge) changeSlimeDirection(slime, tourniquet(store, enemy.id))
    return
  }

  let slime = store.slimes.get(enemy.id)
  if (!slime) {
    slime = createSlime(joueur.position.x, joueur.position.y, tourniquet(store, enemy.id))
    store.slimes.set(enemy.id, slime)
  }
  slime.position = { ...joueur.position }
  slime.is_dead = !joueur.alive

  const actionSlime = decideSlimeAction(slime, tourniquet(store, enemy.id))
  if (actionSlime.type !== 'move' || !actionSlime.direction) return

  const direction = vecteurVersDirection(actionSlime.direction)
  if (!direction) return

  const aBouge = deplacer(ctx, { id: enemy.id, position: slime.position, direction }, direction)

  // Sa fiche le dit : il change de cap quand il bute sur un mur.
  if (!aBouge) changeSlimeDirection(slime, tourniquet(store, enemy.id))
}

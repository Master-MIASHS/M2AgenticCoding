/**
 * ============================================================
 * Scénarios d'entraînement
 * ------------------------------------------------------------
 * Cartes et placements utilisés pour entraîner les ennemis RL.
 * Partagés entre la génération des politiques et les tests, pour
 * que les deux ne puissent pas décrire des entraînements
 * différents.
 *
 * Tout est DÉTERMINISTE et dérivé de l'index d'épisode : aucun
 * aléatoire, donc un entraînement reproductible au bit près (voir
 * l'en-tête de train.ts sur le contrat de PRNG du projet).
 *
 * Les cartes sont volontairement petites : le Q-learning tabulaire
 * apprend d'autant mieux que l'espace d'états reste modeste, et des
 * épisodes courts gardent la suite de tests rapide en CI.
 * ============================================================
 */

import type { Bomb } from '../../../types/Bomb'
import type { GameState } from '../../../types/GameState'
import type { GameMap, Tile } from '../../../types/Map'
import { TileType } from '../../../types/Map'
import type { BotEntity } from '../../../types/BotStrategy'
import type { Player } from '../../../types/Player'
import type { Position } from '../../../types/Position'
import { canMoveTo, isHitByExplosion } from '../../core/rules'
import { movePlayer } from '../../core/actions'
import { generateMap } from '../../generation/generateMap'
import { createInitialState } from '../../core/state'
import { DIRECTION_OFFSETS, manhattan, neighbour } from '../shared'
import type { Episode } from './train'

/** Identifiant de l'agent entraîné. */
export const AGENT_ID = 'rl-agent'
/** Identifiant de sa cible. */
export const TARGET_ID = 'target'

/**
 * Carte rectangulaire : murs sur le pourtour, sol à l'intérieur,
 * plus des murs destructibles aux positions demandées.
 */
export function buildTrainingMap(
  width: number,
  height: number,
  destructibles: readonly Position[] = [],
): GameMap {
  const tiles: Tile[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      x === 0 || x === width - 1 || y === 0 || y === height - 1
        ? TileType.WALL
        : TileType.FLOOR,
    ),
  )

  for (const { x, y } of destructibles) {
    if (tiles[y]?.[x] !== undefined) tiles[y][x] = TileType.WALL_DESTRUCTIBLE
  }

  const spawnPoints: Position[] = []
  return { width, height, tiles, spawnPoints }
}

function player(id: string, position: Position): Player {
  return { id, position, direction: 'right', speed: 1, alive: true }
}

/**
 * L'agent entraîné est un ENNEMI, pas un joueur.
 *
 * C'est le modèle du jeu depuis #207 : les ennemis vivent dans
 * `state.enemies`. S'entraîner en tant que joueur produisait des agents
 * qui, en partie, ne se trouvaient même pas dans l'état.
 */
function agentEnnemi(id: string, position: Position, type = 'rl'): BotEntity {
  return {
    id,
    type,
    difficulty: 'Moyen',
    position: { ...position },
    stats: { speed: 1, hp: 1, damage: 1, range: 2 },
    abilities: ['none'],
    alive: true,
    direction: 'right',
  }
}

/**
 * Épisodes du Bomber. On fait varier la position de la cible autour
 * de l'agent pour que la politique voie les 4 orientations et
 * plusieurs distances, et on ajoute un mur destructible un épisode
 * sur trois afin que l'agent rencontre aussi des couloirs bloqués.
 *
 * Carte 7×5 : l'intérieur fait 5×3, assez grand pour fuir une bombe
 * (fusée de 3 ticks, portée 3) sans être trivial.
 */
/**
 * Carte en couloir avec un cul-de-sac, pour le Bomber.
 *
 * ⚠️ POURQUOI ELLE EXISTE. Sur une carte ouverte, une bombe ne peut PAS
 * tuer un adversaire qui bouge : une croix de portée 3 s'esquive par un
 * seul pas perpendiculaire. Mesuré sur l'adversaire scripté : 0 mort sur
 * 3 distances, quelle que soit la portée.
 *
 * Le Bomber apprenait donc — correctement — que poser ne sert à rien, et
 * `bomb` ne gagnait plus que dans 2 de ses 181 états. Le problème n'était
 * pas son barème mais son terrain : la valeur d'un Bomber n'est pas le tir
 * direct, c'est l'ENCERCLEMENT. Sans couloir ni impasse, cette valeur
 * n'existe pas.
 *
 * Disposition : un couloir horizontal en `y = 3`, fermé à droite, avec une
 * poche sans issue. Un adversaire poussé au fond n'a plus de pas
 * perpendiculaire disponible.
 */
/**
 * Une VRAIE carte du jeu, mais reproductible.
 *
 * ⚠️ `generateMap` tire sa graine de `Date.now()` quand on ne lui en
 * donne pas : appelé sans graine, il rendrait chaque entraînement
 * différent du précédent, et le test qui recompare les six politiques
 * aux fichiers committés n'aurait plus aucun sens. On passe donc
 * toujours une graine, dérivée du numéro d'épisode — assez de variété
 * pour apprendre, aucune part de hasard.
 *
 * `difficulty` est obligatoire depuis le branchement du vrai générateur,
 * et `'random'` est la seule valeur câblée à ce jour.
 */
export function vraieCarte(width: number, height: number, seed: number): GameMap {
  return generateMap({ width, height, difficulty: 'random', seed })
}

/**
 * Salle ouverte : une pièce vide, deux murs cassables, quatre spawns.
 *
 * ⚠️ C'est la carte dont dépend tout l'apprentissage du Bomber, et ce
 * n'est pas une préférence esthétique : c'est une mesure.
 *
 * Elle reproduit ce que `generateMap` rendait avant d'être branché sur
 * le vrai générateur (#262). En la remplaçant par une carte générée —
 * de n'importe quelle taille, avec n'importe quelle graine — le Bomber
 * cesse complètement de poser : 0 bombe sur 20 cartes, contre une pose
 * suivie d'une mort du joueur avec celle-ci. Essayé aussi avec des
 * salles nues de même taille et avec deux fois plus de couloirs : même
 * résultat, zéro pose.
 *
 * La raison est celle déjà mesurée plus haut : un Bomber doit pouvoir
 * SURVIVRE à sa propre bombe pour apprendre qu'elle sert à quelque
 * chose. Une carte générée est trop encombrée pour ça, et l'agent
 * réapprend — rationnellement — à ne jamais poser.
 *
 * Les quatre poursuivants, eux, n'ont pas ce problème : ils profitent
 * des vraies cartes (voir `vraieCarte`).
 */
export function salleOuverte(width: number, height: number): GameMap {
  const map = buildTrainingMap(width, height, [
    { x: Math.floor(width * 0.4), y: 2 },
    { x: Math.floor(width * 0.6), y: height - 4 },
  ])
  const spawns = [
    { x: 1, y: 1 },
    { x: width - 2, y: 1 },
    { x: 1, y: height - 2 },
    { x: width - 2, y: height - 2 },
  ]
  for (const s of spawns) map.tiles[s.y][s.x] = TileType.SPAWN
  return { ...map, spawnPoints: spawns }
}

export function buildCorridorMap(width = 11, height = 7): GameMap {
  const map = buildTrainingMap(width, height)

  // On mure tout sauf la ligne y = 3, et on laisse une alcôve en (width-3, 2).
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      if (y === 3) continue
      if (y === 2 && x === width - 3) continue
      map.tiles[y][x] = TileType.WALL
    }
  }

  return map
}

export function bomberEpisode(index: number): Episode {
  const targets: readonly Position[] = [
    { x: 3, y: 2 },
    { x: 5, y: 2 },
    { x: 1, y: 2 },
    { x: 3, y: 1 },
    { x: 3, y: 3 },
    { x: 5, y: 3 },
    { x: 1, y: 1 },
    { x: 4, y: 2 },
  ]
  const agents: readonly Position[] = [
    { x: 1, y: 2 },
    { x: 1, y: 1 },
    { x: 5, y: 2 },
    { x: 3, y: 3 },
    { x: 3, y: 1 },
    { x: 1, y: 3 },
    { x: 5, y: 1 },
    { x: 2, y: 2 },
  ]

  const agentAt = agents[index % agents.length]
  const targetAt = targets[(index * 3 + 1) % targets.length]

  // Même case tirée pour les deux : on décale la cible, sinon le Core
  // refuserait le placement et l'épisode n'apprendrait rien.
  const target =
    agentAt.x === targetAt.x && agentAt.y === targetAt.y ? { x: 4, y: 2 } : targetAt

  // ⚠️ La taille de la carte décide de la survie du Bomber, et donc de
  // tout son apprentissage.
  //
  // Première version : 7×5, soit un intérieur de 5×3. Une bombe de portée 2
  // ou 3 y couvre presque tout, et fuir sa propre explosion en 3 ticks de
  // mèche est impossible. Mesuré : 100 % de morts en exploration. L'agent
  // en concluait, très rationnellement, qu'il ne faut JAMAIS poser — `bomb`
  // ne gagnait plus que dans 2 de ses 181 états.
  //
  // Un Bomber doit pouvoir survivre à sa propre bombe pour apprendre à
  // l'utiliser. On lui donne donc de l'espace, et de vraies cartes du jeu
  // un épisode sur trois comme pour les poursuivants.
  const destructibles = index % 3 === 0 ? [{ x: 2, y: 3 }] : []
  const map =
    index % 3 === 2
      ? salleOuverte(13, 11)
      : index % 3 === 1
        ? buildCorridorMap(11, 7)
        : buildTrainingMap(11, 7, destructibles)

  return {
    state: createInitialState(map, [player(TARGET_ID, target)], [agentEnnemi(AGENT_ID, agentAt)]),
    selfId: AGENT_ID,
  }
}

/* ============================================================
 * Scénarios de poursuite (Ghost, Tracker, Sprinter, Slime)
 * ============================================================ */

/**
 * Les poursuivants ne posent pas de bombe. Sans bombe sur la carte,
 * ils ne peuvent NI mourir NI rencontrer le moindre danger : la
 * politique n'apprendrait alors rien de la survie, seulement à
 * réduire une distance.
 *
 * On amorce donc un épisode sur deux avec une bombe déjà posée par
 * la cible. Le `tick` du Core la fait décompter puis exploser pour
 * de vrai : l'agent affronte un souffle authentique, et peut en
 * mourir s'il ne décroche pas.
 */
function bombAt(position: Position, timer: number): Bomb {
  return { id: `seed-${position.x}-${position.y}`, ownerId: TARGET_ID, position, range: 3, timer }
}

export function pursuitEpisode(index: number): Episode {
  const agents: readonly Position[] = [
    { x: 1, y: 1 },
    { x: 5, y: 3 },
    { x: 1, y: 3 },
    { x: 7, y: 1 },
    { x: 3, y: 2 },
    { x: 7, y: 3 },
    { x: 5, y: 1 },
    { x: 1, y: 2 },
  ]
  const targets: readonly Position[] = [
    { x: 7, y: 3 },
    { x: 1, y: 1 },
    { x: 7, y: 2 },
    { x: 1, y: 3 },
    { x: 7, y: 1 },
    { x: 1, y: 2 },
    { x: 3, y: 3 },
    { x: 5, y: 2 },
  ]

  const agentAt = agents[index % agents.length]
  const targetAt = targets[(index * 5 + 2) % targets.length]
  const target =
    agentAt.x === targetAt.x && agentAt.y === targetAt.y ? { x: 4, y: 2 } : targetAt

  // Un épisode sur trois se joue sur une VRAIE carte du jeu, produite par
  // `generateMap` à graine fixe (voir `vraieCarte`).
  // Les agents ne voyaient auparavant que des cartes jouets 7×5 et 9×5, ce
  // qui explique qu'ils retombaient sur le repli heuristique dès qu'on les
  // mettait dans une partie réelle.
  const taillesReelles = [
    { width: 13, height: 11 },
    { width: 11, height: 9 },
  ]
  const map =
    index % 3 === 2
      ? vraieCarte(
          taillesReelles[index % taillesReelles.length].width,
          taillesReelles[index % taillesReelles.length].height,
          index,
        )
      : buildTrainingMap(9, 5, index % 4 === 0 ? [{ x: 4, y: 1 }, { x: 4, y: 3 }] : [])

  const state = createInitialState(map, [player(TARGET_ID, target)], [agentEnnemi(AGENT_ID, agentAt)])

  // Une bombe un épisode sur deux, sur la case voisine de la cible,
  // avec une mèche variable pour que l'agent voie des dangers plus ou
  // moins imminents.
  if (index % 2 === 1) {
    const fuse = 1 + (index % 3)
    return {
      state: { ...state, bombs: [bombAt({ x: Math.max(1, target.x - 1), y: target.y }, fuse)] },
      selfId: AGENT_ID,
    }
  }

  return { state, selfId: AGENT_ID }
}

/* ============================================================
 * Scénario de garde (Gardien)
 * ============================================================ */

/**
 * Le Gardien ne poursuit pas : il tient une zone. Son repère est le
 * centre de la carte (voir `mapCentre`) — le Core ne modélise aucun
 * « poste » assigné, et une récompense ne voit que les états, pas la
 * position de départ de l'épisode.
 *
 * La cible arrive donc d'un bord, et le Gardien doit apprendre à
 * rester entre elle et le centre plutôt qu'à foncer dessus.
 */
export function guardianEpisode(index: number): Episode {
  const map = buildTrainingMap(9, 5, index % 3 === 0 ? [{ x: 6, y: 2 }] : [])

  // Le Gardien démarre près du centre, la cible sur un bord opposé.
  const posts: readonly Position[] = [
    { x: 4, y: 2 },
    { x: 4, y: 1 },
    { x: 3, y: 2 },
    { x: 5, y: 2 },
    { x: 4, y: 3 },
  ]
  const intruders: readonly Position[] = [
    { x: 1, y: 2 },
    { x: 7, y: 2 },
    { x: 1, y: 1 },
    { x: 7, y: 3 },
    { x: 1, y: 3 },
  ]

  const post = posts[index % posts.length]
  const intruder = intruders[(index * 3 + 1) % intruders.length]

  const state = createInitialState(map, [player(TARGET_ID, intruder)], [agentEnnemi(AGENT_ID, post)])

  if (index % 2 === 1) {
    return {
      state: { ...state, bombs: [bombAt({ x: intruder.x, y: intruder.y === 2 ? 1 : 2 }, 2)] },
      selfId: AGENT_ID,
    }
  }

  return { state, selfId: AGENT_ID }
}

/* ============================================================
 * Adversaire scripté — le joueur ne reste plus immobile
 * ============================================================ */

/**
 * Déplace tous les joueurs autres que l'agent, à chaque tick.
 *
 * ⚠️ C'était LE défaut du premier protocole d'entraînement : la cible ne
 * bougeait pas. Un agent entraîné contre une statue apprend à rejoindre une
 * position, pas à poursuivre quelqu'un — et rien ne l'oblige à rester
 * performant quand la cible se déplace. C'était aussi la raison pour
 * laquelle aucun ordre de difficulté entre ennemis ne pouvait être garanti.
 *
 * Comportement, entièrement DÉTERMINISTE (aucun aléa, voir l'en-tête de
 * train.ts sur le contrat de PRNG) :
 *   - si un ennemi est à portée (≤ 4 cases), le joueur FUIT, en choisissant
 *     le déplacement légal qui maximise sa distance ;
 *   - sinon il PATROUILLE : il garde son cap tant que c'est possible, et
 *     tourne dans l'ordre canonique quand il est bloqué ;
 *   - en joueur PRUDENT, il n'entre jamais sur une case de bombe, bien que
 *     le Core l'y autorise (le joueur traverse toutes les bombes). C'est
 *     sa politique de déplacement, pas une règle : `canMoveTo` n'est pas
 *     modifié. Sans cette prudence, une bombe n'accule plus l'adversaire
 *     dans un couloir, le Bomber RL apprend à ne jamais poser et les
 *     valeurs des poursuivants dérivent (le Tracker RL finissait figé
 *     contre un mur).
 *
 * Écarté, mesuré : le forcer en plus à QUITTER une zone de souffle dès
 * qu'un pas le permet le rend trop bon esquiveur — le Bomber ne tue plus
 * et cinq tests de comportement RL échouent. Sous un souffle, il garde
 * donc le réflexe historique (il réagit à chaque tick et fuit l'agent).
 *
 * Les égalités sont tranchées par l'ordre de `DIRECTION_OFFSETS`, jamais au
 * hasard : l'entraînement reste reproductible au bit près.
 */
export function scriptedOpponents(state: GameState, selfId: string): GameState {
  const agent = (state.enemies ?? []).find((e) => e.id === selfId)
  if (!agent || !agent.alive) return state

  let courant = state

  for (const autre of state.players) {
    if (!autre.alive) continue

    const position = courant.players.find((p) => p.id === autre.id)?.position
    if (!position) continue

    const sousSouffle = (courant.bombs ?? []).some((bombe) =>
      isHitByExplosion(
        courant.map,
        { id: bombe.id, position: bombe.position, range: bombe.range },
        position,
      ),
    )

    // TEMPS DE RÉACTION. Un adversaire qui esquive parfaitement à chaque
    // tick est surhumain — et il rendait le Bomber inutile : mesuré, une
    // bombe ne pouvait JAMAIS le tuer, à aucune distance. L'agent apprenait
    // donc, très rationnellement, à ne jamais poser.
    //
    // Hors danger immédiat, il n'ajuste donc sa position qu'un tick sur
    // deux. Sous un souffle, il réagit toujours : fuir une explosion est le
    // réflexe qu'on peut attendre d'un joueur.
    if (!sousSouffle && (courant.tick ?? 0) % 2 === 1) continue

    const distance = manhattan(position, agent.position)
    // PRUDENCE : le Core laisse un joueur traverser toutes les bombes
    // (décision de jeu actée), mais un joueur prudent n'entre pas sur une
    // bombe. C'est un choix de l'adversaire scripté, pas une règle : sans
    // lui, une bombe n'accule plus jamais l'adversaire dans un couloir, et
    // le Bomber RL apprenait à ne jamais poser.
    const options = DIRECTION_OFFSETS.filter(({ dir }) => {
      const cible = neighbour(position, dir)
      return (
        canMoveTo(courant, autre.id, cible) &&
        !(courant.bombs ?? []).some((b) => b.position.x === cible.x && b.position.y === cible.y)
      )
    })
    if (options.length === 0) continue

    let choix = options[0].dir

    if (distance <= 4) {
      // Fuite : on s'éloigne le plus possible de l'agent.
      let meilleure = -1
      for (const { dir } of options) {
        const d = manhattan(neighbour(position, dir), agent.position)
        if (d > meilleure) {
          meilleure = d
          choix = dir
        }
      }
    } else {
      // Patrouille : on garde le cap si on peut.
      const cap = courant.players.find((p) => p.id === autre.id)?.direction
      const garde = cap !== undefined && options.some(({ dir }) => dir === cap)
      choix = garde ? cap : options[0].dir
    }

    courant = movePlayer(courant, autre.id, choix)
  }

  return courant
}

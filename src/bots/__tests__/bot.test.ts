/**
 * Tests des stratégies de bots — équipe Bots/IA
 *
 * Lancer : npm test
 *
 * Visualisation interactive : programation_agent/test/bot-visual.html
 *
 * Types utilisés : contrat Core/Rules (types/Map.ts, types/Position.ts).
 * On reconstruit ici les valeurs nécessaires sans modifier les fichiers
 * des autres équipes.
 */

import { describe, it, expect } from 'vitest'
import { GhostBotStrategy }   from '../strategies/GhostBot'
import { TrackerBotStrategy } from '../strategies/trackerBot'

/* ================================================================
 * 1. TYPES LOCAUX — miroir du contrat Core/Rules
 *    (TileType.WALL_DESTRUCTIBLE, valeurs uppercase)
 * ================================================================ */

const TileType = {
  FLOOR:            'FLOOR'            as const,
  WALL:             'WALL'             as const,
  WALL_DESTRUCTIBLE:'WALL_DESTRUCTIBLE'as const,
  SPAWN:            'SPAWN'            as const,
}
type TileValue = typeof TileType[keyof typeof TileType]

interface Pos   { x: number; y: number }
interface TMap  { width: number; height: number; tiles: TileValue[][]; spawnPoints: Pos[] }
interface Mon   { id: string; type: string; difficulty: string; position: Pos; stats: { speed: number; hp: number; damage: number; dropRate: number }; abilities: string[]; alive: boolean }
interface Pl    { id: string; position: Pos; alive: boolean }
interface State { map: TMap; monsters: Mon[]; players: Pl[]; tick: number }

/* ================================================================
 * 2. HELPERS
 * ================================================================ */

/** Carte avec murs en bordure + obstacles optionnels. */
function buildMap(
  width: number, height: number,
  walls: Pos[] = [], destructibles: Pos[] = [],
): TMap {
  const tiles: TileValue[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (__, x) =>
      (x === 0 || x === width - 1 || y === 0 || y === height - 1)
        ? TileType.WALL : TileType.FLOOR
    )
  )
  for (const { x, y } of walls)        tiles[y][x] = TileType.WALL
  for (const { x, y } of destructibles) tiles[y][x] = TileType.WALL_DESTRUCTIBLE
  return { width, height, tiles, spawnPoints: [] }
}

function buildMonster(id: string, type: string, pos: Pos, abilities: string[] = []): Mon {
  return { id, type, difficulty: 'Moyen', position: { ...pos },
           stats: { speed: 1.0, hp: 1, damage: 1, dropRate: 0 }, abilities, alive: true }
}

const manhattan = (a: Pos, b: Pos) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

function applyDir(pos: Pos, dir: string): Pos {
  const d: Record<string, Pos> = { up:{x:0,y:-1}, down:{x:0,y:1}, left:{x:-1,y:0}, right:{x:1,y:0}, none:{x:0,y:0} }
  const delta = d[dir] ?? {x:0,y:0}
  return { x: pos.x + delta.x, y: pos.y + delta.y }
}

/**
 * Chaque stratégie déclare son propre GameState (section 1 de son fichier).
 * L'état de test ci-dessus en est un miroir structurel : on le lui confie
 * via `unknown` plutôt que de réintroduire `any` à chaque appel.
 */
const asBotState = <S>(s: State): S => s as unknown as S

type GhostState   = Parameters<typeof GhostBotStrategy.decide>[0]
type TrackerState = Parameters<typeof TrackerBotStrategy.decide>[0]

/** Rendu ASCII pour les tests visuels console. */
function render(state: State, title = ''): string {
  const grid: string[][] = state.map.tiles.map(row =>
    row.map(t => t === TileType.WALL ? '#' : t === TileType.WALL_DESTRUCTIBLE ? 'X' : '.')
  )
  for (const p of state.players)  if (p.alive)  grid[p.position.y][p.position.x] = 'P'
  for (const m of state.monsters) if (m.alive)  grid[m.position.y][m.position.x] = m.type === 'ghost' ? 'G' : 'T'
  const lines = grid.map(r => r.join(' '))
  return title ? [title, ...lines].join('\n') : lines.join('\n')
}

/** Simule N ticks et retourne l'état final. */
function simulate<S>(
  initial: State, monsterId: string,
  strategy: { decide: (s: S, id: string) => { direction: string; speed?: number } },
  ticks: number, visualize = false,
): State {
  const s: State = JSON.parse(JSON.stringify(initial))
  if (visualize) console.log(render(s, `\n=== Tick 0 ===`))
  for (let t = 1; t <= ticks; t++) {
    const action  = strategy.decide(asBotState<S>(s), monsterId)
    const monster = s.monsters.find(m => m.id === monsterId)!
    monster.position = applyDir(monster.position, action.direction)
    s.tick = t
    if (visualize)
      console.log(render(s, `=== Tick ${t} | ${action.direction.padEnd(5)} | ×${(action.speed ?? 1.0).toFixed(1)} ===`))
  }
  return s
}

/* ================================================================
 * GHOST BOT
 * ================================================================ */

describe('GhostBotStrategy', () => {

  it('se rapproche du joueur (map ouverte)', () => {
    const state: State = {
      map:      buildMap(7, 7),
      monsters: [buildMonster('g1', 'ghost', { x: 1, y: 1 }, ['can_pass_through_destructible_wall'])],
      players:  [{ id: 'p1', position: { x: 5, y: 5 }, alive: true }],
      tick: 0,
    }
    const before = manhattan(state.monsters[0].position, state.players[0].position)
    const action  = GhostBotStrategy.decide(asBotState<GhostState>(state), 'g1')
    const after   = manhattan(applyDir(state.monsters[0].position, action.direction), state.players[0].position)
    expect(after).toBeLessThan(before)
  })

  it('renvoie "none" si le monstre est mort', () => {
    const state: State = {
      map:      buildMap(5, 5),
      monsters: [{ ...buildMonster('g1', 'ghost', { x: 2, y: 2 }), alive: false }],
      players:  [{ id: 'p1', position: { x: 4, y: 4 }, alive: true }],
      tick: 0,
    }
    expect(GhostBotStrategy.decide(asBotState<GhostState>(state), 'g1').direction).toBe('none')
  })

  it('traverse WALL_DESTRUCTIBLE (capacité spéciale)', () => {
    // Couloir horizontal, le Ghost doit aller right malgré le mur destructible en x=3
    const state: State = {
      map:      buildMap(7, 3, [], [{ x: 3, y: 1 }]),
      monsters: [buildMonster('g1', 'ghost', { x: 1, y: 1 }, ['can_pass_through_destructible_wall'])],
      players:  [{ id: 'p1', position: { x: 5, y: 1 }, alive: true }],
      tick: 0,
    }
    expect(GhostBotStrategy.decide(asBotState<GhostState>(state), 'g1').direction).toBe('right')
  })

  it('mouvement aléatoire si aucun joueur vivant', () => {
    const state: State = {
      map:      buildMap(7, 7),
      monsters: [buildMonster('g1', 'ghost', { x: 3, y: 3 }, ['can_pass_through_destructible_wall'])],
      players:  [{ id: 'p1', position: { x: 5, y: 5 }, alive: false }],
      tick: 0,
    }
    const dir = GhostBotStrategy.decide(asBotState<GhostState>(state), 'g1').direction
    expect(['up','down','left','right','none']).toContain(dir)
  })

  it('simulation visuelle — Ghost chasse le joueur (10 ticks)', () => {
    const state: State = {
      map:      buildMap(9, 9),
      monsters: [buildMonster('g1', 'ghost', { x: 1, y: 1 }, ['can_pass_through_destructible_wall'])],
      players:  [{ id: 'p1', position: { x: 7, y: 7 }, alive: true }],
      tick: 0,
    }
    const final = simulate(state, 'g1', GhostBotStrategy, 10, true)
    const dist  = manhattan(final.monsters[0].position, final.players[0].position)
    expect(dist).toBeLessThan(manhattan({ x: 1, y: 1 }, { x: 7, y: 7 }))
  })
})

/* ================================================================
 * TRACKER BOT
 * ================================================================ */

describe('TrackerBotStrategy', () => {

  it('se rapproche du joueur (map ouverte)', () => {
    const state: State = {
      map:      buildMap(9, 9),
      monsters: [buildMonster('t1', 'tracker', { x: 1, y: 1 }, ['can_track_player'])],
      players:  [{ id: 'p1', position: { x: 7, y: 7 }, alive: true }],
      tick: 0,
    }
    const before = manhattan(state.monsters[0].position, state.players[0].position)
    const action  = TrackerBotStrategy.decide(asBotState<TrackerState>(state), 't1')
    const after   = manhattan(applyDir(state.monsters[0].position, action.direction), state.players[0].position)
    expect(after).toBeLessThan(before)
  })

  it('renvoie "none" si le monstre est mort', () => {
    const state: State = {
      map:      buildMap(5, 5),
      monsters: [{ ...buildMonster('t1', 'tracker', { x: 2, y: 2 }), alive: false }],
      players:  [{ id: 'p1', position: { x: 4, y: 4 }, alive: true }],
      tick: 0,
    }
    expect(TrackerBotStrategy.decide(asBotState<TrackerState>(state), 't1').direction).toBe('none')
  })

  it('contourne un WALL_DESTRUCTIBLE par BFS pour atteindre le joueur', () => {
    // Carte 7×5 — le chemin direct (y=2) est barré par un WALL_DESTRUCTIBLE en x=3.
    // Le Tracker doit passer par la rangée y=1 ou y=3.
    //   # # # # # # #
    //   # . . . . . #
    //   # T . X . P #   ← WALL_DESTRUCTIBLE en (3,2)
    //   # . . . . . #
    //   # # # # # # #
    const state: State = {
      map:      buildMap(7, 5, [], [{ x: 3, y: 2 }]),
      monsters: [buildMonster('t1', 'tracker', { x: 1, y: 2 }, ['can_track_player'])],
      players:  [{ id: 'p1', position: { x: 5, y: 2 }, alive: true }],
      tick: 0,
    }
    // BFS trouve un chemin en passant par y=1 ou y=3 — première direction : 'up' ou 'down'
    const dir = TrackerBotStrategy.decide(asBotState<TrackerState>(state), 't1').direction
    expect(['up', 'down']).toContain(dir) // contourne, ne traverse jamais le WALL_DESTRUCTIBLE
    // Vérifier qu'il atteint le joueur en simulant sans jamais entrer dans le mur
    const final = simulate(state, 't1', TrackerBotStrategy, 12, false)
    expect(final.monsters[0].position).toEqual({ x: 5, y: 2 })
  })

  it('retourne "none" si le joueur est entièrement injoignable (BFS épuisé)', () => {
    // Couloir 7×3 : le WALL_DESTRUCTIBLE en x=3 bouche le seul passage.
    // Le Tracker ne peut pas contourner → injoignable → 'none'.
    //   # # # # # # #
    //   # T . X . P #
    //   # # # # # # #
    const state: State = {
      map:      buildMap(7, 3, [], [{ x: 3, y: 1 }]),
      monsters: [buildMonster('t1', 'tracker', { x: 1, y: 1 }, ['can_track_player'])],
      players:  [{ id: 'p1', position: { x: 5, y: 1 }, alive: true }],
      tick: 0,
    }
    expect(TrackerBotStrategy.decide(asBotState<TrackerState>(state), 't1').direction).toBe('none')
  })

  it('speed = 1.5 si distance ≤ 4', () => {
    const state: State = {
      map:      buildMap(9, 9),
      monsters: [buildMonster('t1', 'tracker', { x: 4, y: 4 }, ['can_track_player'])],
      players:  [{ id: 'p1', position: { x: 5, y: 4 }, alive: true }],  // dist = 1
      tick: 0,
    }
    expect(TrackerBotStrategy.decide(asBotState<TrackerState>(state), 't1').speed).toBe(1.5)
  })

  it('speed = 1.0 si distance > 4', () => {
    const state: State = {
      map:      buildMap(13, 13),
      monsters: [buildMonster('t1', 'tracker', { x: 1, y: 1 }, ['can_track_player'])],
      players:  [{ id: 'p1', position: { x: 11, y: 11 }, alive: true }],  // dist = 20
      tick: 0,
    }
    expect(TrackerBotStrategy.decide(asBotState<TrackerState>(state), 't1').speed).toBe(1.0)
  })

  it('simulation visuelle — Tracker chasse avec boost (10 ticks)', () => {
    const state: State = {
      map:      buildMap(11, 11),
      monsters: [buildMonster('t1', 'tracker', { x: 1, y: 1 }, ['can_track_player'])],
      players:  [{ id: 'p1', position: { x: 9, y: 9 }, alive: true }],
      tick: 0,
    }
    const final = simulate(state, 't1', TrackerBotStrategy, 10, true)
    const dist  = manhattan(final.monsters[0].position, final.players[0].position)
    expect(dist).toBeLessThan(manhattan({ x: 1, y: 1 }, { x: 9, y: 9 }))
  })
})

/* ================================================================
 * COMPARAISON Ghost vs Tracker
 * ================================================================ */

describe('Ghost vs Tracker — comportements distincts', () => {

  it('Ghost traverse WALL_DESTRUCTIBLE, Tracker reste bloqué (injoignable en couloir étroit)', () => {
    // Carte 7×3 — le WALL_DESTRUCTIBLE en x=3 est le SEUL passage.
    // Ghost : peut le traverser → va à droite.
    // Tracker : ne peut pas le traverser NI contourner (couloir trop étroit) → 'none'.
    const map = buildMap(7, 3, [], [{ x: 3, y: 1 }])

    const stateGhost: State = {
      map, tick: 0,
      monsters: [buildMonster('g1', 'ghost', { x: 1, y: 1 }, ['can_pass_through_destructible_wall'])],
      players:  [{ id: 'p1', position: { x: 5, y: 1 }, alive: true }],
    }
    const stateTracker: State = {
      map, tick: 0,
      monsters: [buildMonster('t1', 'tracker', { x: 1, y: 1 }, ['can_track_player'])],
      players:  [{ id: 'p1', position: { x: 5, y: 1 }, alive: true }],
    }

    expect(GhostBotStrategy.decide(asBotState<GhostState>(stateGhost), 'g1').direction).toBe('right')
    // Tracker : joueur injoignable via BFS → attend sur place
    expect(TrackerBotStrategy.decide(asBotState<TrackerState>(stateTracker), 't1').direction).toBe('none')
  })

  it('Ghost fonce en ligne droite, Tracker choisit le chemin le plus court (BFS)', () => {
    // Carte 7×5 avec WALL_DESTRUCTIBLE en x=3 y=2 — le Tracker peut contourner.
    // Ghost prend le chemin direct (traverse le mur) → premier pas 'right'.
    // Tracker contourne par y=1 ou y=3 → premier pas 'up' ou 'down'.
    const map = buildMap(7, 5, [], [{ x: 3, y: 2 }])

    const stateGhost: State = {
      map, tick: 0,
      monsters: [buildMonster('g1', 'ghost', { x: 1, y: 2 }, ['can_pass_through_destructible_wall'])],
      players:  [{ id: 'p1', position: { x: 5, y: 2 }, alive: true }],
    }
    const stateTracker: State = {
      map, tick: 0,
      monsters: [buildMonster('t1', 'tracker', { x: 1, y: 2 }, ['can_track_player'])],
      players:  [{ id: 'p1', position: { x: 5, y: 2 }, alive: true }],
    }

    // Ghost : gradient Manhattan → va directement à droite
    expect(GhostBotStrategy.decide(asBotState<GhostState>(stateGhost), 'g1').direction).toBe('right')
    // Tracker : BFS → contourne par le haut ou le bas, jamais 'right' immédiat (qui mène au cul-de-sac)
    const trackerDir = TrackerBotStrategy.decide(asBotState<TrackerState>(stateTracker), 't1').direction
    expect(['up', 'down']).toContain(trackerDir)
  })
})

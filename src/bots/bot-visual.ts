// ══════════════════════════════════════════════════════════════════
// bot-visual.ts — moteur du visualiseur de bots (BOOM!)
// ------------------------------------------------------------
// Ce module pilote les 6 bots du visualiseur à partir du CODE RÉEL
// du dépôt, et non d'une réimplémentation locale :
//
//  1) Les 6 bots de base exécutent les stratégies de
//     src/bots/strategies/*.ts (GhostBot, slimeBot, gardienBot,
//     bomberBot, sprinterBot, trackerBot) et les règles du Core
//     (src/core/*) : déplacement, bombes, explosions, mort du joueur.
//  2) Le bouclier du Gardien utilise l'API réelle de gardienBot
//     (isExplosionBlocked / takeShieldHit / tickShieldCooldown /
//     manageShield).
//  3) Les bombes suivent le vrai tick() du Core : décompte d'abord,
//     détonation ensuite (une bombe timer 3 explose au 3e tick).
//  4) Les stats et configs affichées proviennent du vrai
//     src/characters/enemyConfig.ts (plus aucune entrée inventée).
//
// Mécanique de démonstration explicite : les bombes du joueur et des
// Bombers cassent le PREMIER mur WALL touché par l'explosion (absente
// du Core, qui ne détruit que les WALL_DESTRUCTIBLE).
//
// Le module est importé par bot-visual.html (dev server requis) et
// testé par vitest (environnement node) : tout accès au DOM est
// confiné aux fonctions d'initialisation, derrière `typeof document`.
// ══════════════════════════════════════════════════════════════════

import { createInitialState } from '../core/state';
import { movePlayer, placeBomb, tick as coreTick } from '../core/actions';
import { isHitByExplosion } from '../core/rules';
import {
  DIRECTION_OFFSETS,
  canEnterTile,
  findNearestPlayer,
  isInsideMap,
  manhattan,
  neighbour,
  tileAt,
} from './shared';
import { GhostBotStrategy, GHOST_STATS } from './strategies/GhostBot';
import { TrackerBotStrategy, TRACKER_STATS } from './strategies/trackerBot';
import {
  createGuardian,
  decideGuardianAction,
  changeDirection as guardianChangeDirection,
  isExplosionBlocked,
  takeShieldHit,
  tickShieldCooldown,
  manageShield,
} from './strategies/gardienBot';
import type { GuardianState } from './strategies/gardienBot';
import {
  createSlime,
  decideSlimeAction,
  changeDirection as slimeChangeDirection,
} from './strategies/slimeBot';
import type { SlimeState } from './strategies/slimeBot';
import { updateBomber, isHurtByExplosion, BOMBER_STATS } from './strategies/bomberBot';
import type { Bomber, BomberDeps } from './strategies/bomberBot';
import { updateSprinter, SPRINTER_STATS } from './strategies/sprinterBot';
import type { Sprinter, SprinterDeps } from './strategies/sprinterBot';
import { ENEMY_CONFIGS } from '../characters/enemyConfig';
import { generateMap } from '../generation/generateMap';
import { createEmptyMap, setTile, findSpawnPoints } from '../generation/grid';
import { TileType } from '../../types/Map';
import type { GameMap } from '../../types/Map';
import type { GameState } from '../../types/GameState';
import type { Position } from '../../types/Position';
import type { Direction } from '../../types/Direction';
import type { Bomb } from '../../types/Bomb';
import type { Explosion } from '../../types/Explosion';
import type { BotAbility, BotDirection, BotGameState, Difficulty } from '../../types/BotStrategy';

// ── Constantes de démo ─────────────────────────────────────────────
// Mèche des bombes posées par les bots : identique au BOMB_FUSION privé
// de src/core/actions.ts (3 ticks), fixé par les tests du Core.
const BOTS_BOMB_FUSION = 3;
// isNearOwnBombs (dep non implémentée dans la branche) : on retient la
// portée de la bombe du Bomber comme rayon de "proximité".
const BOMBER_NEAR_OWN_BOMB = 2;
// updateStun (dep non implémentée) : durée de son du Sprinter, en sous-pas.
const SPRINTER_STUN_TICKS = 4;
// Vitesse du Tracker (valeurs de trackerBot.ts, non exportées).
const TRACKER_SPEED_NORMAL = 1.0;

// ── Types du visualiseur ───────────────────────────────────────────
type BotGroup = 'base';

export type BotId =
  | 'ghost' | 'slime' | 'gardien' | 'bomber' | 'sprinter' | 'tracker';

interface BotDef {
  id: BotId;
  name: string;
  emoji: string;
  cls: string;
  group: BotGroup;
  type: string;
  abilities: BotAbility[];
  difficulty: Difficulty;
  desc: string;
}

interface Bot {
  id: BotId;
  position: Position;
  hp: number;
  alive: boolean;
  mv: number;
  slime?: SlimeState;
  guardian?: GuardianState;
  bomber?: Bomber;
  sprinter?: Sprinter;
}

interface VisualExplosion { x: number; y: number; ttl: number; }

// ── Fonctions exportées (cibles des tests) ─────────────────────────
/**
 * Pose une bombe bot dans l'état du Core (pur et immuable).
 * Renvoie le MÊME état si la case est déjà occupée.
 */
export function addBotBomb(
  state: GameState,
  ownerId: string,
  position: Position,
  range: number,
): GameState {
  const occupied = state.bombs.some(
    (b) => b.position.x === position.x && b.position.y === position.y,
  );
  if (occupied) return state;
  const bomb: Bomb = {
    id: crypto.randomUUID(),
    ownerId,
    position: { x: position.x, y: position.y },
    range,
    timer: BOTS_BOMB_FUSION,
  };
  return { ...state, bombs: [...state.bombs, bomb] };
}

/**
 * Fait avancer les bombes d'un tick en déléguant au vrai tick() du
 * Core : décompte d'abord, détonation ensuite. Une bombe posée (timer
 * 3) explose donc au 3e appel, comme dans le jeu.
 */
export function stepBombs(state: GameState): GameState {
  return coreTick(state);
}

/**
 * Fait encaisser une explosion au bouclier du Gardien via l'API réelle
 * de gardienBot. Renvoie 'blocked' si le bouclier absorbe (et le fait
 * encaisser un coup), sinon 'hit'.
 */
export function damageGuardian(guardian: GuardianState, source: Position): 'blocked' | 'hit' {
  if (isExplosionBlocked(guardian, source)) {
    takeShieldHit(guardian);
    return 'blocked';
  }
  return 'hit';
}

// ── État global du visualiseur (posé par init) ─────────────────────
let core!: GameState;
let bots!: Record<BotId, Bot>;
let tickNum = 0;
let visualExplosions: VisualExplosion[] = [];
let autoId: number | null = null;
let speedMs = 300;
const sprinterStun: Record<string, number> = {};

// ── Helpers de lecture / géométrie (glue Core) ─────────────────────
function playerPos(): Position { return core.players[0].position; }

function offsetOf(dir: BotDirection): { dx: number; dy: number } | null {
  const o = DIRECTION_OFFSETS.find((c) => c.dir === dir);
  return o ? { dx: o.dx, dy: o.dy } : null;
}

/**
 * La case est-elle franchissable par un bot ? Réutilise la règle de
 * tuile partagée (WALL toujours bloquant, WALL_DESTRUCTIBLE selon la
 * capacité) et y ajoute les bombes (que canEnterTile ne connaît pas,
 * mais que canMoveTo du Core considère comme bloquantes).
 */
function canEnterPos(pos: Position, passDestructible: boolean): boolean {
  if (!canEnterTile(core.map, pos, { passThroughDestructible: passDestructible })) return false;
  return !core.bombs.some((b) => b.position.x === pos.x && b.position.y === pos.y);
}

function tileAtPos(pos: Position) { return tileAt(core.map, pos); }

function walkable(pos: Position, passDestructible: boolean) {
  return DIRECTION_OFFSETS.filter((o) => canEnterPos({ x: pos.x + o.dx, y: pos.y + o.dy }, passDestructible));
}

function bestToward(pos: Position, target: Position, passDestructible: boolean) {
  const dirs = walkable(pos, passDestructible);
  if (!dirs.length) return null;
  return dirs.reduce((b, c) =>
    manhattan({ x: pos.x + c.dx, y: pos.y + c.dy }, target)
      < manhattan({ x: pos.x + b.dx, y: pos.y + b.dy }, target) ? c : b,
  );
}

function randomWalk(pos: Position, passDestructible: boolean) {
  const dirs = walkable(pos, passDestructible);
  return dirs.length ? dirs[Math.floor(Math.random() * dirs.length)] : null;
}

/** Vrai si aucun WALL (et WALL_DESTRUCTIBLE si non ignoré) ne sépare a et b. */
function hasSight(a: Position, b: Position, passDestructible: boolean): boolean {
  if (a.y === b.y) {
    const step = b.x > a.x ? 1 : -1;
    for (let x = a.x + step; x !== b.x; x += step) {
      const t = tileAtPos({ x, y: a.y });
      if (t === TileType.WALL) return false;
      if (t === TileType.WALL_DESTRUCTIBLE && !passDestructible) return false;
    }
    return true;
  }
  if (a.x === b.x) {
    const step = b.y > a.y ? 1 : -1;
    for (let y = a.y + step; y !== b.y; y += step) {
      const t = tileAtPos({ x: a.x, y });
      if (t === TileType.WALL) return false;
      if (t === TileType.WALL_DESTRUCTIBLE && !passDestructible) return false;
    }
    return true;
  }
  return false;
}

/** Accumulateur de vitesse fractionnaire (le Core avance d'1 case par action). */
function subSteps(bot: Bot, speed: number): number {
  bot.mv += speed;
  const n = Math.floor(bot.mv);
  bot.mv -= n;
  return n;
}

function dirTowardsName(a: Position, b: Position): Direction {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx === 0 ? (dy > 0 ? 'down' : 'up') : (dx > 0 ? 'right' : 'left');
  return dy > 0 ? 'down' : 'up';
}

function botName(id: BotId): string {
  return BOT_DEFS.find((d) => d.id === id)?.name ?? id;
}

// ── Sidebar : un bot par fichier de stratégie (id = nom du monstre) ─
const BOT_DEFS: BotDef[] = [
  { id: 'ghost', name: 'Ghost', emoji: '👻', cls: 'ghost', group: 'base', type: 'ghost',
    abilities: ['can_pass_through_destructible_wall'], difficulty: 'Facile',
    desc: 'GhostBot.ts · vit 0.5 (⚠ config : 1) · PV 1 · traque le joueur · traverse les WALL_DESTRUCTIBLE' },
  { id: 'slime', name: 'Slime', emoji: '🐌', cls: 'slime', group: 'base', type: 'slime',
    abilities: [], difficulty: 'Facile',
    desc: 'slimeBot.ts · vit 0.5 (⚠ fiche du bot : 1) · PV 1 · garde sa direction, la change contre un mur' },
  { id: 'gardien', name: 'Gardien ★', emoji: '🛡️', cls: 'gardien', group: 'base', type: 'gardien',
    abilities: [], difficulty: 'Moyen',
    desc: '★ dernier bot de M. Gomis · gardienBot.ts · vit 0.5 (⚠ fiche : 1) · PV 3 · bouclier 2 PV face au joueur · régén. 2 s (⚠ config : 5–8 s)' },
  { id: 'bomber', name: 'Bomber', emoji: '💣', cls: 'bomber', group: 'base', type: 'bomber',
    abilities: ['can_place_bomb', 'is_immune_to_own_explosion'], difficulty: 'Moyen',
    desc: 'bomberBot.ts · vit 1 · PV 1 (⚠ dégâts 1 ici, 0 en config) · bombes portée 2 · immunisé à ses propres explosions' },
  { id: 'sprinter', name: 'Sprinter', emoji: '⚡', cls: 'sprinter', group: 'base', type: 'sprinter',
    abilities: ['can_destroy_blocks'], difficulty: 'Difficile',
    desc: 'sprinterBot.ts · vit 2 · PV 1 · patrouille → charge verrouillée · détruit les WALL_DESTRUCTIBLE · sonné contre un mur' },
  { id: 'tracker', name: 'Tracker', emoji: '🎯', cls: 'tracker', group: 'base', type: 'tracker',
    abilities: ['can_track_player'], difficulty: 'Moyen',
    desc: 'trackerBot.ts · vit 1 → 1.5 si dist ≤ 4 · PV 1 · BFS plus court chemin (contourne les murs) · attend si injoignable' },
];

// ══════════════════════════════════════════════════════════════════
// CARTES (vraies : generateMap / createEmptyMap + setTile)
// ══════════════════════════════════════════════════════════════════
type MapType = 'main' | 'open' | 'classic' | 'maze';

function buildMap(type: MapType): GameMap {
  if (type === 'main') {
    // Le vrai generateMap de src/generation/generateMap.ts (10×10).
    return generateMap({ width: 10, height: 10, difficulty: 'random' });
  }
  const w = 15, h = 13;
  const map = createEmptyMap(w, h);
  for (let x = 0; x < w; x++) { setTile(map.tiles, { x, y: 0 }, TileType.WALL); setTile(map.tiles, { x, y: h - 1 }, TileType.WALL); }
  for (let y = 0; y < h; y++) { setTile(map.tiles, { x: 0, y }, TileType.WALL); setTile(map.tiles, { x: w - 1, y }, TileType.WALL); }
  setTile(map.tiles, { x: 1, y: 1 }, TileType.SPAWN);
  setTile(map.tiles, { x: w - 2, y: 1 }, TileType.SPAWN);
  setTile(map.tiles, { x: 1, y: h - 2 }, TileType.SPAWN);
  setTile(map.tiles, { x: w - 2, y: h - 2 }, TileType.SPAWN);
  if (type === 'classic' || type === 'maze') {
    for (let y = 2; y < h - 1; y += 2) for (let x = 2; x < w - 1; x += 2) setTile(map.tiles, { x, y }, TileType.WALL);
    const safe = new Set(['1,1','2,1','1,2','13,1','12,1','13,2',
      '1,11','2,11','1,10','13,11','12,11','13,10','1,3','13,3','7,6','1,6','13,6']);
    const p = type === 'classic' ? 0.35 : 0.55;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (map.tiles[y][x] === TileType.FLOOR && !safe.has(`${x},${y}`) && Math.random() < p) {
        setTile(map.tiles, { x, y }, TileType.WALL_DESTRUCTIBLE);
      }
    }
  }
  map.spawnPoints = findSpawnPoints(map.tiles);
  return map;
}

// ── Vue BotGameState reconstruite à la volée pour les stratégies ───
function botView(): BotGameState {
  return {
    map: core.map,
    players: core.players.map((p) => ({ id: p.id, position: p.position, alive: p.alive })),
    monsters: Object.values(bots).map((b) => {
      const def = BOT_DEFS.find((d) => d.id === b.id)!;
      return {
        id: b.id,
        type: def.type,
        difficulty: def.difficulty,
        position: b.position,
        stats: { speed: 1, hp: b.hp, damage: 1 },
        abilities: def.abilities,
        alive: b.alive,
      };
    }),
    tick: tickNum,
  };
}

// ══════════════════════════════════════════════════════════════════
// LES 6 BOTS DE BASE — exécution des stratégies RÉELLES
// ══════════════════════════════════════════════════════════════════

// ── 1. GHOST (GhostBotStrategy.decide) ─────────────────────────────
function stepGhost(bot: Bot) {
  const n = subSteps(bot, GHOST_STATS.speed);
  for (let i = 0; i < n; i++) {
    const action = GhostBotStrategy.decide(botView(), bot.id);
    if (action.direction === 'none') break;
    const o = offsetOf(action.direction);
    if (o && canEnterPos({ x: bot.position.x + o.dx, y: bot.position.y + o.dy }, true)) {
      bot.position = { x: bot.position.x + o.dx, y: bot.position.y + o.dy };
    }
  }
}

// ── 2. SLIME (decideSlimeAction / changeDirection) ────────────────
function stepSlime(bot: Bot) {
  const s = bot.slime!;
  s.position = bot.position;
  const n = subSteps(bot, ENEMY_CONFIGS.slime.speed);
  for (let i = 0; i < n; i++) {
    const action = decideSlimeAction(s);
    if (action.type !== 'move' || !action.direction) break;
    let dir = action.direction;
    let p = { x: bot.position.x + dir.dx, y: bot.position.y + dir.dy };
    if (!canEnterPos(p, false)) {
      dir = slimeChangeDirection(s);
      p = { x: bot.position.x + dir.dx, y: bot.position.y + dir.dy };
      if (!canEnterPos(p, false)) break;
    }
    bot.position = p;
    s.position = p;
  }
}

// ── 3. GARDIEN (decideGuardianAction + API bouclier réelle) ───────
function stepGardien(bot: Bot) {
  const g = bot.guardian!;
  g.position = bot.position;
  tickShieldCooldown(g, speedMs);
  manageShield(g);
  const p = playerPos();
  const n = subSteps(bot, ENEMY_CONFIGS.gardien.speed);
  for (let i = 0; i < n; i++) {
    g.position = bot.position;
    const action = decideGuardianAction(g, p);
    if (action.type === 'rotate' && action.direction) {
      // Garde contre la direction dégénérée {0,0} (joueur sur sa case).
      if (action.direction.dx !== 0 || action.direction.dy !== 0) g.direction = action.direction;
      continue;
    }
    if (action.type === 'move' && action.direction) {
      const dir = action.direction;
      const np = { x: bot.position.x + dir.dx, y: bot.position.y + dir.dy };
      if (canEnterPos(np, false)) { bot.position = np; g.position = np; }
      else guardianChangeDirection(g);
    }
  }
}

// ── 4. BOMBER (updateBomber + deps) ───────────────────────────────
function makeBomber(id: string, pos: Position): Bomber {
  return {
    id, position: { ...pos }, direction: 'right', speed: BOMBER_STATS.speed,
    hp: BOMBER_STATS.hp, alive: true, range: BOMBER_STATS.range,
    canPlaceBomb: BOMBER_STATS.canPlaceBomb, isImmuneToOwnExplosion: BOMBER_STATS.isImmuneToOwnExplosion,
    mode: 'hunting',
  };
}

function bomberDeps(bot: Bot): BomberDeps {
  return {
    findNearestPlayer: (state, from) => findNearestPlayer(state, from),
    isInBlastRange: (state, from, target, range) =>
      isHitByExplosion(state.map, { id: 'x', position: from, range }, target),
    canPlaceBombNow: (_state, bomber) =>
      !core.bombs.some((b) => b.position.x === bomber.position.x && b.position.y === bomber.position.y),
    placeBomb: (_state, ownerId, position, range) => {
      core = addBotBomb(core, ownerId, position, range);
      log(`💣 Le ${botName(bot.id)} pose une bombe (portée ${range}) !`, 'ev');
    },
    isNearOwnBombs: (_state, bomber) =>
      core.bombs.some((b) => b.ownerId === bomber.id && manhattan(b.position, bomber.position) <= BOMBER_NEAR_OWN_BOMB),
    avoidOwnBombs: (bomber) => {
      const myBombs = core.bombs.filter((b) => b.ownerId === bomber.id);
      if (!myBombs.length) return;
      const nearest = myBombs.reduce((a, c) =>
        manhattan(c.position, bomber.position) < manhattan(a.position, bomber.position) ? c : a);
      const dirs = walkable(bomber.position, false);
      if (!dirs.length) return;
      const best = dirs.reduce((acc, c) =>
        manhattan({ x: bomber.position.x + c.dx, y: bomber.position.y + c.dy }, nearest.position)
          > manhattan({ x: bomber.position.x + acc.dx, y: bomber.position.y + acc.dy }, nearest.position) ? c : acc);
      bomber.position = { x: bomber.position.x + best.dx, y: bomber.position.y + best.dy };
    },
    moveTowards: (bomber, _state, target) => {
      const d = bestToward(bomber.position, target, false);
      if (d) bomber.position = { x: bomber.position.x + d.dx, y: bomber.position.y + d.dy };
    },
    patrol: (bomber) => {
      const d = randomWalk(bomber.position, false);
      if (d) bomber.position = { x: bomber.position.x + d.dx, y: bomber.position.y + d.dy };
    },
  };
}

function stepBomber(bot: Bot) {
  const b = bot.bomber!;
  b.position = bot.position;
  updateBomber(b, botView(), 1, bomberDeps(bot));
  bot.position = b.position;
}

// ── 5. SPRINTER (updateSprinter + deps) ───────────────────────────
function makeSprinter(id: string, pos: Position): Sprinter {
  return {
    id, position: { ...pos }, direction: 'left', speed: SPRINTER_STATS.speed,
    hp: SPRINTER_STATS.hp, alive: true, canDestroyBlocks: SPRINTER_STATS.canDestroyBlocks,
    mode: 'patrol',
  };
}

function sprinterDeps(): SprinterDeps {
  return {
    findNearestPlayer: (state, from) => findNearestPlayer(state, from),
    isAligned: (a, b) => a.x === b.x || a.y === b.y,
    hasLineOfSight: (_state, a, b, ignoreDestructible) => hasSight(a, b, ignoreDestructible),
    directionTowards: (from, to) => dirTowardsName(from, to),
    nextCell: (from, direction) => neighbour(from, direction),
    isDestructibleBlock: (_state, cell) => tileAtPos(cell) === TileType.WALL_DESTRUCTIBLE,
    destroyBlock: (_state, cell) => {
      core = destroyBlockAt(core, cell);
      log('⚡ Sprinter détruit un bloc !', 'ev');
    },
    isBlocked: (_state, cell) =>
      !isInsideMap(core.map, cell)
      || tileAtPos(cell) === TileType.WALL
      || tileAtPos(cell) === TileType.WALL_DESTRUCTIBLE
      || core.bombs.some((b) => b.position.x === cell.x && b.position.y === cell.y),
    chargeStraightLine: (sprinter) => {
      const o = offsetOf(sprinter.direction);
      if (!o) return;
      sprinter.position = { x: sprinter.position.x + o.dx, y: sprinter.position.y + o.dy };
    },
    stopOnWallCollision: (sprinter) => { sprinterStun[sprinter.id] = SPRINTER_STUN_TICKS; },
    updateStun: (sprinter, dt) => {
      const t = (sprinterStun[sprinter.id] ?? 0) - dt;
      sprinterStun[sprinter.id] = t;
      if (t <= 0) log('⚡ Sprinter récupère', 'ok');
      return t <= 0;
    },
    patrol: (sprinter) => {
      const d = randomWalk(sprinter.position, false);
      if (d) sprinter.position = { x: sprinter.position.x + d.dx, y: sprinter.position.y + d.dy };
    },
  };
}

function stepSprinter(bot: Bot) {
  const s = bot.sprinter!;
  s.position = bot.position;
  const n = subSteps(bot, SPRINTER_STATS.speed);
  for (let i = 0; i < n; i++) {
    s.position = bot.position;
    updateSprinter(s, botView(), 1, sprinterDeps());
    bot.position = s.position;
  }
}

// ── 6. TRACKER (TrackerBotStrategy.decide) ────────────────────────
function stepTracker(bot: Bot) {
  const first = TrackerBotStrategy.decide(botView(), bot.id);
  const speed = first.speed ?? TRACKER_SPEED_NORMAL;
  const n = subSteps(bot, speed);
  for (let i = 0; i < n; i++) {
    const action = TrackerBotStrategy.decide(botView(), bot.id);
    if (action.direction === 'none') break;
    const o = offsetOf(action.direction);
    if (o && canEnterPos({ x: bot.position.x + o.dx, y: bot.position.y + o.dy }, false)) {
      bot.position = { x: bot.position.x + o.dx, y: bot.position.y + o.dy };
    }
  }
}

// Détruit un bloc destructible (miroir immuable du destroyWalls privé du Core).
function destroyBlockAt(state: GameState, cell: Position): GameState {
  if (tileAt(state.map, cell) !== TileType.WALL_DESTRUCTIBLE) return state;
  const tiles = state.map.tiles.map((row) => [...row]);
  tiles[cell.y][cell.x] = TileType.FLOOR;
  return { ...state, map: { ...state.map, tiles } };
}

// ══════════════════════════════════════════════════════════════════
// BOMBES + EXPLOSIONS — vrai tick() du Core
// ══════════════════════════════════════════════════════════════════
function isWallBreaker(ownerId: string): boolean {
  // Mécanique de démonstration : les bombes du joueur et des Bombers
  // cassent le premier mur WALL touché (absente du Core).
  return ownerId === 'player' || ownerId === 'bomber';
}

/** Casse le PREMIER mur WALL touché par la bombe (démo, immuable). */
function applyDemoWallBreak(map: GameMap, bomb: Bomb): GameMap {
  let changed = false;
  const tiles = map.tiles.map((row) => [...row]);
  for (const { dx, dy } of DIRECTION_OFFSETS) {
    for (let i = 1; i <= bomb.range; i++) {
      const pos = { x: bomb.position.x + dx * i, y: bomb.position.y + dy * i };
      if (!isInsideMap(map, pos)) break;
      const t = map.tiles[pos.y]?.[pos.x];
      if (t === TileType.WALL) { tiles[pos.y][pos.x] = TileType.FLOOR; changed = true; break; }
      if (t === TileType.WALL_DESTRUCTIBLE) break;
    }
  }
  if (changed) log('💥 Un mur est cassé (mécanique démo, absente du Core)', 'ev');
  return changed ? { ...map, tiles } : map;
}

function applyExplosionDamage(exp: Explosion, ownerId: string) {
  for (const def of BOT_DEFS) {
    const bot = bots[def.id];
    if (!bot.alive) continue;
    if (!isHitByExplosion(core.map, exp, bot.position)) continue;
    if (def.id === 'bomber' && bot.bomber) {
      if (!isHurtByExplosion(bot.bomber, ownerId)) {
        log(`💣 Le ${def.name} est immunisé à sa propre explosion`, 'ok');
        continue;
      }
    }
    if (def.id === 'gardien' && bot.guardian) {
      if (damageGuardian(bot.guardian, exp.position) === 'blocked') {
        if (bot.guardian.shieldHealth <= 0) log(`🛡️ ${def.name} : bouclier brisé (régén. 2 s)`, 'ev');
        else log(`🛡️ ${def.name} : le bouclier absorbe l'explosion (${bot.guardian.shieldHealth} PV restants)`, 'ev');
        continue;
      }
    }
    bot.hp--;
    if (bot.hp <= 0) { bot.alive = false; log(`💀 Le ${def.name} est détruit`, 'ev'); }
    else log(`🔻 Le ${def.name} prend 1 dégât (${bot.hp} PV restants)`, 'ev');
  }
}

// ══════════════════════════════════════════════════════════════════
// JOUEUR — mouvement clavier + bombe (vraies actions du Core)
// ══════════════════════════════════════════════════════════════════
const KEY_DIR: Record<string, Direction> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right',
  W: 'up', S: 'down', A: 'left', D: 'right',
};

function placePlayerBomb() {
  if (core.status !== 'playing' || !core.players[0].alive) return;
  const next = placeBomb(core, 'player');
  if (next !== core) {
    core = next;
    log(`💣 Joueur : bombe posée (portée 3, détonation 3 ticks — règles du Core)`, 'ev');
  }
}

// ══════════════════════════════════════════════════════════════════
// TICK
// ══════════════════════════════════════════════════════════════════
function stepBot(id: BotId, bot: Bot) {
  switch (id) {
    case 'ghost': stepGhost(bot); break;
    case 'slime': stepSlime(bot); break;
    case 'gardien': stepGardien(bot); break;
    case 'bomber': stepBomber(bot); break;
    case 'sprinter': stepSprinter(bot); break;
    case 'tracker': stepTracker(bot); break;
  }
}

function tick() {
  if (core.status !== 'playing') return;
  // Vieillir l'overlay visuel des explosions (le Core n'en garde qu'1 tick).
  visualExplosions = visualExplosions.filter((e) => { e.ttl--; return e.ttl > 0; });

  // Bombes d'abord : vrai tick() du Core (décompte puis détonation).
  const ownersBefore = new Map(core.bombs.map((b) => [b.id, b.ownerId]));
  const before = core;
  core = stepBombs(before);

  for (const exp of core.explosions) {
    const bombId = exp.id.startsWith('exp-') ? exp.id.slice(4) : exp.id;
    const ownerId = ownersBefore.get(bombId) ?? 'player';
    const cells = exp.cells ?? [exp.position];
    for (const c of cells) visualExplosions.push({ x: c.x, y: c.y, ttl: 3 });
    log(`💥 Explosion en (${exp.position.x},${exp.position.y}) — portée ${exp.range}`, 'ev');
    const bomb = before.bombs.find((b) => b.id === bombId);
    if (bomb && isWallBreaker(ownerId)) core = { ...core, map: applyDemoWallBreak(core.map, bomb) };
    applyExplosionDamage(exp, ownerId);
  }

  // Mort du joueur (déjà gérée par le Core via resolveGameRules).
  if (before.players[0]?.alive && !core.players[0]?.alive) {
    log('☠️ Le joueur est touché — partie perdue', 'ev');
    stopAuto();
  }

  // Bots actifs (stratégies réelles).
  const active = getActive();
  for (const def of BOT_DEFS) {
    const bot = bots[def.id];
    if (!active[def.id] || !bot.alive) continue;
    stepBot(def.id, bot);
  }

  tickNum++;
  render();
}

// ══════════════════════════════════════════════════════════════════
// RENDU
// ══════════════════════════════════════════════════════════════════
// ── Rendu de la grille + infobar ───────────────────────────────────
function setText(id: string, text: string) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function render() {
  const grid = document.getElementById('grid');
  if (!grid) return;
  const w = core.map.width, h = core.map.height;
  grid.style.gridTemplateColumns = `repeat(${w},36px)`;
  grid.innerHTML = '';

  // Calque : tuiles → explosions → bombes → bots → joueur (par-dessus).
  type Layer = { emo: string; cls: string };
  const cells: Layer[][] = core.map.tiles.map((row) => row.map(() => ({ emo: '', cls: '' })));
  for (const e of visualExplosions) cells[e.y][e.x] = { emo: '💥', cls: 'explo' };
  for (const b of core.bombs) {
    const c = cells[b.position.y][b.position.x];
    c.emo = b.timer <= 1 ? '💥' : '💣';
    c.cls = 'bomb-cell';
  }
  const active = getActive();
  for (const def of BOT_DEFS) {
    if (!active[def.id]) continue;
    const bot = bots[def.id];
    if (!bot.alive) continue;
    cells[bot.position.y][bot.position.x] = { emo: def.emoji, cls: def.cls };
  }
  const p = core.players[0];
  cells[p.position.y][p.position.x] = { emo: p.alive ? '🧑' : '🪦', cls: p.alive ? 'player' : 'floor' };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const div = document.createElement('div');
      div.className = 'cell';
      const c = cells[y][x];
      if (c.emo) {
        div.classList.add(c.cls || 'floor');
        div.textContent = c.emo;
      } else {
        const t = core.map.tiles[y][x];
        div.classList.add(
          t === TileType.WALL ? 'wall'
            : t === TileType.WALL_DESTRUCTIBLE ? 'destruct'
            : t === TileType.SPAWN ? 'spawn' : 'floor',
        );
        div.textContent = t === TileType.WALL ? '🧱'
          : t === TileType.WALL_DESTRUCTIBLE ? '📦'
          : t === TileType.SPAWN ? '🚩' : '';
      }
      grid.appendChild(div);
    }
  }

  // Infobar : tick, position, statut.
  setText('tickD', String(tickNum));
  setText('posD', p.alive ? `(${p.position.x},${p.position.y})` : '☠️ mort');
  setText('statusD', core.status);
  updateSideInfo();
}

// ── Sidebar : état d'un bot par ligne ──────────────────────────────
function updateSideInfo() {
  const b = bots;
  const dead = '💀 mort';
  const at = (bt: Bot) => `(${bt.position.x},${bt.position.y})`;
  const arrow = (d: { dx: number; dy: number } | null | undefined) =>
    d ? (d.dx === 0 ? (d.dy < 0 ? '↑' : '↓') : (d.dx < 0 ? '←' : '→')) : '';
  const shield = (g: GuardianState) =>
    `🛡️${'❤️'.repeat(g.shieldHealth) || 'brisé'}`
    + (g.shieldHealth > 0 ? ` ${arrow(g.direction)}` : ` (${Math.ceil(g.shieldCooldown / 1000)}s)`);
  const stun = (bt: Bot) => {
    const s = bt.sprinter;
    return s && sprinterStun[s.id] ? ` (${sprinterStun[s.id]})` : '';
  };
  const states: Record<BotId, string> = {
    ghost: b.ghost.alive ? at(b.ghost) : dead,
    slime: b.slime.alive ? `${at(b.slime)} · ${arrow(b.slime.slime?.direction)}` : dead,
    gardien: b.gardien.alive ? `${at(b.gardien)} · ${shield(b.gardien.guardian!)}` : dead,
    bomber: b.bomber.alive ? `${at(b.bomber)} · ${b.bomber.bomber?.mode ?? '—'}` : dead,
    sprinter: b.sprinter.alive ? `${at(b.sprinter)} · ${b.sprinter.sprinter?.mode ?? '—'}${stun(b.sprinter)}` : dead,
    tracker: b.tracker.alive
      ? `${at(b.tracker)} · vit ${manhattan(b.tracker.position, playerPos()) <= 4 ? 1.5 : TRACKER_SPEED_NORMAL}`
      : dead,
  };
  for (const def of BOT_DEFS) {
    const el = document.getElementById(`state-${def.id}`);
    if (el) el.textContent = states[def.id];
  }
}

// ══════════════════════════════════════════════════════════════════
// INIT
// ══════════════════════════════════════════════════════════════════
function init() {
  const sel = document.getElementById('mapSel');
  const mapType = (sel ? (sel as HTMLSelectElement).value : 'main') as MapType;
  const map = buildMap(mapType);
  const w = map.width, h = map.height;
  const guardian = createGuardian(1, Math.floor(h / 2));
  guardian.direction = { dx: 1, dy: 0 };

  // Vrai état du Core : joueur (7,6), aucune bombe, status playing.
  core = createInitialState(map, [{
    id: 'player',
    position: { x: 7, y: 6 },
    direction: 'right',
    speed: 1,
    alive: true,
  }]);
  tickNum = 0;
  visualExplosions = [];
  for (const k of Object.keys(sprinterStun)) delete sprinterStun[k];

  bots = {
    ghost: { id: 'ghost', position: { x: 1, y: 1 }, hp: GHOST_STATS.hp, alive: true, mv: 0 },
    slime: { id: 'slime', position: { x: 1, y: h - 2 }, hp: 1, alive: true, mv: 0, slime: createSlime(1, h - 2) },
    gardien: { id: 'gardien', position: { x: 1, y: Math.floor(h / 2) }, hp: ENEMY_CONFIGS.gardien.health, alive: true, mv: 0, guardian },
    bomber: { id: 'bomber', position: { x: w - 2, y: h - 2 }, hp: BOMBER_STATS.hp, alive: true, mv: 0, bomber: makeBomber('bomber', { x: w - 2, y: h - 2 }) },
    sprinter: { id: 'sprinter', position: { x: w - 2, y: Math.floor(h / 2) }, hp: SPRINTER_STATS.hp, alive: true, mv: 0, sprinter: makeSprinter('sprinter', { x: w - 2, y: Math.floor(h / 2) }) },
    tracker: { id: 'tracker', position: { x: w - 2, y: 1 }, hp: TRACKER_STATS.hp, alive: true, mv: 0 },
  };

  const logBox = document.getElementById('log');
  if (logBox) {
    logBox.innerHTML = `<div class="l ok">[ Partie démarrée — carte « ${mapType} » — stratégies réelles (src/bots/strategies) + vrai Core (src/core) ]</div>`;
  }
  render();
}

// ══════════════════════════════════════════════════════════════════
// LOG
// ══════════════════════════════════════════════════════════════════
function log(msg: string, type = '') {
  const box = document.getElementById('log');
  if (!box) return;
  const d = document.createElement('div');
  d.className = type ? `l ${type}` : 'l';
  d.textContent = `[${tickNum}] ${msg}`;
  box.appendChild(d);
  box.scrollTop = box.scrollHeight;
  while (box.children.length > 60) {
    const first = box.firstChild;
    if (!first) break;
    box.removeChild(first);
  }
}

// ══════════════════════════════════════════════════════════════════
// CONTRÔLES
// ══════════════════════════════════════════════════════════════════
function getActive(): Record<BotId, boolean> {
  const r = {} as Record<BotId, boolean>;
  for (const def of BOT_DEFS) {
    const el = document.getElementById(`cb-${def.id}`) as HTMLInputElement | null;
    r[def.id] = el ? el.checked : true;
  }
  return r;
}

function getSpeed(): number {
  const el = document.getElementById('speed') as HTMLInputElement | null;
  return el ? parseInt(el.value, 10) : speedMs;
}

function startAuto() {
  if (autoId !== null) return;
  autoId = setInterval(tick, getSpeed());
  const btn = document.getElementById('btnPlay');
  if (btn) { btn.textContent = '⏸ Pause'; btn.classList.add('active'); }
}

function stopAuto() {
  if (autoId !== null) clearInterval(autoId);
  autoId = null;
  const btn = document.getElementById('btnPlay');
  if (btn) { btn.textContent = '▶ Lecture'; btn.classList.remove('active'); }
}

const GROUP_LABELS: Record<BotGroup, string> = {
  base: 'Bots de base (IA_characters — stratégies réelles)',
};

// Sidebar construite AVANT init : render() a besoin des cases à cocher
// (getActive) et des lignes d'état (state-<id>).
function buildSidebar() {
  const botList = document.getElementById('botList');
  if (!botList) return;
  let lastGroup: BotGroup | null = null;
  for (const def of BOT_DEFS) {
    if (def.group !== lastGroup) {
      lastGroup = def.group;
      const h = document.createElement('div');
      h.className = 'group-h';
      h.textContent = GROUP_LABELS[def.group];
      botList.appendChild(h);
    }
    const row = document.createElement('div');
    row.className = 'bot-row';
    row.innerHTML = `
      <label>
        <input type="checkbox" id="cb-${def.id}" checked/>
        <span class="bot-icon ${def.cls}">${def.emoji}</span>
        <span>
          <div>${def.name}</div>
          <div class="bot-info">${def.desc}</div>
          <div class="bot-state" id="state-${def.id}">—</div>
        </span>
      </label>`;
    botList.appendChild(row);
  }
}

// ══════════════════════════════════════════════════════════════════
// DÉMARRAGE (navigateur uniquement — vitest tourne sous node)
// ══════════════════════════════════════════════════════════════════
if (typeof document !== 'undefined') {
  buildSidebar();
  init();
  startAuto();

  const bind = (id: string, handler: () => void) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', handler);
  };
  bind('btnReset', () => { stopAuto(); init(); });
  bind('btnStep', () => { stopAuto(); tick(); });
  bind('btnPlay', () => { if (autoId !== null) stopAuto(); else startAuto(); });
  bind('btnBomb', () => { placePlayerBomb(); render(); });

  const mapSel = document.getElementById('mapSel');
  if (mapSel) mapSel.addEventListener('change', () => { stopAuto(); init(); });

  const speedEl = document.getElementById('speed') as HTMLInputElement | null;
  if (speedEl) speedEl.addEventListener('input', () => {
    speedMs = parseInt(speedEl.value, 10);
    const lbl = document.getElementById('speedLbl');
    if (lbl) lbl.textContent = `${speedMs}ms`;
    if (autoId !== null) { stopAuto(); startAuto(); }
  });

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (core.status !== 'playing') return;
    if (e.key === ' ') {
      e.preventDefault();
      placePlayerBomb();
      render();
      return;
    }
    const dir = KEY_DIR[e.key];
    if (!dir) return;
    e.preventDefault();
    const next = movePlayer(core, 'player', dir);
    if (next !== core) { core = next; render(); }
  });
}

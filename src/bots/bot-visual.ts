// ══════════════════════════════════════════════════════════════════
// bot-visual.ts — moteur du visualiseur de bots (BOOM!)
// ------------------------------------------------------------
// Ce module pilote les 18 bots du visualiseur à partir du CODE RÉEL
// du dépôt, et non d'une réimplémentation locale :
//
//  1) Les 6 bots de base exécutent les stratégies de
//     src/bots/strategies/*.ts (GhostBot, slimeBot, gardienBot,
//     bomberBot, sprinterBot, trackerBot) et les règles du Core
//     (src/core/*) : déplacement, bombes, explosions, mort du joueur.
//  2) Le bouclier du Gardien utilise l'API réelle de gardienBot
//     (isExplosionBlocked / takeShieldHit / tickShieldCooldown /
//     manageShield) — l'erreur de direction de la PR initiale est
//     corrigée d'office.
//  3) Les bombes suivent le vrai tick() du Core : décompte d'abord,
//     détonation ensuite (une bombe timer 3 explose au 3e tick).
//  4) Les stats et configs affichées proviennent du vrai
//     src/characters/enemyConfig.ts (plus aucune entrée inventée).
//
// Les 6 adaptatifs (feat/adaptive-enemies) et les 6 RL
// (feat/rl-bots) sont des DÉMONSTRATIONS de branches : leur logique
// provient des branches, mais elles s'appuient sur les primitives et
// le Core réels du dépôt dès que possible.
//
// Mécanique de démonstration explicite : les bombes du joueur et des
// Bombers cassent le PREMIER mur WALL touché par l'explosion (absente
// du Core, qui ne détruit que les WALL_DESTRUCTIBLE). Les bombes RL
// obéissent aux règles Core pures.
//
// Le module est importé par bot-visual.html (dev server requis) et
// testé par vitest (environnement node) : tout accès au DOM est
// confiné aux fonctions d'initialisation, derrière `typeof document`.
// ══════════════════════════════════════════════════════════════════

import { createInitialState } from '../core/state';
import { movePlayer, placeBomb, tick as coreTick } from '../core/actions';
import { canMoveTo, isHitByExplosion } from '../core/rules';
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
type BotGroup = 'base' | 'adaptatif' | 'rl';

export type BotId =
  | 'ghost' | 'slime' | 'gardien' | 'bomber' | 'sprinter' | 'tracker'
  | 'ghostA' | 'slimeA' | 'gardienA' | 'bomberA' | 'sprinterA' | 'trackerA'
  | 'rlGhost' | 'rlSlime' | 'rlGardien' | 'rlBomber' | 'rlSprinter' | 'rlTracker';

type RLBotKey = 'rlBomber' | 'rlGhost' | 'rlTracker' | 'rlSprinter' | 'rlGardien' | 'rlSlime';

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

interface AdaptiveMemory { samples: Position[]; }
interface AdaptiveBrain {
  player: AdaptiveMemory;
  blockedTicks: number;
  time: number;
  alignedTicks: number;
  lastWallDir: Direction | null;
}

interface PlayerObs {
  speed: number;
  fleeing: boolean;
  closing: boolean;
  camping: boolean;
  predictable: boolean;
  dominantDirection: Direction | null;
  directionChanges: number;
  movedInWindow: number;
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
  brain?: AdaptiveBrain;
  obs?: PlayerObs;
  lastState?: string;
  lastSpeed?: number;
  lastAction?: string;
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
let debugMem: AdaptiveMemory = createAdaptiveMemory();
let debugObs: PlayerObs | null = null;
const sprinterStun: Record<string, number> = {};

function createAdaptiveMemory(): AdaptiveMemory { return { samples: [] }; }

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

function dotV(a: { dx: number; dy: number }, b: { x: number; y: number }): number {
  return a.dx * b.x + a.dy * b.y;
}

function dirTowardVec(from: Position, to: Position): { dx: number; dy: number } {
  const dx = to.x - from.x, dy = to.y - from.y;
  return Math.abs(dx) >= Math.abs(dy) ? { dx: Math.sign(dx), dy: 0 } : { dx: 0, dy: Math.sign(dy) };
}

function awayFromPlayer(from: Position, p: Position): { dx: number; dy: number } {
  const t = dirTowardVec(from, p);
  return { dx: -t.dx, dy: -t.dy };
}

function alignmentTarget(from: Position, p: Position): Position {
  const rowDist = Math.abs(p.y - from.y), colDist = Math.abs(p.x - from.x);
  return rowDist <= colDist ? { x: from.x, y: p.y } : { x: p.x, y: from.y };
}

function dirTowardsName(a: Position, b: Position): Direction {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx === 0 ? (dy > 0 ? 'down' : 'up') : (dx > 0 ? 'right' : 'left');
  return dy > 0 ? 'down' : 'up';
}

function sprinterBlockedNext(bot: Bot, dirName: Direction): boolean {
  const o = offsetOf(dirName)!;
  const np = { x: bot.position.x + o.dx, y: bot.position.y + o.dy };
  return tileAtPos(np) === TileType.WALL
    || core.bombs.some((b) => b.position.x === np.x && b.position.y === np.y);
}

function botName(id: BotId): string {
  return BOT_DEFS.find((d) => d.id === id)?.name ?? id;
}

// ── MODULE D'OBSERVATION ADAPTATIF (port de adaptive/observation.ts) ─
const HISTORY_WINDOW = 12;
const FAST_PLAYER_SPEED = 0.75;
const OBS_MAX_JUMP = 8;

function emptyObs(): PlayerObs {
  return { speed: 0, fleeing: false, closing: false, camping: false, predictable: false,
           dominantDirection: null, directionChanges: 0, movedInWindow: 0 };
}

function observePlayer(memory: AdaptiveMemory, pPos: Position | null, selfPos: Position): PlayerObs {
  if (pPos === null) return emptyObs();
  const last = memory.samples[memory.samples.length - 1];
  if (last && manhattan(last, pPos) > OBS_MAX_JUMP) memory.samples = [];
  memory.samples.push({ x: pPos.x, y: pPos.y });
  if (memory.samples.length > HISTORY_WINDOW) memory.samples.shift();
  const s = memory.samples;
  if (s.length < 2) return { ...emptyObs() };
  let totalMove = 0, movedInWindow = 0, directionChanges = 0;
  let lastDir: string | null = null;
  let lastMoved = false;
  for (let i = 1; i < s.length; i++) {
    totalMove += manhattan(s[i - 1], s[i]);
    const dx = s[i].x - s[i - 1].x, dy = s[i].y - s[i - 1].y;
    if (dx === 0 && dy === 0) { lastMoved = false; continue; }
    movedInWindow++;
    const step = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    if (lastDir !== null && lastDir !== step) directionChanges++;
    lastDir = step; lastMoved = true;
  }
  const speed = totalMove / (s.length - 1);
  const first = s[0], fin = s[s.length - 1];
  const dot = (fin.x - first.x) * (fin.x - selfPos.x) + (fin.y - first.y) * (fin.y - selfPos.y);
  return { speed, fleeing: dot > 0, closing: dot < 0,
           camping: s.length >= 4 && totalMove <= 1,
           predictable: lastMoved && movedInWindow >= 2 && directionChanges === 0 && speed >= FAST_PLAYER_SPEED,
           dominantDirection: lastDir as Direction | null, directionChanges, movedInWindow };
}

function predictPosition(pos: Position, dir: Direction | null, lead: number): Position {
  if (dir === null || lead <= 0) return { x: pos.x, y: pos.y };
  const o = offsetOf(dir)!;
  return { x: pos.x + o.dx * lead, y: pos.y + o.dy * lead };
}

function predictLead(obs: PlayerObs, reactionTicks = 1, maxLead = 6): number {
  if (!obs.predictable) return 0;
  const lead = Math.round(obs.speed * reactionTicks);
  return Math.min(maxLead, Math.max(1, lead));
}

// Constantes des 6 Adaptatif*Bot.ts (port de feat/adaptive-enemies v2).
const AGGRO_RANGE = 6, BLOCKED_TICKS_FOR_BFS = 5;
const BOOST_T_FAST = 6, BOOST_T_SLOW = 2, BOOST_T_BASE = 4;
const SPEED_BOOST_FAST = 1.75, SLOW_PLAYER_SPEED = 0.25;
const RAMP_SECONDS = 60, FEINT_PHASE_SECONDS = 10, FEINT_ALIGNED_TICKS = 3;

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
  { id: 'ghostA', name: 'Ghost A', emoji: '👁️', cls: 'ghostA', group: 'adaptatif', type: 'ghost',
    abilities: ['can_pass_through_destructible_wall'], difficulty: 'Facile',
    desc: 'AdaptatifGhostBot.ts · vise la prédiction (lead ∝ vitesse, horizon 2) si fuite en droite ligne · repli BFS après 5 ticks' },
  { id: 'slimeA', name: 'Slime A', emoji: '🐍', cls: 'slimeA', group: 'adaptatif', type: 'slime',
    abilities: [], difficulty: 'Facile',
    desc: 'AdaptatifslimeBot.ts · réagit si joueur ≤ 6 cases · vise la prédiction (lead ∝ vitesse) si fuite en droite ligne · sinon déambule' },
  { id: 'gardienA', name: 'Gardien A ★', emoji: '🪖', cls: 'gardienA', group: 'adaptatif', type: 'gardien',
    abilities: [], difficulty: 'Moyen',
    desc: '★ dernier commit de M. Gomis · bouclier plein → avance · endommagé → tient · cassé → recule · joueur fonceur → recul anticipé' },
  { id: 'bomberA', name: 'Bomber A', emoji: '🧨', cls: 'bomberA', group: 'adaptatif', type: 'bomber',
    abilities: ['can_place_bomb', 'is_immune_to_own_explosion'], difficulty: 'Moyen',
    desc: 'AdaptatifbomberBot.ts · bombe anticipée (lead ∝ vitesse, horizon 2) · stoppe face à un campé à portée · après 60 s : plus de retraite' },
  { id: 'sprinterA', name: 'Sprinter A', emoji: '💨', cls: 'sprinterA', group: 'adaptatif', type: 'sprinter',
    abilities: ['can_destroy_blocks'], difficulty: 'Difficile',
    desc: 'AdaptatifsprinterBot.ts · file sur la ligne/colonne du joueur · feinte 10 s (3 ticks d’alignement) · mémorise les murs' },
  { id: 'trackerA', name: 'Tracker A', emoji: '📡', cls: 'trackerA', group: 'adaptatif', type: 'tracker',
    abilities: ['can_track_player'], difficulty: 'Moyen',
    desc: 'AdaptatiftrackerBot.ts · boost 1.75 joueur rapide ≤6 · 1.5 lent/campé ≤2 · sinon 1.5 ≤4 · BFS prédictif · glouton si injoignable' },
  { id: 'rlGhost', name: 'RL Ghost', emoji: '👾', cls: 'rlGhost', group: 'rl', type: 'ghost',
    abilities: [], difficulty: 'Facile',
    desc: 'RLGhostBot.ts · 2500 épisodes · contact +40 · contourne les murs · ⚠ limite Core : pas de traversée de blocs' },
  { id: 'rlSlime', name: 'RL Slime', emoji: '🧟', cls: 'rlSlime', group: 'rl', type: 'slime',
    abilities: [], difficulty: 'Facile',
    desc: 'RLslimeBot.ts · 1500 épisodes · barème plat (closer +0.3) · ⚠ pas d’action wait : bouge toujours' },
  { id: 'rlGardien', name: 'RL Gardien', emoji: '🦾', cls: 'rlGardien', group: 'rl', type: 'gardien',
    abilities: [], difficulty: 'Moyen',
    desc: 'RLgardienBot.ts · 2500 épisodes · tient le centre (rayon 2) · s’interpose entre l’intrus et le centre' },
  { id: 'rlBomber', name: 'RL Bomber', emoji: '🎇', cls: 'rlBomber', group: 'rl', type: 'bomber',
    abilities: ['can_place_bomb'], difficulty: 'Moyen',
    desc: 'RLbomberBot.ts · 4000 épisodes · bombe utile +15 / inutile −3 · ⚠ pas d’immunité : apprend à fuir ses bombes' },
  { id: 'rlSprinter', name: 'RL Sprinter', emoji: '🦿', cls: 'rlSprinter', group: 'rl', type: 'sprinter',
    abilities: [], difficulty: 'Difficile',
    desc: 'RLsprinterBot.ts · 2500 épisodes · élan +1.5 (cap conservé), charge alignée +3, tournant −1.5' },
  { id: 'rlTracker', name: 'RL Tracker', emoji: '📟', cls: 'rlTracker', group: 'rl', type: 'tracker',
    abilities: ['can_track_player'], difficulty: 'Moyen',
    desc: 'RLtrackerBot.ts · 2500 épisodes · contact +50 · closer +1.5 (+3 si dist ≤ 4) · ⚠ pas de BFS : pas à pas' },
];

// ══════════════════════════════════════════════════════════════════
// CARTES (vraies : generateMap / createEmptyMap + setTile)
// ══════════════════════════════════════════════════════════════════
type MapType = 'main' | 'open' | 'classic' | 'maze';

function buildMap(type: MapType): GameMap {
  if (type === 'main') {
    // Le vrai generateMap de src/generation/generateMap.ts (10×10).
    return generateMap({ width: 10, height: 10 });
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
// LES 6 BOTS ADAPTATIFS (port de feat/adaptive-enemies v2, M. Gomis)
// Logique de la branche, primitives réelles du dépôt.
// ══════════════════════════════════════════════════════════════════

// ── A1. GHOST A ────────────────────────────────────────────────────
function ghostFirstStep(bot: Bot, target: Position): BotDirection | null {
  if (bot.position.x === target.x && bot.position.y === target.y) return 'none';
  const key = (x: number, y: number) => `${x},${y}`;
  const seen = new Set<string>([key(bot.position.x, bot.position.y)]);
  const queue: { x: number; y: number; first: Direction }[] = [];
  for (const { dir, dx, dy } of DIRECTION_OFFSETS) {
    const nx = bot.position.x + dx, ny = bot.position.y + dy;
    if (!canEnterPos({ x: nx, y: ny }, true)) continue;
    if (nx === target.x && ny === target.y) return dir;
    seen.add(key(nx, ny));
    queue.push({ x: nx, y: ny, first: dir });
  }
  while (queue.length) {
    const cur = queue.shift()!;
    for (const { dx, dy } of DIRECTION_OFFSETS) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!canEnterPos({ x: nx, y: ny }, true)) continue;
      if (nx === target.x && ny === target.y) return cur.first;
      const k = key(nx, ny);
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push({ x: nx, y: ny, first: cur.first });
    }
  }
  return null;
}

function decideGhostA(bot: Bot, obs: PlayerObs): Direction | null {
  const walk = DIRECTION_OFFSETS.filter((o) => canEnterPos({ x: bot.position.x + o.dx, y: bot.position.y + o.dy }, true));
  if (!walk.length) return null;
  const p = core.players[0];
  if (!p.alive) { bot.brain!.blockedTicks = 0; return walk[Math.floor(Math.random() * walk.length)].dir; }
  const aim = predictPosition(p.position, obs.dominantDirection, predictLead(obs, 2));
  let best: (typeof DIRECTION_OFFSETS)[number] | null = null;
  let bestD = Infinity;
  for (const c of walk) {
    const d = manhattan({ x: bot.position.x + c.dx, y: bot.position.y + c.dy }, aim);
    if (d < bestD) { best = c; bestD = d; }
  }
  if (!best) return null;
  if (manhattan({ x: bot.position.x + best.dx, y: bot.position.y + best.dy }, aim) < manhattan(bot.position, aim)) bot.brain!.blockedTicks = 0;
  else bot.brain!.blockedTicks++;
  if (bot.brain!.blockedTicks >= BLOCKED_TICKS_FOR_BFS) {
    const onMap = isInsideMap(core.map, aim);
    const t = (onMap && tileAtPos(aim) !== TileType.WALL) ? aim : p.position;
    const s = ghostFirstStep(bot, t);
    bot.brain!.blockedTicks = 0;
    if (s === 'none') return null;
    if (s) return s;
  }
  return best.dir;
}

function stepGhostA(bot: Bot) {
  const p = core.players[0];
  const obs = observePlayer(bot.brain!.player, p.alive ? p.position : null, bot.position);
  bot.obs = obs;
  const n = subSteps(bot, GHOST_STATS.speed);
  for (let i = 0; i < n; i++) {
    const d = decideGhostA(bot, obs);
    if (!d) break;
    const o = offsetOf(d);
    if (o) bot.position = { x: bot.position.x + o.dx, y: bot.position.y + o.dy };
  }
}

// ── A2. SLIME A ────────────────────────────────────────────────────
function slimeWanderStep(bot: Bot) {
  const cur = bot.slime?.direction;
  if (cur && canEnterPos({ x: bot.position.x + cur.dx, y: bot.position.y + cur.dy }, false)) {
    bot.position = { x: bot.position.x + cur.dx, y: bot.position.y + cur.dy };
  } else {
    const d = DIRECTION_OFFSETS[Math.floor(Math.random() * DIRECTION_OFFSETS.length)];
    if (bot.slime) bot.slime.direction = { dx: d.dx, dy: d.dy };
    if (canEnterPos({ x: bot.position.x + d.dx, y: bot.position.y + d.dy }, false)) {
      bot.position = { x: bot.position.x + d.dx, y: bot.position.y + d.dy };
    }
  }
}

function stepSlimeA(bot: Bot) {
  const p = core.players[0];
  const obs = observePlayer(bot.brain!.player, p.alive ? p.position : null, bot.position);
  const n = subSteps(bot, ENEMY_CONFIGS.slime.speed);
  if (!n) return;
  if (!p.alive || manhattan(bot.position, p.position) > AGGRO_RANGE) { slimeWanderStep(bot); return; }
  const target = predictPosition(p.position, obs.dominantDirection, predictLead(obs));
  const dx = target.x - bot.position.x, dy = target.y - bot.position.y;
  const dominantH = Math.abs(dx) >= Math.abs(dy);
  let best: { dx: number; dy: number } | null = null;
  let bestD = Infinity;
  for (const c of DIRECTION_OFFSETS) {
    const nx = bot.position.x + c.dx, ny = bot.position.y + c.dy;
    if (!canEnterPos({ x: nx, y: ny }, false)) continue;
    const d = manhattan({ x: nx, y: ny }, target);
    if (best === null) { best = c; bestD = d; continue; }
    if (d < bestD) { best = c; bestD = d; continue; }
    if (d === bestD) {
      const cDom = dominantH ? c.dx !== 0 : c.dy !== 0;
      const bDom = dominantH ? best.dx !== 0 : best.dy !== 0;
      if (cDom && !bDom) best = c;
    }
  }
  if (best === null) { slimeWanderStep(bot); return; }
  if (manhattan({ x: bot.position.x + best.dx, y: bot.position.y + best.dy }, p.position) >= manhattan(bot.position, p.position)) { slimeWanderStep(bot); return; }
  bot.position = { x: bot.position.x + best.dx, y: bot.position.y + best.dy };
}

// ── A3. GARDIEN A (API bouclier réelle) ───────────────────────────
function stepGardienA(bot: Bot) {
  const g = bot.guardian!;
  g.position = bot.position;
  tickShieldCooldown(g, speedMs);
  manageShield(g);
  const p = core.players[0];
  const obs = observePlayer(bot.brain!.player, p.alive ? p.position : null, bot.position);
  const playerChargingFast = obs.closing && obs.speed >= FAST_PLAYER_SPEED;
  const n = subSteps(bot, ENEMY_CONFIGS.gardien.speed);
  if (!n) return;
  const toPlayer = { x: p.position.x - bot.position.x, y: p.position.y - bot.position.y };
  if (dotV(g.direction, toPlayer) <= 0) {
    if (toPlayer.x !== 0 || toPlayer.y !== 0) g.direction = dirTowardVec(bot.position, p.position);
    bot.lastState = 'pivot';
    return;
  }
  const tryRetreat = () => {
    const away = awayFromPlayer(bot.position, p.position);
    const np = { x: bot.position.x + away.dx, y: bot.position.y + away.dy };
    if (canEnterPos(np, false)) bot.position = np;
    else { const r = DIRECTION_OFFSETS[Math.floor(Math.random() * DIRECTION_OFFSETS.length)]; g.direction = { dx: r.dx, dy: r.dy }; }
  };
  if (g.shieldHealth <= 0) { bot.lastState = 'recule'; tryRetreat(); return; }
  if (g.shieldHealth >= g.maxShieldHealth) {
    bot.lastState = 'avance';
    const np = { x: bot.position.x + g.direction.dx, y: bot.position.y + g.direction.dy };
    if (canEnterPos(np, false)) bot.position = np;
    else { const r = DIRECTION_OFFSETS[Math.floor(Math.random() * DIRECTION_OFFSETS.length)]; g.direction = { dx: r.dx, dy: r.dy }; }
    return;
  }
  if (playerChargingFast) { bot.lastState = 'recul anticipé'; tryRetreat(); return; }
  bot.lastState = 'tiens';
}

// ── A4. BOMBER A ───────────────────────────────────────────────────
function isInBlastRangePos(from: Position, to: Position, range: number): boolean {
  return isHitByExplosion(core.map, { id: 'x', position: from, range }, to);
}

function bomberAvoidStep(bot: Bot, ownerId: string) {
  const myBombs = core.bombs.filter((b) => b.ownerId === ownerId);
  if (!myBombs.length) return;
  const nearest = myBombs.reduce((a, c) =>
    manhattan(c.position, bot.position) < manhattan(a.position, bot.position) ? c : a);
  const dirs = DIRECTION_OFFSETS.filter((o) => canEnterPos({ x: bot.position.x + o.dx, y: bot.position.y + o.dy }, false));
  if (!dirs.length) return;
  const best = dirs.reduce((acc, c) =>
    manhattan({ x: bot.position.x + c.dx, y: bot.position.y + c.dy }, nearest.position)
      > manhattan({ x: bot.position.x + acc.dx, y: bot.position.y + acc.dy }, nearest.position) ? c : acc);
  bot.position = { x: bot.position.x + best.dx, y: bot.position.y + best.dy };
}

function stepBomberA(bot: Bot) {
  const b = bot.bomber!;
  b.position = bot.position;
  bot.brain!.time += speedMs / 1000;
  const p = core.players[0];
  if (b.mode === 'retreating') {
    const myBombs = core.bombs.filter((x) => x.ownerId === 'bomberA');
    const nearest = myBombs.length
      ? myBombs.reduce((a, c) => manhattan(c.position, b.position) < manhattan(a.position, b.position) ? c : a)
      : null;
    const near = nearest && manhattan(b.position, nearest.position) <= BOMBER_NEAR_OWN_BOMB;
    if (near && bot.brain!.time < RAMP_SECONDS) bomberAvoidStep(bot, 'bomberA');
    else b.mode = 'hunting';
    bot.position = b.position;
    return;
  }
  if (!p.alive) { const d = randomWalk(bot.position, false); if (d) bot.position = { x: bot.position.x + d.dx, y: bot.position.y + d.dy }; return; }
  const obs = observePlayer(bot.brain!.player, p.position, bot.position);
  const bombTarget = predictPosition(p.position, obs.dominantDirection, predictLead(obs, 2));
  const canPlace = !core.bombs.some((x) => x.position.x === bot.position.x && x.position.y === bot.position.y);
  if (canPlace && isInBlastRangePos(bot.position, bombTarget, BOMBER_STATS.range)) {
    core = addBotBomb(core, 'bomberA', bot.position, BOMBER_STATS.range);
    log(`💣 Le Bomber A pose une bombe anticipée (visée ${obs.predictable ? 'prédite' : 'actuelle'})`, 'ev');
    b.mode = 'retreating';
    bomberAvoidStep(bot, 'bomberA');
    bot.position = b.position;
    return;
  }
  if (obs.camping && isInBlastRangePos(bot.position, bombTarget, BOMBER_STATS.range)) { bot.lastState = 'campé → stop'; return; }
  bot.lastState = 'approche';
  const d = bestToward(bot.position, p.position, false);
  if (d) bot.position = { x: bot.position.x + d.dx, y: bot.position.y + d.dy };
}

// ── A5. SPRINTER A ─────────────────────────────────────────────────
function updateStunA(bot: Bot): boolean {
  const s = bot.sprinter!;
  const t = (sprinterStun[s.id] ?? 0) - 1;
  sprinterStun[s.id] = t;
  return t <= 0;
}

function chargeStepA(bot: Bot, s: Sprinter): boolean {
  const o = offsetOf(s.direction);
  if (!o) { s.mode = 'patrol'; return false; }
  const np = { x: bot.position.x + o.dx, y: bot.position.y + o.dy };
  const t = tileAtPos(np);
  if (t === TileType.WALL_DESTRUCTIBLE) {
    core = destroyBlockAt(core, np);
    log('💨 Sprinter A détruit un bloc !', 'ev');
  }
  if (t === TileType.WALL || core.bombs.some((b) => b.position.x === np.x && b.position.y === np.y)) {
    bot.brain!.lastWallDir = s.direction;
    s.mode = 'stunned';
    sprinterStun[s.id] = SPRINTER_STUN_TICKS;
    log('💨 Sprinter A étourdi (mur mémorisé)', 'ev');
    return true;
  }
  bot.position = np;
  s.position = np;
  return false;
}

function stepSprinterA(bot: Bot) {
  bot.brain!.time += speedMs / 1000;
  const s = bot.sprinter!;
  s.position = bot.position;
  if (s.mode === 'stunned') {
    if (updateStunA(bot)) { s.mode = 'patrol'; bot.brain!.alignedTicks = 0; log('💨 Sprinter A récupère', 'ok'); }
    return;
  }
  const n = subSteps(bot, SPRINTER_STATS.speed);
  if (!n) return;
  let plan: 'patrol' | 'align' | 'charge' = 'patrol';
  let chargeDir: Direction | null = null;
  const p = core.players[0];
  if (s.mode === 'patrol') {
    if (p.alive) {
      observePlayer(bot.brain!.player, p.position, bot.position);
      const aligned = (bot.position.x === p.position.x || bot.position.y === p.position.y) && hasSight(bot.position, p.position, true);
      if (!aligned) { bot.brain!.alignedTicks = 0; plan = 'align'; }
      else {
        bot.brain!.alignedTicks++;
        const req = bot.brain!.time < FEINT_PHASE_SECONDS ? FEINT_ALIGNED_TICKS : 1;
        if (bot.brain!.alignedTicks < req) plan = 'patrol';
        else {
          const dir = dirTowardsName(bot.position, p.position);
          if (bot.brain!.lastWallDir === dir && sprinterBlockedNext(bot, dir)) plan = 'align';
          else { plan = 'charge'; chargeDir = dir; }
        }
      }
    } else bot.brain!.alignedTicks = 0;
  }
  for (let i = 0; i < n; i++) {
    s.position = bot.position;
    if (s.mode === 'charging' || chargeDir) {
      if (chargeDir) { s.direction = chargeDir; s.mode = 'charging'; }
      const stunned = chargeStepA(bot, s);
      chargeDir = null;
      if (stunned) break;
      continue;
    }
    if (plan === 'align' && p.alive) {
      const t = alignmentTarget(bot.position, p.position);
      const d = bestToward(bot.position, t, false);
      if (d) { bot.position = { x: bot.position.x + d.dx, y: bot.position.y + d.dy }; s.position = bot.position; }
      continue;
    }
    const d = randomWalk(bot.position, false);
    if (d) { bot.position = { x: bot.position.x + d.dx, y: bot.position.y + d.dy }; s.position = bot.position; }
  }
}

// ── A6. TRACKER A (BFS réel via TrackerBotStrategy.decide) ───────
function adaptiveBoostSpeed(obs: PlayerObs, dist: number): number {
  if (obs.speed >= FAST_PLAYER_SPEED) return dist <= BOOST_T_FAST ? SPEED_BOOST_FAST : TRACKER_SPEED_NORMAL;
  if (obs.camping || obs.speed <= SLOW_PLAYER_SPEED) return dist <= BOOST_T_SLOW ? 1.5 : TRACKER_SPEED_NORMAL;
  return dist <= BOOST_T_BASE ? 1.5 : TRACKER_SPEED_NORMAL;
}

function stepTrackerA(bot: Bot) {
  const p = core.players[0];
  if (!p.alive) { const d = randomWalk(bot.position, false); if (d) bot.position = { x: bot.position.x + d.dx, y: bot.position.y + d.dy }; return; }
  const dist = manhattan(bot.position, p.position);
  const obs = observePlayer(bot.brain!.player, p.position, bot.position);
  const speed = adaptiveBoostSpeed(obs, dist);
  bot.lastSpeed = speed;
  const n = subSteps(bot, speed);
  if (!n) return;
  const predicted = predictPosition(p.position, obs.dominantDirection, predictLead(obs));
  const onMap = isInsideMap(core.map, predicted);
  const aim = onMap ? predicted : p.position;
  for (let i = 0; i < n; i++) {
    // Vue dédiée : le joueur est reporté sur sa position prédite, le BFS
    // réel (TrackerBotStrategy.decide) calcule alors le premier pas.
    const view: BotGameState = {
      ...botView(),
      players: [{ id: 'player', position: aim, alive: true }],
      monsters: [{
        id: bot.id, type: 'tracker', difficulty: 'Moyen', position: bot.position,
        stats: { speed: 1, hp: bot.hp, damage: 1 }, abilities: ['can_track_player'], alive: true,
      }],
    };
    const action = TrackerBotStrategy.decide(view, bot.id);
    if (action.direction === 'none') break;
    const o = offsetOf(action.direction);
    if (o && canEnterPos({ x: bot.position.x + o.dx, y: bot.position.y + o.dy }, false)) {
      bot.position = { x: bot.position.x + o.dx, y: bot.position.y + o.dy };
      continue;
    }
    // T3 : glouton strictement plus près si le BFS n'a rien donné de jouable.
    const dirs = walkable(bot.position, false);
    let best: (typeof DIRECTION_OFFSETS)[number] | null = null;
    let bestD = Infinity;
    for (const c of dirs) {
      const d = manhattan({ x: bot.position.x + c.dx, y: bot.position.y + c.dy }, p.position);
      if (d < bestD) { best = c; bestD = d; }
    }
    if (best && bestD < manhattan(bot.position, p.position)) {
      bot.position = { x: bot.position.x + best.dx, y: bot.position.y + best.dy };
    } else break;
  }
}

// ══════════════════════════════════════════════════════════════════
// LES 6 BOTS RL (port de feat/rl-bots, Y. El Alaoui)
// Q-learning tabulaire. L'environnement d'entraînement est le VRAI
// Core (createInitialState / canMoveTo / isHitByExplosion / movePlayer
// / placeBomb / tick) — plus de mini-Core local.
// ══════════════════════════════════════════════════════════════════
const RC = {
  createInitialState,
  canMoveTo,
  isHitByExplosion,
  movePlayer,
  placeBomb,
  tick: coreTick,
};

const RL_ACTIONS = ['up', 'right', 'down', 'left', 'bomb', 'wait'] as const;
const RL_DIRS4 = ['up', 'right', 'down', 'left'] as const;
const RL_OFFSETS: Record<Direction, { x: number; y: number }> = {
  up: { x: 0, y: -1 }, right: { x: 1, y: 0 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 },
};
const RL_SEED = 20261116, RL_MAX_TICKS = 40;
const RL_AGENT_ID = 'rl-agent', RL_TARGET_ID = 'target';

function rlNeighbour(pos: Position, dir: Direction): Position {
  const o = RL_OFFSETS[dir];
  return { x: pos.x + o.x, y: pos.y + o.y };
}
function rlFindTarget(state: GameState, selfId: string) {
  const self = state.players.find((p) => p.id === selfId);
  if (!self) return null;
  let best: (typeof state.players)[number] | null = null;
  let bestD = Infinity;
  for (const c of state.players) {
    if (c.id === selfId || !c.alive) continue;
    const d = manhattan(self.position, c.position);
    if (d < bestD) { best = c; bestD = d; }
  }
  return best;
}
function rlIsInBlastRange(state: GameState, cell: Position): boolean {
  return state.bombs.some((b) => isHitByExplosion(state.map, { id: b.id, position: b.position, range: b.range }, cell));
}
function rlEncodeObservation(state: GameState, selfId: string): string | null {
  const self = state.players.find((p) => p.id === selfId);
  if (!self || !self.alive) return null;
  const target = rlFindTarget(state, selfId);
  const dirX = target ? Math.sign(target.position.x - self.position.x) : 0;
  const dirY = target ? Math.sign(target.position.y - self.position.y) : 0;
  const dist = target ? manhattan(self.position, target.position) : 0;
  const bucket = !target ? 2 : dist <= 1 ? 0 : dist <= 3 ? 1 : 2;
  const bits = (f: boolean[]) => f.reduce((a, v, i) => (v ? a | (1 << i) : a), 0);
  const walkable = bits(RL_DIRS4.map((d) => canMoveTo(state, selfId, rlNeighbour(self.position, d))));
  const dangerAround = bits(RL_DIRS4.map((d) => rlIsInBlastRange(state, rlNeighbour(self.position, d))));
  const dangerHere = rlIsInBlastRange(state, self.position) ? 1 : 0;
  const hasTarget = target ? 1 : 0;
  return `${hasTarget}|${dirX},${dirY}|${bucket}|${walkable}|${dangerHere}|${dangerAround}`;
}

// ── RLQTable : Q-table creuse sérialisable (rl/qtable.ts) ──────────
interface RLPolicy { bot: string; seed: number; episodes: number; actions: string[]; q: Record<string, number[]>; }

class RLQTable {
  actions: readonly string[];
  values: Map<string, number[]>;
  constructor(actions: readonly string[]) { this.actions = actions; this.values = new Map(); }
  rowOf(state: string): number[] {
    let row = this.values.get(state);
    if (!row) { row = new Array(this.actions.length).fill(0); this.values.set(state, row); }
    return row;
  }
  get(state: string, action: string): number {
    const i = this.actions.indexOf(action);
    return i < 0 ? 0 : this.rowOf(state)[i];
  }
  set(state: string, action: string, value: number): void {
    const i = this.actions.indexOf(action);
    if (i < 0) return;
    this.rowOf(state)[i] = value;
  }
  maxValue(state: string): number {
    if (!this.values.has(state)) return 0;
    return Math.max(...this.rowOf(state));
  }
  greedy(state: string, allowed: readonly string[]): string | null {
    if (!this.values.has(state)) return null;
    const row = this.rowOf(state);
    let best: string | null = null, bestValue = -Infinity;
    for (const a of this.actions) {
      if (!allowed.includes(a)) continue;
      const v = row[this.actions.indexOf(a)];
      if (v > bestValue) { best = a; bestValue = v; }
    }
    return bestValue === 0 ? null : best;
  }
  get size(): number { return this.values.size; }
  toPolicy(meta: { bot: string; seed: number; episodes: number }): RLPolicy {
    const q: Record<string, number[]> = {};
    for (const state of [...this.values.keys()].sort()) q[state] = [...this.rowOf(state)];
    return { ...meta, actions: [...this.actions], q };
  }
  static fromPolicy(policy: RLPolicy): RLQTable {
    const table = new RLQTable(policy.actions);
    for (const [state, row] of Object.entries(policy.q)) {
      if (row.length !== policy.actions.length) {
        throw new Error(`Politique « ${policy.bot} » corrompue : ${row.length} valeurs pour ${policy.actions.length} actions.`);
      }
      table.values.set(state, [...row]);
    }
    return table;
  }
}

// ── Trousse de récompenses (rl/rewardKit.ts) ───────────────────────
const RL_BASE_REWARDS = { death: -100, kill: 100, inDanger: -8, idle: -0.2 };
function rlPlayerById(state: GameState, id: string) { return state.players.find((p) => p.id === id); }
function rlMapCentre(state: GameState): Position { return { x: Math.floor(state.map.width / 2), y: Math.floor(state.map.height / 2) }; }
function rlTerminal(before: GameState, after: GameState, selfId: string, rewards = RL_BASE_REWARDS): number | null {
  const sb = rlPlayerById(before, selfId), sa = rlPlayerById(after, selfId);
  if (!sb || !sa) return 0;
  if (sb.alive && !sa.alive) return rewards.death;
  const tb = rlFindTarget(before, selfId);
  if (tb) { const ta = rlPlayerById(after, tb.id); if (ta && !ta.alive) return rewards.kill; }
  return null;
}
function rlDanger(after: GameState, selfId: string, penalty = RL_BASE_REWARDS.inDanger): number {
  const self = rlPlayerById(after, selfId);
  if (!self || !self.alive) return 0;
  return rlIsInBlastRange(after, self.position) ? penalty : 0;
}
function rlPursuit(before: GameState, after: GameState, selfId: string, closer: number, farther: number): number {
  const sb = rlPlayerById(before, selfId), sa = rlPlayerById(after, selfId), tb = rlFindTarget(before, selfId);
  if (!sb || !sa || !tb) return 0;
  const was = manhattan(sb.position, tb.position), now = manhattan(sa.position, tb.position);
  if (now < was) return closer;
  if (now > was) return farther;
  return 0;
}
function rlContact(before: GameState, after: GameState, selfId: string, bonus: number): number {
  const sb = rlPlayerById(before, selfId), sa = rlPlayerById(after, selfId), tb = rlFindTarget(before, selfId);
  if (!sb || !sa || !tb) return 0;
  const was = manhattan(sb.position, tb.position), now = manhattan(sa.position, tb.position);
  return now === 1 && was > 1 ? bonus : 0;
}
function rlIsMove(a: string): boolean { return a !== 'bomb' && a !== 'wait'; }
function rlIsAligned(a: Position, b: Position): boolean { return a.x === b.x || a.y === b.y; }

// ── Les 6 barèmes (RLxxxBot.ts) ────────────────────────────────────
const RL_BOMBER_REWARDS = { death: -100, kill: 100, usefulBomb: 15, uselessBomb: -3, inDanger: -8, closer: 1, farther: -1, idle: -0.2 };
function rlBomberReward(before: GameState, after: GameState, selfId: string, action: string): number {
  const sb = rlPlayerById(before, selfId), sa = rlPlayerById(after, selfId);
  if (!sb || !sa) return 0;
  if (sb.alive && !sa.alive) return RL_BOMBER_REWARDS.death;
  const tb = rlFindTarget(before, selfId);
  let reward = 0;
  if (tb) { const ta = rlPlayerById(after, tb.id); if (ta && !ta.alive) return RL_BOMBER_REWARDS.kill; }
  if (action === 'bomb') {
    const own = after.bombs.find((b) => b.ownerId === selfId && b.position.x === sb.position.x && b.position.y === sb.position.y);
    const covers = !!own && !!tb && isHitByExplosion(after.map, { id: own.id, position: own.position, range: own.range }, tb.position);
    reward += covers ? RL_BOMBER_REWARDS.usefulBomb : RL_BOMBER_REWARDS.uselessBomb;
  } else if (action === 'wait') {
    reward += RL_BOMBER_REWARDS.idle;
  } else if (tb) {
    const was = manhattan(sb.position, tb.position), now = manhattan(sa.position, tb.position);
    if (now < was) reward += RL_BOMBER_REWARDS.closer;
    else if (now > was) reward += RL_BOMBER_REWARDS.farther;
  }
  if (sa.alive && rlIsInBlastRange(after, sa.position)) reward += RL_BOMBER_REWARDS.inDanger;
  return reward;
}

const RL_GHOST_REWARDS = { death: -100, kill: 100, contact: 40, closer: 1, farther: -1.5, inDanger: -8, idle: -0.3 };
function rlGhostReward(before: GameState, after: GameState, selfId: string, action: string): number {
  const terminal = rlTerminal(before, after, selfId, RL_GHOST_REWARDS);
  if (terminal !== null) return terminal;
  let reward = rlContact(before, after, selfId, RL_GHOST_REWARDS.contact);
  reward += rlPursuit(before, after, selfId, RL_GHOST_REWARDS.closer, RL_GHOST_REWARDS.farther);
  if (action === 'wait') reward += RL_GHOST_REWARDS.idle;
  reward += rlDanger(after, selfId, RL_GHOST_REWARDS.inDanger);
  return reward;
}

const RL_TRACKER_REWARDS = { death: -100, kill: 100, contact: 50, closer: 1.5, closerBoosted: 3, farther: -2, inDanger: -8, idle: -1 };
function rlTrackerReward(before: GameState, after: GameState, selfId: string, action: string): number {
  const terminal = rlTerminal(before, after, selfId, RL_TRACKER_REWARDS);
  if (terminal !== null) return terminal;
  const self = rlPlayerById(before, selfId), target = rlFindTarget(before, selfId);
  const inBoost = !!(self && target) && manhattan(self.position, target.position) <= 4;
  let reward = rlContact(before, after, selfId, RL_TRACKER_REWARDS.contact);
  reward += rlPursuit(before, after, selfId,
    inBoost ? RL_TRACKER_REWARDS.closerBoosted : RL_TRACKER_REWARDS.closer, RL_TRACKER_REWARDS.farther);
  if (action === 'wait') reward += RL_TRACKER_REWARDS.idle;
  reward += rlDanger(after, selfId, RL_TRACKER_REWARDS.inDanger);
  return reward;
}

const RL_SPRINTER_REWARDS = { death: -100, kill: 100, contact: 60, closer: 2, farther: -2,
  momentum: 1.5, alignedCharge: 3, turn: -1.5, inDanger: -8, idle: -2 };
function rlSprinterReward(before: GameState, after: GameState, selfId: string, action: string): number {
  const terminal = rlTerminal(before, after, selfId, RL_SPRINTER_REWARDS);
  if (terminal !== null) return terminal;
  const self = rlPlayerById(before, selfId), target = rlFindTarget(before, selfId);
  let reward = rlContact(before, after, selfId, RL_SPRINTER_REWARDS.contact);
  reward += rlPursuit(before, after, selfId, RL_SPRINTER_REWARDS.closer, RL_SPRINTER_REWARDS.farther);
  if (action === 'wait') {
    reward += RL_SPRINTER_REWARDS.idle;
  } else if (rlIsMove(action) && self) {
    const sa = rlPlayerById(after, selfId);
    const moved = !!sa && (sa.position.x !== self.position.x || sa.position.y !== self.position.y);
    if (moved) {
      reward += action === self.direction ? RL_SPRINTER_REWARDS.momentum : RL_SPRINTER_REWARDS.turn;
      if (target && rlIsAligned(self.position, target.position)) reward += RL_SPRINTER_REWARDS.alignedCharge;
    } else {
      reward += RL_SPRINTER_REWARDS.turn;
    }
  }
  reward += rlDanger(after, selfId, RL_SPRINTER_REWARDS.inDanger);
  return reward;
}

const GARDIEN_POST_RADIUS = 2;
const RL_GARDIEN_REWARDS = { death: -100, kill: 40, onPost: 2, perCellAway: -1.5, interposed: 3, inDanger: -8, idle: 0 };
function rlGardienReward(before: GameState, after: GameState, selfId: string, action: string): number {
  const terminal = rlTerminal(before, after, selfId, RL_GARDIEN_REWARDS);
  if (terminal !== null) return terminal;
  const self = rlPlayerById(after, selfId);
  if (!self || !self.alive) return 0;
  const centre = rlMapCentre(after);
  const distPost = manhattan(self.position, centre);
  let reward = distPost <= GARDIEN_POST_RADIUS
    ? RL_GARDIEN_REWARDS.onPost
    : (distPost - GARDIEN_POST_RADIUS) * RL_GARDIEN_REWARDS.perCellAway;
  const intruder = rlFindTarget(after, selfId);
  if (intruder && distPost < manhattan(intruder.position, centre)) reward += RL_GARDIEN_REWARDS.interposed;
  if (action === 'wait') reward += RL_GARDIEN_REWARDS.idle;
  reward += rlDanger(after, selfId, RL_GARDIEN_REWARDS.inDanger);
  return reward;
}

const RL_SLIME_REWARDS = { death: -100, kill: 20, closer: 0.3, farther: -0.1, inDanger: -10, blocked: -0.5, idle: 0 };
function rlSlimeReward(before: GameState, after: GameState, selfId: string): number {
  const terminal = rlTerminal(before, after, selfId, RL_SLIME_REWARDS);
  if (terminal !== null) return terminal;
  const sb = rlPlayerById(before, selfId), sa = rlPlayerById(after, selfId);
  let reward = rlPursuit(before, after, selfId, RL_SLIME_REWARDS.closer, RL_SLIME_REWARDS.farther);
  if (sb && sa && sb.position.x === sa.position.x && sb.position.y === sa.position.y) reward += RL_SLIME_REWARDS.blocked;
  reward += rlDanger(after, selfId, RL_SLIME_REWARDS.inDanger);
  return reward;
}

// ── Scénarios d'entraînement (rl/scenarios.ts — 100 % déterministes) ─
function rlBuildMap(w: number, h: number, destructibles: Position[] = []): GameMap {
  const map = createEmptyMap(w, h);
  for (let x = 0; x < w; x++) { setTile(map.tiles, { x, y: 0 }, TileType.WALL); setTile(map.tiles, { x, y: h - 1 }, TileType.WALL); }
  for (let y = 0; y < h; y++) { setTile(map.tiles, { x: 0, y }, TileType.WALL); setTile(map.tiles, { x: w - 1, y }, TileType.WALL); }
  for (const p of destructibles) setTile(map.tiles, p, TileType.WALL_DESTRUCTIBLE);
  return map;
}
function rlPlayer(id: string, pos: Position) {
  return { id, position: pos, direction: 'right' as Direction, speed: 1, alive: true };
}
function rlBomberEpisode(index: number): { state: GameState; selfId: string } {
  const targets = [{ x: 3, y: 2 }, { x: 5, y: 2 }, { x: 1, y: 2 }, { x: 3, y: 1 }, { x: 3, y: 3 }, { x: 5, y: 3 }, { x: 1, y: 1 }, { x: 4, y: 2 }];
  const agents = [{ x: 1, y: 2 }, { x: 1, y: 1 }, { x: 5, y: 2 }, { x: 3, y: 3 }, { x: 3, y: 1 }, { x: 1, y: 3 }, { x: 5, y: 1 }, { x: 2, y: 2 }];
  const agentAt = agents[index % agents.length];
  let targetAt = targets[(index * 3 + 1) % targets.length];
  if (agentAt.x === targetAt.x && agentAt.y === targetAt.y) targetAt = { x: 4, y: 2 };
  const map = rlBuildMap(7, 5, index % 3 === 0 ? [{ x: 2, y: 3 }] : []);
  return { state: RC.createInitialState(map, [rlPlayer(RL_AGENT_ID, agentAt), rlPlayer(RL_TARGET_ID, targetAt)]), selfId: RL_AGENT_ID };
}
function rlBombAt(pos: Position, timer: number): Bomb {
  return { id: `seed-${pos.x}-${pos.y}`, ownerId: RL_TARGET_ID, position: pos, range: 3, timer };
}
function rlPursuitEpisode(index: number): { state: GameState; selfId: string } {
  const agents = [{ x: 1, y: 1 }, { x: 5, y: 3 }, { x: 1, y: 3 }, { x: 7, y: 1 }, { x: 3, y: 2 }, { x: 7, y: 3 }, { x: 5, y: 1 }, { x: 1, y: 2 }];
  const targets = [{ x: 7, y: 3 }, { x: 1, y: 1 }, { x: 7, y: 2 }, { x: 1, y: 3 }, { x: 7, y: 1 }, { x: 1, y: 2 }, { x: 3, y: 3 }, { x: 5, y: 2 }];
  const agentAt = agents[index % agents.length];
  let targetAt = targets[(index * 5 + 2) % targets.length];
  if (agentAt.x === targetAt.x && agentAt.y === targetAt.y) targetAt = { x: 4, y: 2 };
  const map = rlBuildMap(9, 5, index % 4 === 0 ? [{ x: 4, y: 1 }, { x: 4, y: 3 }] : []);
  const state = RC.createInitialState(map, [rlPlayer(RL_AGENT_ID, agentAt), rlPlayer(RL_TARGET_ID, targetAt)]);
  if (index % 2 === 1) {
    return { state: { ...state, bombs: [rlBombAt({ x: Math.max(1, targetAt.x - 1), y: targetAt.y }, 1 + (index % 3))] }, selfId: RL_AGENT_ID };
  }
  return { state, selfId: RL_AGENT_ID };
}
function rlGuardianEpisode(index: number): { state: GameState; selfId: string } {
  const map = rlBuildMap(9, 5, index % 3 === 0 ? [{ x: 6, y: 2 }] : []);
  const posts = [{ x: 4, y: 2 }, { x: 4, y: 1 }, { x: 3, y: 2 }, { x: 5, y: 2 }, { x: 4, y: 3 }];
  const intruders = [{ x: 1, y: 2 }, { x: 7, y: 2 }, { x: 1, y: 1 }, { x: 7, y: 3 }, { x: 1, y: 3 }];
  const post = posts[index % posts.length];
  const intruder = intruders[(index * 3 + 1) % intruders.length];
  const state = RC.createInitialState(map, [rlPlayer(RL_AGENT_ID, post), rlPlayer(RL_TARGET_ID, intruder)]);
  if (index % 2 === 1) {
    return { state: { ...state, bombs: [rlBombAt({ x: intruder.x, y: intruder.y === 2 ? 1 : 2 }, 2)] }, selfId: RL_AGENT_ID };
  }
  return { state, selfId: RL_AGENT_ID };
}

// ── Les 6 définitions (RLxxxBot.ts) + plan (rl/trainingPlan.ts) ───
interface RLDef {
  actions: readonly string[];
  reward: (before: GameState, after: GameState, selfId: string, action: string) => number;
  episodes: number;
  makeEpisode: (index: number) => { state: GameState; selfId: string };
}
const RL_DEFS: Record<RLBotKey, RLDef> = {
  rlBomber: { actions: RL_ACTIONS, reward: rlBomberReward, episodes: 4000, makeEpisode: rlBomberEpisode },
  rlGhost: { actions: ['up', 'right', 'down', 'left', 'wait'], reward: rlGhostReward, episodes: 2500, makeEpisode: rlPursuitEpisode },
  rlTracker: { actions: ['up', 'right', 'down', 'left', 'wait'], reward: rlTrackerReward, episodes: 2500, makeEpisode: rlPursuitEpisode },
  rlSprinter: { actions: ['up', 'right', 'down', 'left', 'wait'], reward: rlSprinterReward, episodes: 2500, makeEpisode: rlPursuitEpisode },
  rlGardien: { actions: ['up', 'right', 'down', 'left', 'wait'], reward: rlGardienReward, episodes: 2500, makeEpisode: rlGuardianEpisode },
  rlSlime: { actions: ['up', 'right', 'down', 'left'], reward: rlSlimeReward, episodes: 1500, makeEpisode: rlPursuitEpisode },
};
const RL_PLAN = (Object.keys(RL_DEFS) as RLBotKey[]).map((id) => ({ bot: id, def: RL_DEFS[id] }));

// ── Entraînement (rl/train.ts), version CHUNKÉE pour le navigateur ──
const RL_TRAIN = {
  running: false,
  policies: {} as Record<string, { policy: RLPolicy; table: RLQTable }>,
  curves: {} as Record<string, number[]>,
};

async function trainPolicyChunked(def: RLDef, botId: string, onProgress: (done: number, blockAvg: number) => void) {
  const actions = def.actions;
  const table = new RLQTable(actions);
  const ALPHA = 0.3, GAMMA = 0.9;
  let exploreCursor = 0, totalReturn = 0, blockSum = 0;
  for (let ep = 0; ep < def.episodes; ep++) {
    const { state: initial, selfId } = def.makeEpisode(ep);
    const progress = def.episodes <= 1 ? 1 : ep / (def.episodes - 1);
    const period = 1 + Math.floor(progress * actions.length * 4);
    let state = initial, epReturn = 0;
    for (let step = 0; step < RL_MAX_TICKS; step++) {
      const obs = rlEncodeObservation(state, selfId);
      if (obs === null || state.status !== 'playing') break;
      const explore = step % period === 0;
      const action = explore
        ? actions[exploreCursor++ % actions.length]
        : (table.greedy(obs, actions) ?? actions[exploreCursor++ % actions.length]);
      const before = state;
      const acted = action === 'wait' ? before
        : action === 'bomb' ? RC.placeBomb(before, selfId)
        : RC.movePlayer(before, selfId, action as Direction);
      const after = RC.tick(acted);
      const reward = def.reward(before, after, selfId, action);
      epReturn += reward;
      const nextObs = rlEncodeObservation(after, selfId);
      const terminal = nextObs === null || after.status !== 'playing';
      const bootstrap = terminal ? 0 : GAMMA * table.maxValue(nextObs);
      const current = table.get(obs, action);
      table.set(obs, action, current + ALPHA * (reward + bootstrap - current));
      state = after;
      if (terminal) break;
    }
    totalReturn += epReturn;
    blockSum += epReturn;
    if ((ep + 1) % 100 === 0) {
      onProgress(ep + 1, blockSum / 100);
      blockSum = 0;
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  const policy = table.toPolicy({ bot: botId, seed: RL_SEED, episodes: def.episodes });
  return { policy, states: table.size, averageReturn: def.episodes === 0 ? 0 : totalReturn / def.episodes };
}

const RL_COLORS: Record<RLBotKey, string> = {
  rlBomber: '#ef4444', rlGhost: '#0ea5e9', rlTracker: '#14b8a6',
  rlSprinter: '#f59e0b', rlGardien: '#6366f1', rlSlime: '#22c55e',
};
function rlSetProg(bot: RLBotKey, done: number, total: number, info?: string) {
  const el = document.getElementById(`rlp-${bot}`);
  if (!el) return;
  if (done < total) {
    el.innerHTML = `<span style="color:${RL_COLORS[bot]}">■</span> ${bot} · ${done}/${total} épisodes (${Math.round(done / total * 100)} %)`;
  } else {
    el.innerHTML = `<span style="color:${RL_COLORS[bot]}">■</span> <span style="color:#34d399">✓</span> ${bot} · ${info}`;
  }
}
function drawRlCurve() {
  const cv = document.getElementById('rlCurve') as HTMLCanvasElement | null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);
  let minV = 0, maxV = 0;
  for (const { bot } of RL_PLAN) {
    for (const v of RL_TRAIN.curves[bot] || []) { if (v < minV) minV = v; if (v > maxV) maxV = v; }
  }
  const pad = (maxV - minV) * 0.1 || 1;
  minV -= pad; maxV += pad;
  const yOf = (v: number) => H - ((v - minV) / (maxV - minV)) * H;
  if (minV < 0 && maxV > 0) {
    ctx.strokeStyle = '#4b5563'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(0, yOf(0)); ctx.lineTo(W, yOf(0)); ctx.stroke();
    ctx.setLineDash([]);
  }
  const smooth = (a: number[]) => {
    if (!a.length) return [];
    const out: number[] = [], N = 50;
    for (let i = 0; i < a.length; i++) {
      let s = 0, n = 0;
      for (let j = Math.max(0, i - N + 1); j <= i; j++) { s += a[j]; n++; }
      out.push(s / n);
    }
    return out;
  };
  for (const { bot } of RL_PLAN) {
    const data = smooth(RL_TRAIN.curves[bot] || []);
    if (!data.length) continue;
    ctx.strokeStyle = RL_COLORS[bot]; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < data.length; i++) {
      const x = 4 + (i / (data.length - 1 || 1)) * (W - 8);
      const y = yOf(data[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

async function trainAllRL() {
  if (RL_TRAIN.running) return;
  RL_TRAIN.running = true;
  const btn = document.getElementById('btnTrain') as HTMLButtonElement | null;
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Entraînement en cours…'; }
  RL_TRAIN.policies = {};
  for (const { bot, def } of RL_PLAN) {
    RL_TRAIN.curves[bot] = [];
    rlSetProg(bot, 0, def.episodes);
  }
  const t0 = performance.now();
  const total = RL_PLAN.reduce((n, { def }) => n + def.episodes, 0);
  log(`🧠 Entraînement RL démarré — ${total} épisodes déterministes (graine ${RL_SEED})`, 'ev');
  for (const { bot, def } of RL_PLAN) {
    const res = await trainPolicyChunked(def, bot, (done, blockAvg) => {
      RL_TRAIN.curves[bot].push(blockAvg);
      rlSetProg(bot, done, def.episodes);
      if (done % 100 === 0) drawRlCurve();
    });
    RL_TRAIN.policies[bot] = { policy: res.policy, table: RLQTable.fromPolicy(res.policy) };
    rlSetProg(bot, def.episodes, def.episodes, `${res.states} états · R̄ ${res.averageReturn.toFixed(2)}`);
    log(`🧠 ${bot} : ${def.episodes} épisodes · ${res.states} états · R̄ ${res.averageReturn.toFixed(2)}`, 'ok');
  }
  drawRlCurve();
  if (btn) { btn.disabled = false; btn.textContent = '🧠 Réentraîner les 6 bots'; }
  RL_TRAIN.running = false;
  log(`✅ Les 6 politiques RL sont figées — les bots RL sont opérationnels (${((performance.now() - t0) / 1000).toFixed(1)} s)`, 'ok');
  render();
}

// ── Décision en partie (rl/agent.ts — politique figée) ────────────
function rlFallback(state: GameState, selfId: string, allowed: readonly string[]): string {
  const self = state.players.find((p) => p.id === selfId);
  if (!self || !self.alive) return 'wait';
  const moves = RL_DIRS4.filter((d) => allowed.includes(d) && canMoveTo(state, selfId, rlNeighbour(self.position, d)));
  if (rlIsInBlastRange(state, self.position)) {
    const escape = moves.find((d) => !rlIsInBlastRange(state, rlNeighbour(self.position, d)));
    if (escape) return escape;
    if (moves.length > 0 && state.bombs.length > 0) {
      let best = moves[0], bestD = -1;
      for (const d of moves) {
        const cell = rlNeighbour(self.position, d);
        const dist = Math.min(...state.bombs.map((b) => manhattan(cell, b.position)));
        if (dist > bestD) { best = d; bestD = dist; }
      }
      return best;
    }
    return allowed.includes('wait') ? 'wait' : (moves[0] || 'wait');
  }
  const target = rlFindTarget(state, selfId);
  if (target) {
    const safe = moves.filter((d) => !rlIsInBlastRange(state, rlNeighbour(self.position, d)));
    let best: string | null = null, bestD = manhattan(self.position, target.position);
    for (const d of safe) {
      const dist = manhattan(rlNeighbour(self.position, d), target.position);
      if (dist < bestD) { best = d; bestD = dist; }
    }
    if (best) return best;
  }
  return allowed.includes('wait') ? 'wait' : (moves[0] || 'wait');
}
function rlDecide(bot: Bot, state: GameState): string {
  const def = RL_DEFS[bot.id as RLBotKey];
  const stored = RL_TRAIN.policies[bot.id];
  const obs = rlEncodeObservation(state, bot.id);
  if (obs === null) return 'wait';
  if (!stored) return rlFallback(state, bot.id, def.actions);
  return stored.table.greedy(obs, def.actions) ?? rlFallback(state, bot.id, def.actions);
}
function demoStateForRL(botId: BotId): GameState {
  const bot = bots[botId];
  return {
    map: core.map,
    players: [
      { id: botId, position: bot.position, direction: 'right', speed: 1, alive: bot.alive },
      { id: 'player', position: playerPos(), direction: 'right', speed: 1, alive: core.players[0].alive },
    ],
    bombs: core.bombs.map((b) => ({ ...b, position: { x: b.position.x, y: b.position.y } })),
    explosions: [],
    status: core.status,
  };
}
function stepRLBot(bot: Bot) {
  if (!RL_TRAIN.policies[bot.id]) { bot.lastAction = '—'; return; }
  const state = demoStateForRL(bot.id);
  const action = rlDecide(bot, state);
  bot.lastAction = action;
  if (action === 'wait') return;
  if (action === 'bomb') {
    if (state.bombs.some((b) => b.position.x === bot.position.x && b.position.y === bot.position.y)) return;
    core = addBotBomb(core, bot.id, bot.position, 3);
    log(`💣 ${botName(bot.id)} pose une bombe RL (portée 3, règles Core)`, 'ev');
    return;
  }
  const next = movePlayer(state, bot.id, action as Direction);
  const moved = next.players.find((p) => p.id === bot.id);
  if (moved && (moved.position.x !== bot.position.x || moved.position.y !== bot.position.y)) {
    bot.position = { x: moved.position.x, y: moved.position.y };
  }
}

// ══════════════════════════════════════════════════════════════════
// BOMBES + EXPLOSIONS — vrai tick() du Core
// ══════════════════════════════════════════════════════════════════
function isWallBreaker(ownerId: string): boolean {
  // Mécanique de démonstration : les bombes du joueur et des Bombers
  // cassent le premier mur WALL touché (absente du Core). Les bombes RL
  // obéissent aux règles Core pures.
  return ownerId === 'player' || ownerId === 'bomber' || ownerId === 'bomberA';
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
    if ((def.id === 'gardien' || def.id === 'gardienA') && bot.guardian) {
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
    case 'ghostA': stepGhostA(bot); break;
    case 'slimeA': stepSlimeA(bot); break;
    case 'gardienA': stepGardienA(bot); break;
    case 'bomberA': stepBomberA(bot); break;
    case 'sprinterA': stepSprinterA(bot); break;
    case 'trackerA': stepTrackerA(bot); break;
    default: stepRLBot(bot); break;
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

  // Debug : profil du joueur (1 échantillon / tick, mémoire dédiée).
  debugObs = observePlayer(debugMem, core.players[0].alive ? playerPos() : null, playerPos());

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

  // Infobar : tick, position, statut, profil du joueur (observation debug).
  setText('tickD', String(tickNum));
  setText('posD', p.alive ? `(${p.position.x},${p.position.y})` : '☠️ mort');
  setText('statusD', core.status);
  const o = debugObs;
  const DIR_FR: Record<Direction, string> = { up: '↑', down: '↓', left: '←', right: '→' };
  setText('profD', o
    ? (o.camping ? 'campé'
      : o.speed > 0
        ? `vit ${o.speed.toFixed(2)} ${o.dominantDirection ? DIR_FR[o.dominantDirection] : ''}${o.predictable ? ' · prévisible' : ''}`
        : 'immobile')
    : '—');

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
  const rlLine = (bt: Bot) =>
    bt.alive
      ? `${at(bt)} · ${bt.lastAction || '—'}${RL_TRAIN.policies[bt.id] ? '' : ' · ⏳ à entraîner'}`
      : dead;

  const states: Record<BotId, string> = {
    ghost: b.ghost.alive ? at(b.ghost) : dead,
    slime: b.slime.alive ? `${at(b.slime)} · ${arrow(b.slime.slime?.direction)}` : dead,
    gardien: b.gardien.alive ? `${at(b.gardien)} · ${shield(b.gardien.guardian!)}` : dead,
    bomber: b.bomber.alive ? `${at(b.bomber)} · ${b.bomber.bomber?.mode ?? '—'}` : dead,
    sprinter: b.sprinter.alive ? `${at(b.sprinter)} · ${b.sprinter.sprinter?.mode ?? '—'}${stun(b.sprinter)}` : dead,
    tracker: b.tracker.alive
      ? `${at(b.tracker)} · vit ${manhattan(b.tracker.position, playerPos()) <= 4 ? 1.5 : TRACKER_SPEED_NORMAL}`
      : dead,
    ghostA: b.ghostA.alive
      ? `${at(b.ghostA)}${b.ghostA.brain?.blockedTicks ? ` · glouton bloqué ${b.ghostA.brain.blockedTicks}/5` : ''}`
      : dead,
    slimeA: b.slimeA.alive
      ? `${at(b.slimeA)} · ${arrow(b.slimeA.slime?.direction)}${manhattan(b.slimeA.position, playerPos()) <= AGGRO_RANGE ? ' (aggro)' : ' (errance)'}`
      : dead,
    gardienA: b.gardienA.alive
      ? `${at(b.gardienA)} · ${shield(b.gardienA.guardian!)} · ${b.gardienA.lastState || '—'}`
      : dead,
    bomberA: b.bomberA.alive
      ? `${at(b.bomberA)} · ${b.bomberA.bomber?.mode ?? '—'} · ${b.bomberA.brain && b.bomberA.brain.time < RAMP_SECONDS ? 'prudent' : 'agressif'} (${b.bomberA.brain ? Math.floor(b.bomberA.brain.time) : 0}s)`
      : dead,
    sprinterA: b.sprinterA.alive
      ? `${at(b.sprinterA)} · ${b.sprinterA.sprinter?.mode ?? '—'}${stun(b.sprinterA)}${b.sprinterA.brain?.alignedTicks ? ` · aligné ${b.sprinterA.brain.alignedTicks}` : ''}`
      : dead,
    trackerA: b.trackerA.alive ? `${at(b.trackerA)} · vit ${b.trackerA.lastSpeed ?? TRACKER_SPEED_NORMAL}` : dead,
    rlGhost: rlLine(b.rlGhost),
    rlSlime: rlLine(b.rlSlime),
    rlGardien: rlLine(b.rlGardien),
    rlBomber: rlLine(b.rlBomber),
    rlSprinter: rlLine(b.rlSprinter),
    rlTracker: rlLine(b.rlTracker),
  };
  for (const def of BOT_DEFS) {
    const el = document.getElementById(`state-${def.id}`);
    if (el) el.textContent = states[def.id];
  }
}

// Case libre garantie (FLOOR/SPAWN) : spirale déterministe vers la case
// libre la plus proche de la position préférée — les 4 cartes n'ont pas
// les mêmes murs/déstructibles.
function initSpot(tiles: TileType[][], w: number, h: number, x: number, y: number): Position {
  const free = (xx: number, yy: number) =>
    xx > 0 && xx < w - 1 && yy > 0 && yy < h - 1
    && (tiles[yy][xx] === TileType.FLOOR || tiles[yy][xx] === TileType.SPAWN);
  if (free(x, y)) return { x, y };
  for (let r = 1; r < Math.max(w, h); r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (free(x + dx, y + dy)) return { x: x + dx, y: y + dy };
      }
    }
  }
  return { x, y };
}

// ══════════════════════════════════════════════════════════════════
// INIT
// ══════════════════════════════════════════════════════════════════
function init() {
  const sel = document.getElementById('mapSel');
  const mapType = (sel ? (sel as HTMLSelectElement).value : 'main') as MapType;
  const map = buildMap(mapType);
  const w = map.width, h = map.height;
  const brain = (): AdaptiveBrain => ({
    player: createAdaptiveMemory(),
    blockedTicks: 0,
    time: 0,
    alignedTicks: 0,
    lastWallDir: null,
  });
  const guardian = createGuardian(1, Math.floor(h / 2));
  guardian.direction = { dx: 1, dy: 0 };
  const guardianA = createGuardian(w - 2, 3);
  guardianA.direction = { dx: -1, dy: 0 };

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
  debugMem = createAdaptiveMemory();
  debugObs = null;
  for (const k of Object.keys(sprinterStun)) delete sprinterStun[k];

  bots = {
    ghost: { id: 'ghost', position: { x: 1, y: 1 }, hp: GHOST_STATS.hp, alive: true, mv: 0 },
    slime: { id: 'slime', position: { x: 1, y: h - 2 }, hp: 1, alive: true, mv: 0, slime: createSlime(1, h - 2) },
    gardien: { id: 'gardien', position: { x: 1, y: Math.floor(h / 2) }, hp: ENEMY_CONFIGS.gardien.health, alive: true, mv: 0, guardian },
    bomber: { id: 'bomber', position: { x: w - 2, y: h - 2 }, hp: BOMBER_STATS.hp, alive: true, mv: 0, bomber: makeBomber('bomber', { x: w - 2, y: h - 2 }) },
    sprinter: { id: 'sprinter', position: { x: w - 2, y: Math.floor(h / 2) }, hp: SPRINTER_STATS.hp, alive: true, mv: 0, sprinter: makeSprinter('sprinter', { x: w - 2, y: Math.floor(h / 2) }) },
    tracker: { id: 'tracker', position: { x: w - 2, y: 1 }, hp: TRACKER_STATS.hp, alive: true, mv: 0 },
    ghostA: { id: 'ghostA', position: { x: 1, y: 3 }, hp: GHOST_STATS.hp, alive: true, mv: 0, brain: brain() },
    slimeA: { id: 'slimeA', position: { x: 1, y: h - 3 }, hp: 1, alive: true, mv: 0, slime: createSlime(1, h - 3), brain: brain() },
    gardienA: { id: 'gardienA', position: { x: w - 2, y: 3 }, hp: ENEMY_CONFIGS.gardien.health, alive: true, mv: 0, guardian: guardianA, brain: brain(), lastState: '' },
    bomberA: { id: 'bomberA', position: { x: w - 2, y: h - 3 }, hp: BOMBER_STATS.hp, alive: true, mv: 0, bomber: makeBomber('bomberA', { x: w - 2, y: h - 3 }), brain: brain() },
    sprinterA: { id: 'sprinterA', position: { x: w - 3, y: 1 }, hp: SPRINTER_STATS.hp, alive: true, mv: 0, sprinter: makeSprinter('sprinterA', { x: w - 3, y: 1 }), brain: brain() },
    trackerA: { id: 'trackerA', position: { x: w - 3, y: h - 2 }, hp: TRACKER_STATS.hp, alive: true, mv: 0, lastSpeed: TRACKER_SPEED_NORMAL, brain: brain() },
    rlGhost: { id: 'rlGhost', position: initSpot(map.tiles, w, h, 2, 2), hp: 1, alive: true, mv: 0, lastAction: '—' },
    rlSlime: { id: 'rlSlime', position: initSpot(map.tiles, w, h, 2, 7), hp: 1, alive: true, mv: 0, lastAction: '—' },
    rlGardien: { id: 'rlGardien', position: initSpot(map.tiles, w, h, 4, 4), hp: 1, alive: true, mv: 0, lastAction: '—' },
    rlBomber: { id: 'rlBomber', position: initSpot(map.tiles, w, h, 3, 3), hp: 1, alive: true, mv: 0, lastAction: '—' },
    rlSprinter: { id: 'rlSprinter', position: initSpot(map.tiles, w, h, 6, 4), hp: 1, alive: true, mv: 0, lastAction: '—' },
    rlTracker: { id: 'rlTracker', position: initSpot(map.tiles, w, h, 4, 7), hp: 1, alive: true, mv: 0, lastAction: '—' },
  };

  const logBox = document.getElementById('log');
  if (logBox) {
    logBox.innerHTML = `<div class="l ok">[ Partie démarrée — carte « ${mapType} » — stratégies réelles (src/bots/strategies) + vrai Core (src/core) + adaptatifs v2 + RL ]</div>`;
  }
  log('🧠 Adaptatifs v2 (feat/adaptive-enemies, M. Gomis) : fenêtre glissante de 12 positions · visée à lead ∝ vitesse mesurée (predictLead, plafond 6)', 'ok');
  log('🤖 6 bots RL (feat/rl-bots, Y. El Alaoui) : cliquez « Entraîner les 6 bots » (≈15 500 épisodes déterministes) pour figer leurs politiques', 'ev');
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
  adaptatif: 'Adaptatifs v2 (feat/adaptive-enemies — M. Gomis)',
  rl: 'RL — Q-learning (feat/rl-bots — Y. El Alaoui)',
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
  bind('btnTrain', () => { void trainAllRL(); });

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

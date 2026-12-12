import type { Direction } from '../../types/Direction';
import type { GameState } from '../../types/GameState';
import type { GameMap } from '../../types/Map';
import type { Player } from '../../types/Player';
import type { BotEntity } from '../../types/BotStrategy';
import { advanceTime, movePlayer, placeBomb, tick } from '../core/actions';
import { ADVANCE_TIME_MS } from '../objects/config';
import { createInitialState, type InitialStateOptions } from '../core/state';
import { createEnemyMemory, stepEnemies } from '../bots/driver';

/** Durée d'un tick de jeu par défaut, en millisecondes. */
export const DEFAULT_TICK_MS = 1000;

export type StateListener = (state: GameState) => void;
export type GameOverListener = (winnerId: string | null, state: GameState) => void;
export type PauseListener = (paused: boolean) => void;

export interface GameControllerOptions {
  /**
   * Délai minimal, en millisecondes, entre deux pas acceptés d'un même joueur, à
   * vitesse 1 : il est divisé par `player.speed` (absente ou ≤ 0 : 1).
   * Un pas demandé trop tôt n'est pas perdu : le dernier est appliqué dès la fin du
   * délai, et remplace ceux demandés avant lui. 0 (défaut) : aucun délai.
   */
  moveDelayMs?: number;
  /** Horloge en millisecondes (`Date.now` par défaut), injectable pour les tests. */
  now?: () => number;
  tickMs?: number;
  /** Ennemis présents au départ (aucun par défaut). */
  enemies?: BotEntity[];
  /**
   * Règles optionnelles de la partie (mort subite, contenu des caisses,
   * statistiques), passées telles quelles à `createInitialState`. Aucune par défaut.
   */
  rules?: InitialStateOptions;
}

/**
 * Seul pont entre Svelte, Phaser et le Game Core.
 *
 * - Il détient le GameState courant et ne le modifie qu'en appelant les
 *   actions du Core : il ne décide jamais d'une règle lui-même.
 * - Phaser et Svelte lui signalent des intentions (movePlayer, placeBomb)
 *   et s'abonnent aux nouveaux états via subscribe().
 * - subscribe() respecte le contrat de store Svelte (appel immédiat +
 *   fonction de désabonnement) : `$controller` fonctionne dans un composant
 *   sans que ce fichier importe Svelte.
 * - pause()/resume()/togglePause() figent la partie ; subscribePause() publie
 *   l'état de pause (même contrat de store : appel immédiat avec la valeur
 *   courante, puis à chaque changement).
 */
export class GameController {
  private state: GameState;
  private readonly tickMs: number;
  private readonly moveDelayMs: number;
  private readonly now: () => number;
  private readonly lastMoveAt = new Map<string, number>();
  // Mémoire des ennemis (trajectoires, cooldowns), propre à cette partie.
  private readonly enemyMemory = createEnemyMemory();
  // Dernier pas demandé trop tôt, par joueur, et la minuterie qui l'appliquera.
  private readonly pendingMoves = new Map<string, Direction>();
  private readonly pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private timer: ReturnType<typeof setInterval> | null = null;
  // Temps fin (invincibilité), au pas ADVANCE_TIME_MS, en parallèle du tick.
  private timeTimer: ReturnType<typeof setInterval> | null = null;
  private readonly stateListeners = new Set<StateListener>();
  private readonly gameOverListeners = new Set<GameOverListener>();
  private gameOverNotified = false;
  private paused = false;
  // La boucle tournait (ou start() a été demandé) au moment de la pause : resume() la relance.
  private resumeLoop = false;
  private readonly pauseListeners = new Set<PauseListener>();

  constructor(map: GameMap, players: Player[], options: GameControllerOptions = {}) {
    this.state = createInitialState(map, players, options.enemies ?? [], options.rules);
    this.tickMs = options.tickMs ?? DEFAULT_TICK_MS;
    this.moveDelayMs = options.moveDelayMs ?? 0;
    this.now = options.now ?? Date.now;
  }

  getState(): GameState {
    return this.state;
  }

  isRunning(): boolean {
    return this.timer !== null;
  }

  subscribe(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.state);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  isPaused(): boolean {
    return this.paused;
  }

  /** Abonnement à l'état de pause : appel immédiat, puis à chaque changement. */
  subscribePause(listener: PauseListener): () => void {
    this.pauseListeners.add(listener);
    listener(this.paused);
    return () => {
      this.pauseListeners.delete(listener);
    };
  }

  /**
   * Fige la partie : boucle des ticks et temps fin arrêtés, intentions ignorées,
   * pas en attente annulés. Sans effet si déjà en pause ou si la partie est finie.
   */
  pause(): void {
    if (this.paused || this.state.status !== 'playing') {
      return;
    }
    this.resumeLoop = this.isRunning();
    this.stop();
    this.cancelAllPendingMoves();
    this.setPaused(true);
  }

  /** Relance la partie là où elle en était, sans rattraper le temps passé en pause. */
  resume(): void {
    if (!this.paused) {
      return;
    }
    this.setPaused(false);
    if (this.resumeLoop) {
      this.resumeLoop = false;
      this.start();
    }
  }

  togglePause(): void {
    if (this.paused) {
      this.resume();
    } else {
      this.pause();
    }
  }

  private setPaused(paused: boolean): void {
    this.paused = paused;
    for (const listener of [...this.pauseListeners]) {
      listener(paused);
    }
  }

  onGameOver(listener: GameOverListener): () => void {
    this.gameOverListeners.add(listener);
    return () => {
      this.gameOverListeners.delete(listener);
    };
  }

  /**
   * Lance la boucle de jeu : un tick du Core toutes les `tickMs`, et
   * `advanceTime` toutes les `ADVANCE_TIME_MS` (temps fin, invincibilité).
   */
  start(): void {
    if (this.paused) {
      // Démarrage demandé pendant la pause : il aura lieu à la reprise.
      this.resumeLoop = true;
      return;
    }
    if (this.timer !== null || this.state.status !== 'playing') {
      return;
    }
    this.timer = setInterval(() => this.step(), this.tickMs);
    this.timeTimer = setInterval(
      () => this.apply(advanceTime(this.state, ADVANCE_TIME_MS)),
      ADVANCE_TIME_MS,
    );
  }

  /** Met la boucle en pause ; l'état est conservé. */
  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.timeTimer !== null) {
      clearInterval(this.timeTimer);
      this.timeTimer = null;
    }
  }

  /** Arrête la boucle et libère tous les abonnés (démontage de <BomberGame/>). */
  destroy(): void {
    this.stop();
    this.cancelAllPendingMoves();
    this.stateListeners.clear();
    this.gameOverListeners.clear();
    this.pauseListeners.clear();
  }

  /** Avance la partie d'un tick. Appelé par la boucle, exposé pour les tests. */
  step(): void {
    // Le Core avance (bombes, explosions), puis chaque ennemi vivant agit via sa stratégie.
    // `dt` : la vraie durée d'un tick, sinon le pilote compte 16 ms par tick
    // et les délais des ennemis orchestrés (Sprinter sonné…) s'éternisent.
    this.apply(stepEnemies(tick(this.state), { memory: this.enemyMemory, dt: this.tickMs }));
  }

  // --- Intentions (Phaser input, bots) ---

  movePlayer(playerId: string, direction: Direction): void {
    if (this.paused) {
      return;
    }
    const waitMs = this.moveWaitMs(playerId);
    if (waitMs > 0 || this.pendingMoves.has(playerId)) {
      // Trop tôt : on ne retient que la dernière direction demandée, qui remplace la
      // précédente. Le personnage s'arrête donc au plus un pas après les dernières touches.
      this.pendingMoves.set(playerId, direction);
      this.schedulePendingMove(playerId, waitMs);
      return;
    }

    this.tryMove(playerId, direction);
  }

  /** Temps restant avant que le joueur puisse refaire un pas (0 ou moins : tout de suite). */
  private moveWaitMs(playerId: string): number {
    const lastMoveAt = this.lastMoveAt.get(playerId);
    return lastMoveAt === undefined ? 0 : this.moveDelayFor(playerId) - (this.now() - lastMoveAt);
  }

  /** Délai entre deux pas du joueur : `moveDelayMs / speed` (vitesse absente ou ≤ 0 : 1). */
  private moveDelayFor(playerId: string): number {
    const speed = this.state.players.find((p) => p.id === playerId)?.speed;
    return this.moveDelayMs / (typeof speed === 'number' && speed > 0 ? speed : 1);
  }

  /** Demande le pas au Core ; seul un pas accepté relance le délai (un mur n'en coûte pas). */
  private tryMove(playerId: string, direction: Direction): void {
    const now = this.now();
    const before = this.state;
    this.apply(movePlayer(this.state, playerId, direction));
    if (this.state !== before) {
      this.lastMoveAt.set(playerId, now);
    }
  }

  private schedulePendingMove(playerId: string, waitMs: number): void {
    if (this.pendingTimers.has(playerId)) {
      return;
    }
    this.pendingTimers.set(
      playerId,
      setTimeout(() => this.applyPendingMove(playerId), Math.max(0, Math.ceil(waitMs))),
    );
  }

  private applyPendingMove(playerId: string): void {
    this.pendingTimers.delete(playerId);
    const direction = this.pendingMoves.get(playerId);
    if (direction === undefined) {
      return;
    }

    const waitMs = this.moveWaitMs(playerId);
    if (waitMs > 0) {
      // La minuterie s'est déclenchée un peu trop tôt : on attend le reste du délai.
      this.schedulePendingMove(playerId, waitMs);
      return;
    }

    this.pendingMoves.delete(playerId);
    this.tryMove(playerId, direction);
  }

  private cancelAllPendingMoves(): void {
    for (const playerId of [...this.pendingTimers.keys()]) {
      this.cancelPendingMove(playerId);
    }
  }

  private cancelPendingMove(playerId: string): void {
    clearTimeout(this.pendingTimers.get(playerId));
    this.pendingTimers.delete(playerId);
    this.pendingMoves.delete(playerId);
  }

  placeBomb(playerId: string): void {
    if (this.paused) {
      return;
    }
    this.apply(placeBomb(this.state, playerId));
  }

  private apply(next: GameState): void {
    // Les actions du Core renvoient le même objet quand rien ne change.
    if (next === this.state) {
      return;
    }
    this.state = next;
    // Copie figée : un abonné ajouté pendant l'émission reçoit déjà l'état via
    // subscribe() et ne doit pas être rappelé une seconde fois ici.
    for (const listener of [...this.stateListeners]) {
      listener(this.state);
    }
    if (this.state.status !== 'playing') {
      this.finish();
    }
  }

  private finish(): void {
    this.stop();
    if (this.gameOverNotified) {
      return;
    }
    this.gameOverNotified = true;
    // Le Core décide de la fin de partie (resolveGameRules) ; on se contente
    // d'en extraire le vainqueur pour l'affichage : le seul joueur encore en vie.
    const alive = this.state.players.filter((p) => p.alive);
    const winnerId = alive.length === 1 ? alive[0].id : null;
    for (const listener of [...this.gameOverListeners]) {
      listener(winnerId, this.state);
    }
  }
}

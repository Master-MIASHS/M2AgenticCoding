import type { Direction } from '../../types/Direction';
import type { GameState } from '../../types/GameState';
import type { GameMap } from '../../types/Map';
import type { Player } from '../../types/Player';
import type { BotEntity } from '../../types/BotStrategy';
import { movePlayer, placeBomb, tick } from '../core/actions';
import { createInitialState } from '../core/state';
import { createEnemyMemory, stepEnemies } from '../bots/driver';

/** Durée d'un tick de jeu par défaut, en millisecondes. */
export const DEFAULT_TICK_MS = 1000;

export type StateListener = (state: GameState) => void;
export type GameOverListener = (winnerId: string | null, state: GameState) => void;

export interface GameControllerOptions {
  /**
   * Délai minimal, en millisecondes, entre deux pas acceptés d'un même joueur.
   * Un pas demandé trop tôt n'est pas perdu : le dernier est appliqué dès la fin du
   * délai, et remplace ceux demandés avant lui. 0 (défaut) : aucun délai.
   */
  moveDelayMs?: number;
  /** Horloge en millisecondes (`Date.now` par défaut), injectable pour les tests. */
  now?: () => number;
  tickMs?: number;
  /** Ennemis présents au départ (aucun par défaut). */
  enemies?: BotEntity[];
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
  private readonly stateListeners = new Set<StateListener>();
  private readonly gameOverListeners = new Set<GameOverListener>();
  private gameOverNotified = false;

  constructor(map: GameMap, players: Player[], options: GameControllerOptions = {}) {
    this.state = createInitialState(map, players, options.enemies ?? []);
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

  onGameOver(listener: GameOverListener): () => void {
    this.gameOverListeners.add(listener);
    return () => {
      this.gameOverListeners.delete(listener);
    };
  }

  /** Lance la boucle de jeu (un tick du Core toutes les `tickMs`). */
  start(): void {
    if (this.timer !== null || this.state.status !== 'playing') {
      return;
    }
    this.timer = setInterval(() => this.step(), this.tickMs);
  }

  /** Met la boucle en pause ; l'état est conservé. */
  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Arrête la boucle et libère tous les abonnés (démontage de <BomberGame/>). */
  destroy(): void {
    this.stop();
    for (const playerId of [...this.pendingTimers.keys()]) {
      this.cancelPendingMove(playerId);
    }
    this.stateListeners.clear();
    this.gameOverListeners.clear();
  }

  /** Avance la partie d'un tick. Appelé par la boucle, exposé pour les tests. */
  step(): void {
    // Le Core avance (bombes, explosions), puis chaque ennemi vivant agit via sa stratégie.
    this.apply(stepEnemies(tick(this.state), { memory: this.enemyMemory }));
  }

  // --- Intentions (Phaser input, bots) ---

  movePlayer(playerId: string, direction: Direction): void {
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
    return lastMoveAt === undefined ? 0 : this.moveDelayMs - (this.now() - lastMoveAt);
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

  private cancelPendingMove(playerId: string): void {
    clearTimeout(this.pendingTimers.get(playerId));
    this.pendingTimers.delete(playerId);
    this.pendingMoves.delete(playerId);
  }

  placeBomb(playerId: string): void {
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

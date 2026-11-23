import type { Direction } from '../../types/Direction';
import type { GameState } from '../../types/GameState';
import type { GameMap } from '../../types/Map';
import type { Player } from '../../types/Player';
import type { BotEntity } from '../../types/BotStrategy';
import { movePlayer, placeBomb, tick } from '../core/actions';
import { createInitialState } from '../core/state';

/** Durée d'un tick de jeu par défaut, en millisecondes. */
const DEFAULT_TICK_MS = 1000;

export type StateListener = (state: GameState) => void;
export type GameOverListener = (winnerId: string | null, state: GameState) => void;

export interface GameControllerOptions {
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
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly stateListeners = new Set<StateListener>();
  private readonly gameOverListeners = new Set<GameOverListener>();
  private gameOverNotified = false;

  constructor(map: GameMap, players: Player[], options: GameControllerOptions = {}) {
    this.state = createInitialState(map, players, options.enemies ?? []);
    this.tickMs = options.tickMs ?? DEFAULT_TICK_MS;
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
    this.stateListeners.clear();
    this.gameOverListeners.clear();
  }

  /** Avance la partie d'un tick. Appelé par la boucle, exposé pour les tests. */
  step(): void {
    this.apply(tick(this.state));
  }

  // --- Intentions (Phaser input, bots) ---

  movePlayer(playerId: string, direction: Direction): void {
    this.apply(movePlayer(this.state, playerId, direction));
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

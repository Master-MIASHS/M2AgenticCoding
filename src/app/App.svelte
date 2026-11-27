<!-- Svelte/Application — bascule Home / Lobby / BomberGame / GameOver -->
<script lang="ts" module>
  /** Laisse voir l'explosion finale et entendre ses sons (explosion 1,3 s, mort 1,2 s, cf. #218) avant l'écran de fin. */
  export const GAME_OVER_DELAY_MS = 1500
</script>

<script lang="ts">
  import Home from './Home.svelte'
  import Lobby from './Lobby.svelte'
  import GameOver from './GameOver.svelte'
  import BomberGame from './BomberGame.svelte'
  import SoundControls from './SoundControls.svelte'
  import GameHistory from './GameHistory.svelte'
  import { createEnemies, createMapForLevel, createPlayers } from './gameSetup'
  import { recordGame } from './historyStore.svelte'
  import type { GameMap } from '../../types/Map'
  import type { Player } from '../../types/Player'
  import type { BotEntity } from '../../types/BotStrategy'
  import { onDestroy } from 'svelte'

  // Forme de l'objet émis par <Lobby onStart={...} /> : la changer implique de modifier Lobby.svelte.
  interface GameConfig {
    levelId: string
    playerCount: 1 | 2
  }

  type Screen = 'home' | 'lobby' | 'game' | 'gameover'

  let screen = $state<Screen>('home')
  let gameConfig = $state<GameConfig | null>(null)
  let winnerId = $state<string | null>(null)
  // raw : la carte et les joueurs partent tels quels au GameController, sans proxy Svelte.
  let game = $state.raw<{ map: GameMap; players: Player[]; enemies: BotEntity[] } | null>(null)
  let gameStartedAt = 0
  let pendingGameOver: ReturnType<typeof setTimeout> | undefined

  function cancelPendingGameOver(): void {
    clearTimeout(pendingGameOver)
    pendingGameOver = undefined
  }

  onDestroy(cancelPendingGameOver)

  function goHome(): void {
    cancelPendingGameOver()
    screen = 'home'
  }

  function goToLobby(): void {
    cancelPendingGameOver()
    screen = 'lobby'
  }

  function startGame(config: GameConfig): void {
    cancelPendingGameOver()
    gameConfig = config
    const map = createMapForLevel(config.levelId)
    game = {
      map,
      players: createPlayers(map, config.playerCount),
      enemies: createEnemies(map, config.playerCount),
    }
    gameStartedAt = Date.now()
    screen = 'game'
  }

  // Signature de onGameOver?: (winnerId: string | null) => void de <BomberGame>.
  function endGame(winner: string | null): void {
    winnerId = winner
    if (gameConfig && game) {
      recordGame({
        endedAt: new Date().toISOString(),
        levelId: gameConfig.levelId,
        playerCount: game.players.length,
        winnerId: winner,
        durationMs: Date.now() - gameStartedAt,
      })
    }
    // La partie reste affichée un instant (le Core l'a déjà terminée, plus rien ne bouge).
    cancelPendingGameOver()
    pendingGameOver = setTimeout(() => {
      pendingGameOver = undefined
      screen = 'gameover'
    }, GAME_OVER_DELAY_MS)
  }

  function replay(): void {
    if (gameConfig) startGame(gameConfig)
  }
</script>

<div class="sound-corner">
  <SoundControls />
</div>

{#if screen === 'home'}
  <Home onPlay={goToLobby} />
{:else if screen === 'lobby'}
  <main class="screen">
    <button class="btn btn--ghost" type="button" onclick={goHome}><span aria-hidden="true">←</span> Retour à l'accueil</button>
    <!-- Lobby a un thème clair : sans surface claire, ses titres disparaissent sur le fond sombre. -->
    <div class="lobby-surface">
      <Lobby onStart={startGame} />
    </div>
  </main>
{:else if screen === 'game' && game}
  <main class="screen">
    <button class="btn btn--ghost" type="button" onclick={goToLobby}><span aria-hidden="true">←</span> Quitter la partie</button>
    <BomberGame map={game.map} players={game.players} enemies={game.enemies} onGameOver={endGame} />
    <p class="controls-hint">
      {#if game.players.length === 1}
        Se déplacer : <kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> ou les flèches · Bombe : <kbd>Espace</kbd> ou <kbd>Entrée</kbd>
      {:else}
        <strong>p1</strong> : <kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> + <kbd>Espace</kbd>
        <span aria-hidden="true">·</span>
        <strong>p2</strong> : flèches + <kbd>Entrée</kbd>
      {/if}
    </p>
  </main>
{:else}
  <GameOver {winnerId} solo={game?.players.length === 1} onReplay={replay} onChangeLevel={goToLobby} onHome={goHome}>
    <GameHistory />
  </GameOver>
{/if}

<style>
  .sound-corner {
    position: fixed;
    top: 1rem;
    right: 1rem;
    z-index: 10;
  }

  .lobby-surface {
    position: relative;
    width: min(100%, 64rem);
    background: #f4f6fb;
    border-radius: var(--radius);
    box-shadow: var(--shadow-lg);
  }

  .controls-hint {
    position: relative;
    margin: 0;
    color: var(--color-text-dim);
    font-size: 0.9rem;
  }

  .controls-hint kbd {
    display: inline-block;
    min-width: 1.6em;
    margin: 0 0.1em;
    padding: 0.1em 0.4em;
    font: inherit;
    font-size: 0.8em;
    color: var(--color-text);
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 6px;
  }
</style>

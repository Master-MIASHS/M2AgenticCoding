<!-- Svelte/Application — bascule Home / Lobby / BomberGame / GameOver -->
<script lang="ts">
  import Home from './Home.svelte'
  import Lobby from './Lobby.svelte'
  import GameOver from './GameOver.svelte'
  import BomberGame from './BomberGame.svelte'
  import SoundControls from './SoundControls.svelte'
  import { createMapForLevel, createPlayers } from './gameSetup'
  import type { GameMap } from '../../types/Map'
  import type { Player } from '../../types/Player'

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
  let game = $state.raw<{ map: GameMap; players: Player[] } | null>(null)

  function goHome(): void {
    screen = 'home'
  }

  function goToLobby(): void {
    screen = 'lobby'
  }

  function startGame(config: GameConfig): void {
    gameConfig = config
    const map = createMapForLevel(config.levelId)
    game = { map, players: createPlayers(map, config.playerCount) }
    screen = 'game'
  }

  // Signature de onGameOver?: (winnerId: string | null) => void de <BomberGame>.
  function endGame(winner: string | null): void {
    winnerId = winner
    screen = 'gameover'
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
    <BomberGame map={game.map} players={game.players} onGameOver={endGame} />
  </main>
{:else}
  <GameOver {winnerId} onReplay={replay} onChangeLevel={goToLobby} onHome={goHome} />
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
</style>

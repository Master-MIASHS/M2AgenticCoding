<!-- Svelte/Application — bascule Home / Lobby / BomberGame -->
<script lang="ts">
  import Home from './Home.svelte'

  import Lobby from './Lobby.svelte'
  import { prepareGame, type GameConfig } from './levels'

  type Screen = 'home' | 'lobby' | 'game'

  let screen = $state<Screen>('home')
  let gameConfig = $state<GameConfig | null>(null)

  let preparedGame = $state<ReturnType<typeof prepareGame> | null>(null)

  function goHome(): void {
    screen = 'home'
  }

  function goToLobby(): void {
    screen = 'lobby'
  }

  function startGame(config: GameConfig): void {
    preparedGame = prepareGame(config)
    gameConfig = config
    screen = 'game'
  }

  // Compatible avec onGameOver?: (winnerId: string | null) => void de <BomberGame> ;
  // winnerId sera lu quand l'écran de victoire existera.
  function endGame(): void {
    screen = 'lobby'
  }
</script>

{#if screen === 'home'}
  <Home onPlay={goToLobby} />
{:else if screen === 'lobby'}
  <Lobby onStart={startGame} onBack={goHome} initialConfig={gameConfig ?? undefined} />
{:else}
  <!-- Le rendu Phaser pourra consommer preparedGame.map et preparedGame.players. -->
  <main class="screen">
    <span class="dev-badge">Placeholder — feat/hud-bombergame</span>
    <h1 class="dev-title">Partie en cours</h1>
    <p class="dev-note">Rendu fourni par le lot <code>feat/hud-bombergame</code>.</p>
    {#if preparedGame}
      <section class="panel" aria-label="Configuration de la partie">
        <h2>{preparedGame.level.name}</h2>
        <p>Carte : {preparedGame.map.width} × {preparedGame.map.height} cases</p>
        <p>Joueurs : {preparedGame.players.length}</p>
      </section>
    {/if}
    <button class="btn btn--secondary" type="button" onclick={() => endGame()}>Fin de partie</button>
  </main>
{/if}

<style>
  .dev-badge {
    text-transform: uppercase;
    letter-spacing: 0.15em;
    font-size: 0.7rem;
    color: var(--color-accent-2);
    border: 1px dashed rgba(255, 210, 63, 0.4);
    border-radius: 999px;
    padding: 0.3rem 0.9rem;
  }

  .dev-title {
    margin: 0;
    font-size: 2.5rem;
    font-weight: 800;
  }

  .dev-note {
    margin: 0;
    color: var(--color-text-dim);
  }

  .dev-note code {
    color: var(--color-accent-2);
  }

</style>

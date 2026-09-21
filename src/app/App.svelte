<!-- Svelte/Application — bascule Home / Lobby / BomberGame -->
<script lang="ts">
  import Home from './Home.svelte'

  // TEMP: en attente de la Phase 0 (types/) et du lot `feat/lobby`.
  // Forme provisoire de la config renvoyée par <Lobby onStart={...} />.
  // À remplacer par l'import du type partagé quand il sera figé.
  interface GameConfig {
    difficulty: 'easy' | 'medium' | 'hard'
    mapSize: { width: number; height: number }
    humanPlayers: number
    bots: number
  }

  // TEMP: config par défaut tant que <Lobby> n'est pas branché.
  const MOCK_CONFIG: GameConfig = {
    difficulty: 'medium',
    mapSize: { width: 13, height: 11 },
    humanPlayers: 1,
    bots: 3,
  }

  type Screen = 'home' | 'lobby' | 'game'

  let screen = $state<Screen>('home')
  let gameConfig = $state<GameConfig | null>(null)

  function goHome(): void {
    screen = 'home'
  }

  function goToLobby(): void {
    screen = 'lobby'
  }

  function startGame(config: GameConfig): void {
    gameConfig = config
    screen = 'game'
  }

  function endGame(): void {
    screen = 'lobby'
  }
</script>

{#if screen === 'home'}
  <Home onPlay={goToLobby} />
{:else if screen === 'lobby'}
  <!-- TODO(feat/lobby) : remplacer par <Lobby onStart={startGame} />. -->
  <main class="placeholder">
    <h1>Lobby</h1>
    <p>Écran fourni par le lot <code>feat/lobby</code>.</p>
    <button type="button" onclick={() => startGame(MOCK_CONFIG)}>Démarrer la partie</button>
    <button type="button" onclick={goHome}>Retour à l'accueil</button>
  </main>
{:else}
  <!-- TODO(feat/hud-bombergame) : remplacer par <BomberGame config={gameConfig} onGameOver={endGame} />. -->
  <main class="placeholder">
    <h1>Partie en cours</h1>
    <p>Rendu fourni par le lot <code>feat/hud-bombergame</code>.</p>
    <pre>{JSON.stringify(gameConfig, null, 2)}</pre>
    <button type="button" onclick={endGame}>Fin de partie</button>
  </main>
{/if}

<style>
  .placeholder {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.75rem;
    padding: 3rem 1rem;
    text-align: center;
  }
</style>

<!-- Svelte/Application — bascule Home / Lobby / BomberGame -->
<script lang="ts">
  import Home from './Home.svelte'
  import Lobby from './Lobby.svelte'
  import GameOver from './GameOver.svelte'

  // Forme de l'objet émis par <Lobby onStart={...} /> : la changer implique de modifier Lobby.svelte.
  interface GameConfig {
    levelId: string
    playerCount: 1 | 2
  }

  type Screen = 'home' | 'lobby' | 'game' | 'gameover'

  let screen = $state<Screen>('home')
  let gameConfig = $state<GameConfig | null>(null)
  let winnerId = $state<string | null>(null)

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

  // Signature de onGameOver?: (winnerId: string | null) => void de <BomberGame>.
  function endGame(winner: string | null): void {
    winnerId = winner
    screen = 'gameover'
  }

  function replay(): void {
    if (gameConfig) startGame(gameConfig)
  }
</script>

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
{:else if screen === 'game'}
  <!--
    TODO(feat/hud-bombergame) : remplacer par
    <BomberGame map={...} players={...} onGameOver={endGame} />.
    Contrat réel (retour Lot C) : map: { width, height } et
    players: { id, name, position, lives, alive }[] sont obligatoires — à
    dériver de gameConfig.levelId (résolution du niveau → carte) et
    gameConfig.playerCount (génération des entrées players) une fois les
    types Player/GameState figés côté Core/Rules.
  -->
  <main class="screen">
    <span class="dev-badge">Placeholder — feat/hud-bombergame</span>
    <h1 class="dev-title">Partie en cours</h1>
    <p class="dev-note">Rendu fourni par le lot <code>feat/hud-bombergame</code>.</p>
    <pre class="panel dev-config">{JSON.stringify(gameConfig, null, 2)}</pre>
    <div class="dev-actions">
      <button class="btn btn--secondary" type="button" onclick={() => endGame('p1')}>
        Fin de partie : victoire de p1
      </button>
      <button class="btn btn--secondary" type="button" onclick={() => endGame(null)}>
        Fin de partie : égalité
      </button>
    </div>
  </main>
{:else}
  <GameOver {winnerId} onReplay={replay} onChangeLevel={goToLobby} onHome={goHome} />
{/if}

<style>
  .lobby-surface {
    position: relative;
    width: min(100%, 64rem);
    background: #f4f6fb;
    border-radius: var(--radius);
    box-shadow: var(--shadow-lg);
  }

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

  .dev-actions {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6rem;
  }

  .dev-config {
    text-align: left;
    font-size: 0.85rem;
    color: var(--color-text-dim);
  }
</style>

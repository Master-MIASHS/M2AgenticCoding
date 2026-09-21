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

  // Signature alignée sur le contrat réel de <BomberGame> (retour Lot C, feat/hud-bombergame) :
  // onGameOver?: (winnerId: string | null) => void. winnerId n'est pas encore
  // exploité ici (pas d'écran de victoire) mais accepté pour matcher le contrat.
  function endGame(winnerId: string | null): void {
    screen = 'lobby'
  }
</script>

{#if screen === 'home'}
  <Home onPlay={goToLobby} />
{:else if screen === 'lobby'}
  <!-- TODO(feat/lobby) : remplacer par <Lobby onStart={startGame} />. -->
  <main class="screen">
    <span class="dev-badge">Placeholder — feat/lobby</span>
    <h1 class="dev-title">Lobby</h1>
    <p class="dev-note">Écran fourni par le lot <code>feat/lobby</code>.</p>
    <div class="dev-actions">
      <button class="btn btn--primary" type="button" onclick={() => startGame(MOCK_CONFIG)}>
        Démarrer la partie
      </button>
      <button class="btn btn--secondary" type="button" onclick={goHome}>Retour à l'accueil</button>
    </div>
  </main>
{:else}
  <!--
    TODO(feat/hud-bombergame) : remplacer par
    <BomberGame map={...} players={...} onGameOver={endGame} />.
    Contrat réel (retour Lot C) : map: { width, height } et
    players: { id, name, position, lives, alive }[] sont obligatoires — à
    dériver de gameConfig (mapSize, humanPlayers, bots) une fois les types
    Player/GameState figés côté Core/Rules.
  -->
  <main class="screen">
    <span class="dev-badge">Placeholder — feat/hud-bombergame</span>
    <h1 class="dev-title">Partie en cours</h1>
    <p class="dev-note">Rendu fourni par le lot <code>feat/hud-bombergame</code>.</p>
    <pre class="panel dev-config">{JSON.stringify(gameConfig, null, 2)}</pre>
    <button class="btn btn--secondary" type="button" onclick={() => endGame(null)}>Fin de partie</button>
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

  .dev-actions {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6rem;
    margin-top: 0.5rem;
  }

  .dev-config {
    text-align: left;
    font-size: 0.85rem;
    color: var(--color-text-dim);
  }
</style>

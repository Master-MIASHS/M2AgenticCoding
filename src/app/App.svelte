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
  import { createGame, type CreatedGame } from './gameSetup'
  import { findLevel, type GameConfig } from './levels'
  import { recordGame, type GameRecord } from './historyStore.svelte'
  import { playerReports, type PlayerReport } from './gameReport'
  import { playerLooksFor, preferences } from './preferences.svelte'
  import type { GameState } from '../../types/GameState'
  import { onDestroy } from 'svelte'

  type Screen = 'home' | 'lobby' | 'game' | 'gameover'

  let screen = $state<Screen>('home')
  let gameConfig = $state<GameConfig | null>(null)
  let winnerId = $state<string | null>(null)
  // Bilan par joueur de la dernière partie, lu dans le GameState final.
  let report = $state<PlayerReport[]>([])
  // raw : la carte et les joueurs partent tels quels au GameController, sans proxy Svelte.
  // `game.seed` : seed effectivement utilisée pour la carte, à afficher/partager.
  let game = $state.raw<CreatedGame | null>(null)
  let gameStartedAt = 0
  let pendingGameOver: ReturnType<typeof setTimeout> | undefined

  // Aide du mode Facile : les cases menacées par une bombe sur le point d'exploser s'allument.
  const showDangerZones = $derived(findLevel(gameConfig?.levelId ?? '')?.difficulty === 'Facile')

  // Apparence choisie à l'accueil pour p1 ; p2 prend l'autre.
  const playerLooks = $derived(playerLooksFor(game?.players.map((p) => p.id) ?? [], preferences.look))

  // Même condition que l'affichage de l'écran de partie ci-dessous.
  const inGame = $derived(screen === 'game' && game !== null)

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
    game = createGame(config)
    gameStartedAt = Date.now()
    screen = 'game'
  }

  // Signature de onGameOver?: (winnerId, state) => void de <BomberGame>.
  function endGame(winner: string | null, state?: GameState): void {
    winnerId = winner
    report = state ? playerReports(state) : []
    if (gameConfig && game) {
      const record: GameRecord = {
        endedAt: new Date().toISOString(),
        levelId: gameConfig.levelId,
        playerCount: game.players.length,
        winnerId: winner,
        durationMs: Date.now() - gameStartedAt,
        seed: game.seed,
        enemyMode: gameConfig.enemyMode ?? 'base',
      }
      // Bilan du joueur 1 (seul joueur en solo).
      const p1 = report[0]
      if (p1) {
        if (p1.deathCause) record.deathCause = p1.deathCause
        record.enemiesKilled = p1.enemiesKilled
        record.cratesDestroyed = p1.cratesDestroyed
        record.itemsPicked = p1.itemsPicked
      }
      recordGame(record)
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

<!-- En partie, les réglages du son passent dans la barre au-dessus du jeu : en position fixe,
     ils recouvraient le HUD sur petit écran. -->
{#if !inGame}
  <div class="sound-corner">
    <SoundControls />
  </div>
{/if}

{#if screen === 'home'}
  <Home onPlay={goToLobby} />
{:else if screen === 'lobby'}
  <main class="screen">
    <button class="btn btn--ghost" type="button" onclick={goHome}><span aria-hidden="true">←</span> Retour à l'accueil</button>
    <!-- Lobby a un thème clair : sans surface claire, ses titres disparaissent sur le fond sombre. -->
    <div class="lobby-surface">
      <Lobby onStart={startGame} initialConfig={gameConfig ?? undefined} />
    </div>
  </main>
{:else if screen === 'game' && game}
  <main class="screen">
    <div class="game-toolbar">
      <button class="btn btn--ghost" type="button" onclick={goToLobby}><span aria-hidden="true">←</span> Quitter la partie</button>
      <SoundControls />
    </div>
    <BomberGame
      map={game.map}
      players={game.players}
      enemies={game.enemies}
      rules={game.rules}
      {showDangerZones}
      {playerLooks}
      playerSpeed={preferences.playerSpeed}
      onGameOver={endGame}
    />
    <p class="controls-hint">
      {#if game.players.length === 1}
        Se déplacer : <kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> ou les flèches · Bombe : <kbd>Espace</kbd> ou <kbd>Entrée</kbd>
      {:else}
        <strong>p1</strong> : <kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> + <kbd>Espace</kbd>
        <span aria-hidden="true">·</span>
        <strong>p2</strong> : flèches + <kbd>Entrée</kbd>
      {/if}
    </p>
    <!-- À saisir dans le Lobby pour rejouer (ou partager) la même carte. -->
    <p class="seed-info">Seed de la partie : <code>{game.seed}</code></p>
  </main>
{:else}
  <GameOver {winnerId} solo={game?.players.length === 1} {report} onReplay={replay} onChangeLevel={goToLobby} onHome={goHome}>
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

  .game-toolbar {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    width: min(100%, 64rem);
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

  .seed-info {
    position: relative;
    margin: 0;
    color: var(--color-text-dim);
    font-size: 0.8rem;
  }

  .seed-info code {
    user-select: all;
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

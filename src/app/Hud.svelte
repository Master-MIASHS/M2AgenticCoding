<!-- TODO: Svelte/Application — HUD en jeu -->
<script lang="ts">
  // TODO(Core/Rules): types/Player.ts n'a ni `name` ni `lives` pour l'instant :
  // modèle d'affichage local en attendant que l'interface les expose.
  type MockPlayer = {
    id: string
    name: string
    lives: number
    alive: boolean
  }

  interface Props {
    players?: MockPlayer[]
    /** Temps de jeu écoulé, en secondes (le Core n'impose pas de limite de temps). */
    elapsedSeconds?: number
  }

  const mockPlayers: MockPlayer[] = [
    { id: 'p1', name: 'Joueur 1', lives: 3, alive: true },
    { id: 'p2', name: 'Joueur 2', lives: 2, alive: true },
    { id: 'p3', name: 'Bot Alpha', lives: 0, alive: false },
    { id: 'p4', name: 'Bot Beta', lives: 1, alive: true },
  ]

  let { players = mockPlayers, elapsedSeconds = 0 }: Props = $props()

  // Secondes entières et jamais négatives, quelle que soit la valeur reçue.
  const total = $derived(Math.max(0, Math.floor(elapsedSeconds)))
  const minutes = $derived(Math.floor(total / 60))
  const seconds = $derived(total % 60)
</script>

<div class="hud">
  <ul class="hud__players">
    {#each players as player (player.id)}
      <li class="hud__player" class:hud__player--dead={!player.alive}>
        <span class="hud__player-name">{player.name}</span>
        <span class="hud__player-lives">{'❤'.repeat(player.lives)}</span>
      </li>
    {/each}
  </ul>
  <div class="hud__timer" role="timer" aria-label="Temps écoulé">
    {minutes}:{seconds.toString().padStart(2, '0')}
  </div>
</div>

<style>
  .hud {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.5rem 1rem;
    background: #1e1e1e;
    color: #fff;
  }

  .hud__players {
    display: flex;
    gap: 1rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .hud__player--dead {
    opacity: 0.4;
    text-decoration: line-through;
  }

  .hud__timer {
    font-variant-numeric: tabular-nums;
    font-weight: bold;
  }
</style>

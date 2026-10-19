<!-- Svelte/Application — écran de partie : <BomberGame map={...} players={...} onGameOver={...} /> -->
<script lang="ts">
  import type { GameMap } from '../../types/Map'
  import type { Player } from '../../types/Player'
  import Hud from './Hud.svelte'

  interface Props {
    map: GameMap
    players: Player[]
    /** Appelé en fin de partie ; `null` en cas d'égalité ou de défaite de tous. */
    onGameOver?: (winnerId: string | null) => void
  }

  let { map, players, onGameOver }: Props = $props()

  // TODO(Core/Rules): Player n'expose ni `name` ni `lives` : on affiche l'id
  // et une vie tant qu'il est en vie, en attendant que l'interface les ajoute.
  const hudPlayers = $derived(
    players.map((p) => ({ id: p.id, name: p.id, lives: p.alive ? 1 : 0, alive: p.alive })),
  )

  let phaserMount: HTMLDivElement | undefined = $state()

  // TODO(Phaser/Rendering): instancier le jeu Phaser (GameScene) sur `phaserMount`
  // et le relier au GameController, qui appellera `onGameOver`. Ce composant ne
  // modifie jamais le GameState : il ne fait que transmettre des intentions.
</script>

<div class="bomber-game">
  <Hud players={hudPlayers} />
  <div class="bomber-game__canvas-mount" bind:this={phaserMount}>
    <p class="bomber-game__placeholder">
      Carte {map.width}×{map.height} — {players.length} joueur(s)
    </p>
  </div>
  {#if onGameOver}
    <!-- TEMP: déclencheur manuel tant que le GameController n'est pas branché. -->
    <button class="btn btn--secondary" type="button" onclick={() => onGameOver(null)}>
      Fin de partie
    </button>
  {/if}
</div>

<style>
  .bomber-game {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    width: min(100%, 64rem);
  }

  .bomber-game__canvas-mount {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 24rem;
    background: #111;
    color: #888;
    border-radius: var(--radius, 0.5rem);
  }

  .bomber-game__placeholder {
    margin: 0;
  }
</style>

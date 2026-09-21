<!-- TODO: Svelte/Application + Phaser/Rendering — <BomberGame map={} players={} onGameOver={...} /> -->
<script lang="ts">
  // TODO(Core/Rules): remplacer par types/Map.ts et types/Player.ts une fois les interfaces figées.
  type MockPosition = { x: number; y: number }
  type MockPlayer = {
    id: string
    name: string
    position: MockPosition
    lives: number
    alive: boolean
  }
  type MockMap = {
    width: number
    height: number
  }

  interface Props {
    map: MockMap
    players: MockPlayer[]
    onGameOver?: (winnerId: string | null) => void
  }

  let { map, players, onGameOver }: Props = $props()

  let phaserMount: HTMLDivElement | undefined = $state()

  // TODO: Phaser/Rendering — instancier le Game Phaser (BootScene/GameScene) sur `phaserMount`
  // et le relier au GameController. Ne jamais modifier le GameState ici : signaler des
  // intentions (ex: onPlayerMove) au Game Controller.
</script>

<div class="bomber-game">
  <div class="bomber-game__canvas-mount" bind:this={phaserMount}>
    <p class="bomber-game__placeholder">
      BomberGame placeholder — carte {map.width}×{map.height}, {players.length} joueur(s)
    </p>
  </div>
</div>

<style>
  .bomber-game {
    width: 100%;
    height: 100%;
  }

  .bomber-game__canvas-mount {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    background: #111;
    color: #888;
  }
</style>

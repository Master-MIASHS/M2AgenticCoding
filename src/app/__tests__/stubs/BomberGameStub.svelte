<!-- Doublure de BomberGame pour les tests d'App : Phaser ne tourne pas sous jsdom. -->
<script lang="ts">
  import type { GameMap } from '../../../../types/Map'
  import type { Player } from '../../../../types/Player'

  interface Props {
    map: GameMap
    players: Player[]
    onGameOver?: (winnerId: string | null) => void
  }

  let { map, players, onGameOver }: Props = $props()
</script>

<h1>Partie en cours</h1>
<p data-testid="map-size">{map.width}x{map.height}</p>
<p data-testid="players">{players.map((p) => `${p.id}@${p.position.x},${p.position.y}`).join(' ')}</p>
<button type="button" onclick={() => onGameOver?.('p1')}>Fin : victoire de p1</button>
<button type="button" onclick={() => onGameOver?.(null)}>Fin : égalité</button>

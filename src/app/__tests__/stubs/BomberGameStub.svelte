<!-- Doublure de BomberGame pour les tests d'App : Phaser ne tourne pas sous jsdom. -->
<script lang="ts">
  import type { GameMap } from '../../../../types/Map'
  import type { Player } from '../../../../types/Player'
  import type { BotEntity } from '../../../../types/BotStrategy'
  import type { GameState } from '../../../../types/GameState'
  import type { InitialStateOptions } from '../../../core/state'

  interface Props {
    map: GameMap
    players: Player[]
    enemies?: BotEntity[]
    showDangerZones?: boolean
    rules?: InitialStateOptions
    playerLooks?: Record<string, string>
    playerSpeed?: string
    onGameOver?: (winnerId: string | null, state?: GameState) => void
  }

  let {
    map,
    players,
    enemies = [],
    showDangerZones = false,
    rules = {},
    playerLooks = {},
    playerSpeed = 'normal',
    onGameOver,
  }: Props = $props()

  /** État final d'une défaite de p1 sur une caisse piégée, avec des statistiques. */
  function lostOnTrap(): GameState {
    return {
      map,
      players: players.map((p) => ({ ...p, alive: false, deathCause: 'trap', deathSourceId: 'trap' })),
      bombs: [],
      explosions: [],
      tick: 30,
      status: 'lost',
      stats: { enemiesKilled: { p1: 2 }, cratesDestroyed: { p1: 7 }, itemsPicked: { p1: 3 } },
    }
  }
</script>

<h1>Partie en cours</h1>
<p data-testid="map-size">{map.width}x{map.height}</p>
<p data-testid="map-tiles">{JSON.stringify(map.tiles)}</p>
<p data-testid="enemies">{enemies.map((e) => `${e.type}@${e.position.x},${e.position.y}`).join(' ')}</p>
<p data-testid="danger-zones">{showDangerZones}</p>
<p data-testid="rules">{JSON.stringify({ suddenDeath: rules.suddenDeath, trackStats: rules.trackStats, crates: Object.keys(rules.crateContents ?? {}).length })}</p>
<p data-testid="player-looks">{JSON.stringify(playerLooks)}</p>
<p data-testid="player-speed">{playerSpeed}</p>
<p data-testid="players">{players.map((p) => `${p.id}@${p.position.x},${p.position.y}`).join(' ')}</p>
<button type="button" onclick={() => onGameOver?.('p1')}>Fin : victoire de p1</button>
<button type="button" onclick={() => onGameOver?.(null)}>Fin : égalité</button>
<button type="button" onclick={() => onGameOver?.(null, lostOnTrap())}>Fin : défaite avec bilan</button>

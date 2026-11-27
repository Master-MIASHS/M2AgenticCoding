<!-- Svelte/Application — écran de partie : <BomberGame map={...} players={...} onGameOver={...} /> -->
<script lang="ts">
  import Phaser from 'phaser'
  import { onMount } from 'svelte'
  import type { GameState } from '../../types/GameState'
  import type { GameMap } from '../../types/Map'
  import type { Player } from '../../types/Player'
  import type { BotEntity } from '../../types/BotStrategy'
  import { GameController } from '../controller/GameController'
  import { DEFAULT_TILE_SIZE } from '../render/renderers/gridPosition'
  import { GameScene } from '../render/scenes/GameScene'
  import { createKeyboardInput } from '../render/input'
  import Hud from './Hud.svelte'
  import { sound } from './soundSettings.svelte'
  // Import séparé de celui de GameController : la boucle tourne à ce rythme, faute de `tickMs` passé.
  import { DEFAULT_TICK_MS } from '../controller/GameController'

  const MOVE_REPEAT_MS = 160
  // Délai minimal entre deux pas d'un même joueur. Il reste plus court que MOVE_REPEAT_MS,
  // sinon un pas répété un peu trop tôt serait refusé et le joueur avancerait une fois sur deux.
  // Le glissement du sprite (PlayerRenderer.moveDurationMs, 170 ms) est un peu plus long que
  // MOVE_REPEAT_MS : le sprite ne s'arrête pas entre deux cases quand on garde la touche enfoncée.
  const MOVE_DELAY_MS = 150

  interface Props {
    map: GameMap
    players: Player[]
    /** Ennemis présents au départ (aucun par défaut). */
    enemies?: BotEntity[]
    /** Appelé en fin de partie ; `null` en cas d'égalité ou de défaite de tous. */
    onGameOver?: (winnerId: string | null) => void
  }

  let { map, players, enemies = [], onGameOver }: Props = $props()

  let phaserMount: HTMLDivElement | undefined = $state()
  let gameState = $state<GameState | null>(null)

  // TODO(Core/Rules): Player n'expose ni `name` ni `lives` : on affiche l'id
  // et une vie tant qu'il est en vie, en attendant que l'interface les ajoute.
  const hudPlayers = $derived(
    (gameState?.players ?? players).map((p) => ({
      id: p.id,
      name: p.id,
      lives: p.alive ? 1 : 0,
      alive: p.alive,
    })),
  )

  // Temps de jeu écoulé, compté en ticks du Core : il s'arrête de lui-même à la fin
  // de la partie (le Core n'avance plus). Le Core n'a pas de limite de temps : pas de
  // compte à rebours, qui annoncerait une règle qui n'existe pas.
  const elapsedSeconds = $derived(Math.floor(((gameState?.tick ?? 0) * DEFAULT_TICK_MS) / 1000))

  // Ce composant ne modifie jamais le GameState : il crée le GameController,
  // le relie au HUD et à la GameScene, et relaie la fin de partie à l'app.
  onMount(() => {
    const controller = new GameController(map, players, { enemies, moveDelayMs: MOVE_DELAY_MS })
    controller.subscribe((state) => {
      gameState = state
    })
    controller.onGameOver((winnerId) => onGameOver?.(winnerId))
    // Répétition activée : sans elle, garder une touche enfoncée n'avancerait que d'une case.
    const stopInput = createKeyboardInput(controller, players.map((p) => p.id), { repeatMs: MOVE_REPEAT_MS })

    const scene = new GameScene()
    // Abonnement seulement une fois la scène créée : elle reçoit ensuite
    // chaque état (explosions comprises, elles ne durent qu'un tick).
    const connectScene = () => {
      controller.subscribe((state) => scene.setGameState(state))
      controller.start()
    }

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: phaserMount,
      width: map.width * DEFAULT_TILE_SIZE,
      height: map.height * DEFAULT_TILE_SIZE,
      backgroundColor: '#111111',
      scene: [scene],
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    })

    // Le son global de Phaser suit les réglages du joueur (SoundControls), y compris en cours de partie.
    const stopSoundSync = $effect.root(() => {
      $effect(() => {
        game.sound.volume = sound.volume
        game.sound.mute = sound.muted
      })
    })

    // `scene.events` n'existe qu'une fois la scène initialisée par le
    // SceneManager, qui le fait lui-même sur READY (abonné avant nous).
    game.events.once(Phaser.Core.Events.READY, () => {
      if (scene.sys.settings.status > Phaser.Scenes.CREATING) {
        connectScene()
      } else {
        scene.events.once(Phaser.Scenes.Events.CREATE, connectScene)
      }
    })

    return () => {
      stopSoundSync()
      stopInput()
      controller.destroy()
      game.destroy(true)
    }
  })
</script>

<div class="bomber-game">
  <Hud players={hudPlayers} {elapsedSeconds} />
  <div
    class="bomber-game__canvas-mount"
    style:aspect-ratio="{map.width} / {map.height}"
    bind:this={phaserMount}
  ></div>
</div>

<style>
  .bomber-game {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    width: min(100%, 64rem);
  }

  .bomber-game__canvas-mount {
    width: 100%;
    max-height: 75vh;
    background: #111;
    border-radius: var(--radius, 0.5rem);
    overflow: hidden;
  }
</style>

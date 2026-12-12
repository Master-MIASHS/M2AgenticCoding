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
  import Hud, { toHudPlayers } from './Hud.svelte'
  import { sound } from './soundSettings.svelte'
  import { moveDelayFor, type PlayerLook, type PlayerSpeed } from './preferences.svelte'
  import type { InitialStateOptions } from '../core/state'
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
    /** Aide du mode Facile : allume les cases menacées par une bombe sur le point d'exploser. */
    showDangerZones?: boolean
    /** Règles optionnelles du Core (mort subite, caisses spéciales, statistiques), passées au GameController. */
    rules?: InitialStateOptions
    /** Apparence de chaque joueur, transmise à la GameScene. */
    playerLooks?: Record<string, PlayerLook>
    /** « slow » : délai entre deux pas multiplié par SLOW_MOVE_FACTOR. */
    playerSpeed?: PlayerSpeed
    /**
     * Appelé en fin de partie ; `null` en cas d'égalité ou de défaite de tous.
     * `state` : GameState final (bilan : causes de mort, statistiques).
     */
    onGameOver?: (winnerId: string | null, state: GameState) => void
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

  let phaserMount: HTMLDivElement | undefined = $state()
  let gameState = $state<GameState | null>(null)
  // Publié par le GameController (subscribePause) : le composant ne décide pas de la pause.
  let paused = $state(false)
  // Relié au GameController une fois monté ; sans effet avant le montage et après le démontage.
  let togglePause = () => {}

  // Échap et P basculent la pause ; une touche maintenue (répétition) ne la fait pas clignoter.
  const PAUSE_KEYS = new Set(['Escape', 'KeyP'])
  function onWindowKeyDown(event: KeyboardEvent) {
    if (!PAUSE_KEYS.has(event.code) || event.repeat) return
    togglePause()
  }

  // PV et bonus lus dans le GameState (Player n'a pas de `name` : on affiche l'id).
  const hudPlayers = $derived(toHudPlayers(gameState?.players ?? players, DEFAULT_TICK_MS))

  // Temps de jeu écoulé, compté en ticks du Core : il s'arrête de lui-même à la fin
  // de la partie (le Core n'avance plus). Le Core n'a pas de limite de temps : pas de
  // compte à rebours, qui annoncerait une règle qui n'existe pas.
  const elapsedSeconds = $derived(Math.floor(((gameState?.tick ?? 0) * DEFAULT_TICK_MS) / 1000))

  // Ce composant ne modifie jamais le GameState : il crée le GameController,
  // le relie au HUD et à la GameScene, et relaie la fin de partie à l'app.
  onMount(() => {
    const controller = new GameController(map, players, {
      enemies,
      rules,
      moveDelayMs: moveDelayFor(MOVE_DELAY_MS, playerSpeed),
    })
    togglePause = () => controller.togglePause()
    controller.subscribe((state) => {
      gameState = state
    })
    controller.subscribePause((value) => {
      paused = value
    })
    controller.onGameOver((winnerId, state) => onGameOver?.(winnerId, state))
    // Répétition activée : sans elle, garder une touche enfoncée n'avancerait que d'une case.
    const stopInput = createKeyboardInput(controller, players.map((p) => p.id), { repeatMs: MOVE_REPEAT_MS })

    // Objet construit à part : `playerLooks` est ajouté à GameSceneConfig en parallèle (équipe
    // Rendering) ; sans cette clé dans le type, un littéral passé directement ne compilerait pas.
    const sceneConfig = { showDangerZones, playerLooks }
    const scene = new GameScene(sceneConfig)
    // Abonnement seulement une fois la scène créée : elle reçoit ensuite
    // chaque état (explosions comprises, elles ne durent qu'un tick).
    const connectScene = () => {
      controller.subscribe((state) => scene.setGameState(state))
      // Appel immédiat avec l'état courant : une pause demandée pendant le chargement est appliquée.
      controller.subscribePause((value) => scene.setPaused(value))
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
      togglePause = () => {}
      stopSoundSync()
      stopInput()
      controller.destroy()
      game.destroy(true)
    }
  })
</script>

<!-- Les dimensions de la carte bornent la largeur du cadre (voir .bomber-game) : il garde
     exactement les proportions de la carte, sans bandes noires ajoutées par Scale.FIT. -->
<svelte:window onkeydown={onWindowKeyDown} />

<div class="bomber-game" style:--map-width={map.width} style:--map-height={map.height}>
  <Hud players={hudPlayers} {elapsedSeconds} />
  <button
    type="button"
    class="bomber-game__pause-button"
    aria-pressed={paused}
    aria-keyshortcuts="Escape P"
    onclick={() => togglePause()}
  >
    {paused ? 'Reprendre' : 'Pause'}
  </button>
  <div class="bomber-game__stage">
    <div
      class="bomber-game__canvas-mount"
      style:aspect-ratio="{map.width} / {map.height}"
      bind:this={phaserMount}
    ></div>
    {#if paused}
      <div class="bomber-game__pause-overlay" role="status" aria-label="Pause">Pause</div>
    {/if}
  </div>
</div>

<style>
  .bomber-game {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    /* Largeur bornée aussi par la hauteur disponible : le cadre (width / ratio) ne dépasse
       jamais 75vh, sans max-height qui casserait ses proportions sur un écran large ou bas. */
    width: min(100%, 64rem, 75vh * var(--map-width) / var(--map-height));
  }

  .bomber-game__pause-button {
    align-self: flex-end;
  }

  /* Le voile de pause se superpose au canvas, sans changer ses dimensions. */
  .bomber-game__stage {
    position: relative;
  }

  .bomber-game__pause-overlay {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: rgb(0 0 0 / 0.6);
    color: #fff;
    font-size: 2rem;
    font-weight: bold;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    border-radius: var(--radius, 0.5rem);
  }

  .bomber-game__canvas-mount {
    width: 100%;
    background: #111;
    border-radius: var(--radius, 0.5rem);
    overflow: hidden;
  }
</style>

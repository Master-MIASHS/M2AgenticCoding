import type Phaser from 'phaser'
import type { Bomb } from '../../../types/Bomb'
import type { GameState } from '../../../types/GameState'
import { computeBlastZone } from '../../objects/explosion'
import { DEFAULT_TILE_SIZE, gridToWorld } from './gridPosition'
import { sceneNow, type RenderNow } from './renderClock'

/** Rouge de l'overlay des cases menacées. */
export const DANGER_ZONE_COLOR = 0xff2a2a

/** Opacité de l'overlay : il pulse entre ces deux valeurs, toujours translucide. */
const ALPHA = { min: 0.18, max: 0.45 }

/** Période de la pulsation, en ms. */
const PULSE_PERIOD_MS = 300

/** Au-dessus de la carte (0) et du bris des caisses (1), sous la poussière (3) et les bonus (4). */
const DEFAULT_DEPTH = 2

export interface DangerZoneRendererOptions {
  /**
   * Temps de rendu, en ms. Par défaut `scene.time.now` ; GameScene y branche une
   * horloge qui exclut la pause (voir renderClock.ts).
   */
  readonly now?: RenderNow
  readonly tileSize?: number
  readonly depth?: number
}

/**
 * Aide du mode Facile : allume les cases que va balayer une bombe au dernier tick
 * avant son explosion. Le renderer ne décide d'aucune règle : la zone vient de
 * `computeBlastZone()` (Bombs/Objects), et le dernier tick se lit dans `Bomb.timer`
 * (`tick()` le décrémente puis fait exploser la bombe quand il atteint 0 : une
 * bombe à 1 explose donc au prochain tick). render() est à appeler à chaque frame.
 */
export class DangerZoneRenderer {
  private readonly now: RenderNow
  private readonly overlays = new Map<string, Phaser.GameObjects.Rectangle>()
  private readonly tileSize: number
  private readonly depth: number

  constructor(
    private readonly scene: Phaser.Scene,
    options: DangerZoneRendererOptions = {},
  ) {
    this.now = options.now ?? sceneNow(scene)
    this.tileSize = options.tileSize ?? DEFAULT_TILE_SIZE
    this.depth = options.depth ?? DEFAULT_DEPTH
  }

  render(state: Readonly<Pick<GameState, 'map' | 'bombs'>>): void {
    const pulse = 0.5 + 0.5 * Math.sin((2 * Math.PI * this.now()) / PULSE_PERIOD_MS)
    const alpha = ALPHA.min + (ALPHA.max - ALPHA.min) * pulse
    const threatened = new Set<string>()

    for (const bomb of state.bombs) {
      if (!isOnLastTick(bomb)) continue
      for (const cell of computeBlastZone(state.map, bomb).cells) {
        const key = `${cell.x.toString()},${cell.y.toString()}`
        threatened.add(key)
        const overlay = this.overlays.get(key) ?? this.createOverlay(key, cell.x, cell.y)
        overlay.setAlpha(alpha)
      }
    }

    for (const [key, overlay] of this.overlays) {
      if (threatened.has(key)) continue
      overlay.destroy()
      this.overlays.delete(key)
    }
  }

  destroy(): void {
    for (const overlay of this.overlays.values()) overlay.destroy()
    this.overlays.clear()
  }

  private createOverlay(key: string, x: number, y: number): Phaser.GameObjects.Rectangle {
    const overlay = this.scene.add.rectangle(
      gridToWorld(x, this.tileSize),
      gridToWorld(y, this.tileSize),
      this.tileSize,
      this.tileSize,
      DANGER_ZONE_COLOR,
    )
    overlay.setDepth(this.depth)
    this.overlays.set(key, overlay)
    return overlay
  }
}

/** La bombe explose au prochain tick (voir le docblock de la classe). */
function isOnLastTick(bomb: Pick<Bomb, 'timer'>): boolean {
  return bomb.timer === 1
}

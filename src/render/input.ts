import type Phaser from 'phaser'
import type { GameController } from '../controller/GameController'
import type { Direction } from '../../types/Direction'

/**
 * Intentions exprimées par le joueur local au clavier. Le rendu les signale ; seul
 * le GameController décide, via le Core, de leur effet sur la partie (un mur ou une
 * bombe peut refuser le déplacement).
 */
export interface PlayerIntents {
  onPlayerMove(direction: Direction): void
  onPlaceBomb(): void
}

export type InputAction = Direction | 'bomb'

/** Noms de touches Phaser (`Phaser.Input.Keyboard.KeyCodes`) associés à chaque action. */
export type KeyBindings = Readonly<Record<InputAction, readonly string[]>>

/** Flèches, ZQSD (AZERTY) et WASD (QWERTY) pour se déplacer, Espace pour poser une bombe. */
export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  up: ['UP', 'Z', 'W'],
  down: ['DOWN', 'S'],
  left: ['LEFT', 'Q', 'A'],
  right: ['RIGHT', 'D'],
  bomb: ['SPACE'],
}

export interface KeyboardInputOptions {
  readonly bindings?: KeyBindings
  /**
   * Répète l'intention de déplacement toutes les `repeatIntervalMs` tant qu'une touche
   * de direction reste enfoncée. Désactivé par défaut : un appui donne une intention.
   * La vitesse réelle d'un joueur reste l'affaire du Core et des personnages.
   */
  readonly repeatIntervalMs?: number
}

/** Touche de direction enfoncée, la plus récente en dernier. */
interface HeldDirection {
  readonly key: Phaser.Input.Keyboard.Key
  readonly direction: Direction
}

/** Relie les intentions du clavier au GameController, pour le joueur `playerId`. */
export function controllerIntents(
  controller: Pick<GameController, 'movePlayer' | 'placeBomb'>,
  playerId: string,
): PlayerIntents {
  return {
    onPlayerMove: (direction) => controller.movePlayer(playerId, direction),
    onPlaceBomb: () => controller.placeBomb(playerId),
  }
}

/**
 * Lit le clavier et signale les intentions du joueur : un appui sur une touche de
 * direction donne `onPlayerMove(direction)`, un appui sur Espace `onPlaceBomb()`.
 *
 * Aucune règle de jeu ici : ni vitesse de déplacement ni collision. Les touches sont
 * capturées, pour que les flèches et Espace ne fassent pas défiler la page.
 *
 * Avec l'option `repeatIntervalMs`, update() doit être appelé à chaque frame : il
 * répète la dernière direction encore enfoncée.
 */
export class KeyboardInput {
  private readonly keys: Phaser.Input.Keyboard.Key[] = []
  private readonly held: HeldDirection[] = []
  private readonly repeatIntervalMs?: number
  private lastMoveAt = 0

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly intents: PlayerIntents,
    options: KeyboardInputOptions = {},
  ) {
    this.repeatIntervalMs = options.repeatIntervalMs

    const keyboard = scene.input.keyboard
    if (!keyboard) {
      // Clavier désactivé dans la configuration du jeu : aucune intention à signaler.
      return
    }

    const bindings = options.bindings ?? DEFAULT_KEY_BINDINGS
    for (const action of Object.keys(bindings) as InputAction[]) {
      for (const keyName of bindings[action]) {
        // Capture activée, et pas d'événement à la répétition automatique du système.
        const key = keyboard.addKey(keyName, true, false)
        key.on('down', () => this.press(action, key))
        key.on('up', () => this.release(key))
        this.keys.push(key)
      }
    }
  }

  /** Répète la dernière direction encore enfoncée, si l'option `repeatIntervalMs` est active. */
  update(): void {
    if (this.repeatIntervalMs === undefined) {
      return
    }

    // Une touche relâchée sans événement « up » (fenêtre qui perd le focus) n'est plus répétée.
    this.forget((held) => !held.key.isDown)
    const current = this.held.at(-1)
    const now = this.scene.time.now
    if (current && now - this.lastMoveAt >= this.repeatIntervalMs) {
      this.lastMoveAt = now
      this.intents.onPlayerMove(current.direction)
    }
  }

  destroy(): void {
    for (const key of this.keys) {
      key.removeAllListeners()
      this.scene.input.keyboard?.removeKey(key)
    }

    this.keys.length = 0
    this.held.length = 0
  }

  private press(action: InputAction, key: Phaser.Input.Keyboard.Key): void {
    if (action === 'bomb') {
      this.intents.onPlaceBomb()
      return
    }

    this.forget((held) => held.key === key)
    this.held.push({ key, direction: action })
    this.lastMoveAt = this.scene.time.now
    this.intents.onPlayerMove(action)
  }

  private release(key: Phaser.Input.Keyboard.Key): void {
    this.forget((held) => held.key === key)
  }

  /** Retire les touches enfoncées qui vérifient `matches`. */
  private forget(matches: (held: HeldDirection) => boolean): void {
    for (let index = this.held.length - 1; index >= 0; index -= 1) {
      if (matches(this.held[index])) {
        this.held.splice(index, 1)
      }
    }
  }
}

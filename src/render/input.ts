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
 */
export class KeyboardInput {
  private readonly keys: Phaser.Input.Keyboard.Key[] = []

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly intents: PlayerIntents,
    options: KeyboardInputOptions = {},
  ) {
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
        key.on('down', () => this.press(action))
        this.keys.push(key)
      }
    }
  }

  destroy(): void {
    for (const key of this.keys) {
      key.removeAllListeners()
      this.scene.input.keyboard?.removeKey(key)
    }

    this.keys.length = 0
  }

  private press(action: InputAction): void {
    if (action === 'bomb') {
      this.intents.onPlaceBomb()
      return
    }

    this.intents.onPlayerMove(action)
  }
}

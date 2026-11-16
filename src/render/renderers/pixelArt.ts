import type Phaser from 'phaser'

/**
 * Valeur de Phaser.Textures.FilterMode.NEAREST. Les renderers n'importent Phaser
 * que pour ses types, afin de rester utilisables sans moteur (tests, outils).
 */
const NEAREST_FILTER = 1 as Phaser.Textures.FilterMode

/**
 * Affiche une texture pixel art sans lissage : ses pixels restent nets une fois
 * agrandis, sans changer le réglage global du jeu, qui convient aux textures
 * haute résolution.
 */
export function usePixelArtFiltering(scene: Phaser.Scene, textureKey: string): void {
  if (scene.textures.exists(textureKey)) {
    scene.textures.get(textureKey).setFilter(NEAREST_FILTER)
  }
}

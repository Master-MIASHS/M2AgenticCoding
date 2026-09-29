/** Taille par défaut d'une case à l'écran, en pixels. */
export const DEFAULT_TILE_SIZE = 64

/**
 * Coordonnée monde, en pixels, du centre d'une case sur un axe : les sprites
 * des renderers sont centrés sur leur case.
 */
export function gridToWorld(coordinate: number, tileSize: number): number {
  return (coordinate + 0.5) * tileSize
}

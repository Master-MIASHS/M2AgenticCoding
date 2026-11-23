/** Ramène une valeur entre 0 et 1. */
export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/** Valeur entre `from` (avancement 0) et `to` (avancement 1), avancement borné à [0, 1]. */
export function interpolate(from: number, to: number, progress: number): number {
  return from + (to - from) * clamp01(progress)
}

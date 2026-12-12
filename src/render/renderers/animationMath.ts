/** Ramène une valeur entre 0 et 1. */
export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/** Valeur entre `from` (avancement 0) et `to` (avancement 1), avancement borné à [0, 1]. */
export function interpolate(from: number, to: number, progress: number): number {
  return from + (to - from) * clamp01(progress)
}

/** Fréquence du clignotement (invincibilité d'un joueur, coup reçu par un ennemi), en Hz. */
export const BLINK_HZ = 8

/** Opacité du sprite dans la phase « éteinte » du clignotement. */
export const BLINK_LOW_ALPHA = 0.25

/**
 * Opacité d'un sprite qui clignote, `elapsedMs` après le début du clignotement :
 * faible pendant la première moitié de chaque période, opaque pendant la seconde.
 * Fonction pure du temps, à BLINK_HZ périodes par seconde.
 */
export function blinkAlpha(elapsedMs: number): number {
  const period = 1000 / BLINK_HZ
  const phase = ((elapsedMs % period) + period) % period
  return phase < period / 2 ? BLINK_LOW_ALPHA : 1
}

/**
 * Source du temps de rendu, en ms, lue par les renderers à chaque `render()`.
 * Par défaut, `scene.time.now` ; GameScene leur fournit une `RenderClock`.
 */
export type RenderNow = () => number

/**
 * Horloge de rendu qui exclut le temps passé en pause.
 *
 * Dans Phaser 4, `scene.time.now` avance même quand `scene.time.paused` est vrai :
 * une animation calculée sur ce temps (glissement, explosion, bris de caisse...)
 * sauterait à son état final à la reprise. Cette horloge suit le temps de scène
 * qu'on lui donne, reste figée de `pause(t)` à `resume(t)`, puis repart là où elle
 * s'était arrêtée. Pure (aucun import Phaser) : on lui passe le temps de scène.
 */
export class RenderClock {
  private pausedAt: number | undefined
  private pausedTotalMs = 0

  /** Temps de rendu correspondant au temps de scène `sceneNow`. */
  now(sceneNow: number): number {
    return (this.pausedAt ?? sceneNow) - this.pausedTotalMs
  }

  /** Fige l'horloge à `sceneNow`. Sans effet si elle est déjà en pause. */
  pause(sceneNow: number): void {
    if (this.pausedAt === undefined) this.pausedAt = sceneNow
  }

  /** Relance l'horloge en retranchant la durée de la pause. Sans effet hors pause. */
  resume(sceneNow: number): void {
    if (this.pausedAt === undefined) return
    this.pausedTotalMs += Math.max(0, sceneNow - this.pausedAt)
    this.pausedAt = undefined
  }
}

/** Temps de rendu par défaut d'un renderer : le temps de scène Phaser, tel quel. */
export function sceneNow(scene: { readonly time: { readonly now: number } }): RenderNow {
  return () => scene.time.now
}

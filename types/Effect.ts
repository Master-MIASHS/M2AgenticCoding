/**
 * Effet appliqué à un personnage (boost, soin...). Ne porte que des données :
 * c'est `applyEffect` (côté personnages) qui modifie le personnage.
 */
export interface Effect {
  stat: 'speed' | 'bombCapacity' | 'bombRange' | 'health' | 'shield' | 'ability';
  /** +1, 'canKickBombs'... */
  value: number | string;
  /** Durée en ticks ; absent = permanent. */
  duration?: number;
}

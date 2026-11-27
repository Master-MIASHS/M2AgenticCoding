/**
 * PRNG seedé (mulberry32) — le seul générateur aléatoire du projet.
 *
 * Même seed → même séquence. Indispensable pour :
 * - reproduire exactement la même carte (tests, multiplayer)
 * - générer des labyrinthes déterministes par niveau
 *
 * Usage :
 *   const rng = createRng(42);
 *   rng.next();        // float [0, 1)
 *   rng.nextInt(10);   // int [0, 10)
 *   rng.pick([a, b]);  // élément aléatoire du tableau
 */

export type Rng = {
  /** Retourne un float dans [0, 1). */
  next(): number;
  /** Retourne un entier dans [0, max). */
  nextInt(max: number): number;
  /** Retourne un élément aléatoire du tableau. */
  pick<T>(items: readonly T[]): T;
};

/**
 * Crée un PRNG déterministe (mulberry32).
 * La seed peut être n'importe quel entier ; `undefined` → seed aléatoire.
 */
export function createRng(seed?: number): Rng {
  let state = seed !== undefined ? (seed >>> 0) : (Math.random() * 0xffffffff) >>> 0;

  function raw(): number {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    next: raw,
    nextInt(max: number): number {
      return Math.floor(raw() * max);
    },
    pick<T>(items: readonly T[]): T {
      return items[this.nextInt(items.length)];
    },
  };
}

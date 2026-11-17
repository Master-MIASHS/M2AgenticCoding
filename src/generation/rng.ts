/** Une fonction RNG : appelée sans argument, retourne un nombre dans [0, 1). */
export type Rng = () => number;

/**
 * PRNG seedable déterministe (mulberry32). Même seed → même suite de nombres,
 * donc même seed → même carte pour un algorithme donné.
 *
 * Contrat commun de l'équipe : chaque algorithme de génération accepte un
 * `rng?: Rng` optionnel. generateMap() passera toujours `createRng(seed)`
 * explicitement pour garantir le déterminisme ; le paramètre reste optionnel
 * côté algorithme pour permettre de l'appeler directement (tests, usage
 * ponctuel) sans configurer de seed.
 */
export function createRng(seed: number): Rng {
  let s = seed | 0;
  return function (): number {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

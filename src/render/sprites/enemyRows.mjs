/**
 * Ordre des lignes de public/assets/enemies.png. enemies.mjs dessine les ennemis
 * dans cet ordre, et ENEMY_ROWS / VARIANT_TYPES (src/render/renderers/EnemyRenderer.ts)
 * doivent le suivre : un test de l'EnemyRenderer le vérifie. Ce fichier n'importe
 * rien, pour pouvoir être lu par les tests TypeScript sans le code Node du générateur.
 */

/** Lignes 0 à 6 : un type par ligne ; la ligne 7 est le nuage de disparition. */
export const ENEMY_ORDER = ['slime', 'ghost', 'tracker', 'bomber', 'sprinter', 'gardien', 'unknown']

/** Types qui ont une variante adaptative et une variante RL, dans l'ordre de leurs lignes. */
export const ENEMY_VARIANT_TYPES = ['slime', 'ghost', 'tracker', 'bomber', 'sprinter', 'gardien']

/**
 * Variantes, dans l'ordre de leurs blocs de lignes après le nuage (8 à 13, puis 14
 * à 19) : valeurs de `BotEntity.variant`.
 */
export const ENEMY_VARIANTS = ['adaptative', 'rl']

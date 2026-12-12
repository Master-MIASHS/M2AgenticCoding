// Liste unique des niveaux : le Lobby l'affiche, gameSetup en tire la taille de
// la carte et les ennemis, l'historique en tire le nom. Ajouter un niveau = l'ajouter ici.

import type { EnemyType } from '../characters/enemyConfig'

/**
 * Comportement des ennemis : de base, adaptatif (`adaptive-<type>`) ou RL
 * (`rl-<type>`). Une variante que `spawnBot` ne sait pas créer retombe sur le
 * type de base (voir `resolveEnemyType` dans gameSetup.ts).
 */
export type EnemyMode = 'base' | 'adaptive' | 'rl'

/** Configuration transmise par le Lobby à App, réutilisée au retour dans le Lobby. */
export interface GameConfig {
  levelId: string
  playerCount: 1 | 2
  /** Graine de la carte ; absente, la partie en tire une de `Date.now()`. */
  seed?: number
  /** Comportement des ennemis ; `'base'` par défaut. */
  enemyMode?: EnemyMode
}

export interface Level {
  id: string
  name: string
  difficulty: string
  description: string
  /** Taille de la carte en cases. Tailles impaires classiques de Bomberman. */
  size: { width: number; height: number }
  /**
   * Ennemis d'une partie solo, dans l'ordre de placement (types de base). Si la
   * carte manque de place loin du joueur, les derniers ne sont pas placés.
   */
  enemies: readonly EnemyType[]
}

export const LEVELS: readonly Level[] = [
  {
    id: 'training-ground',
    name: "Terrain d'entraînement",
    difficulty: 'Facile',
    description: 'Une petite arène ouverte pour prendre en main les commandes.',
    size: { width: 11, height: 9 },
    enemies: ['ghost', 'slime', 'tracker'],
  },
  {
    id: 'abandoned-factory',
    name: 'Usine abandonnée',
    difficulty: 'Moyen',
    description: 'Des couloirs serrés et davantage de blocs à détruire.',
    size: { width: 13, height: 11 },
    enemies: ['ghost', 'slime', 'tracker', 'bomber', 'gardien'],
  },
  {
    id: 'volcanic-labyrinth',
    name: 'Labyrinthe volcanique',
    difficulty: 'Difficile',
    description: 'Une arène complexe réservée aux bombardiers expérimentés.',
    size: { width: 15, height: 13 },
    enemies: ['ghost', 'slime', 'tracker', 'bomber', 'gardien', 'sprinter'],
  },
]

/** Niveau correspondant à `id`, ou `undefined` s'il n'existe pas. */
export function findLevel(id: string): Level | undefined {
  return LEVELS.find((level) => level.id === id)
}

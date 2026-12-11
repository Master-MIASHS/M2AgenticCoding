// Liste unique des niveaux : le Lobby l'affiche, gameSetup en tire la taille de
// la carte, l'historique en tire le nom. Ajouter un niveau = l'ajouter ici.

/** Configuration transmise par le Lobby à App, réutilisée au retour dans le Lobby. */
export interface GameConfig {
  levelId: string
  playerCount: 1 | 2
}

export interface Level {
  id: string
  name: string
  difficulty: string
  description: string
  /** Taille de la carte en cases. Tailles impaires classiques de Bomberman. */
  size: { width: number; height: number }
}

export const LEVELS: readonly Level[] = [
  {
    id: 'training-ground',
    name: "Terrain d'entraînement",
    difficulty: 'Facile',
    description: 'Une petite arène ouverte pour prendre en main les commandes.',
    size: { width: 11, height: 9 },
  },
  {
    id: 'abandoned-factory',
    name: 'Usine abandonnée',
    difficulty: 'Moyen',
    description: 'Des couloirs serrés et davantage de blocs à détruire.',
    size: { width: 13, height: 11 },
  },
  {
    id: 'volcanic-labyrinth',
    name: 'Labyrinthe volcanique',
    difficulty: 'Difficile',
    description: 'Une arène complexe réservée aux bombardiers expérimentés.',
    size: { width: 15, height: 13 },
  },
]

/** Niveau correspondant à `id`, ou `undefined` s'il n'existe pas. */
export function findLevel(id: string): Level | undefined {
  return LEVELS.find((level) => level.id === id)
}

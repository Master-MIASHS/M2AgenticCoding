import { generateMap } from '../generation/generateMap';
import type { Player } from '../../types/Player';

export interface GameConfig {
  levelId: string;
  playerCount: 1 | 2;
}

// Le générateur actuel distingue les cartes par leurs dimensions uniquement.
export const levels = [
  { id: 'training-ground', name: "Terrain d'entraînement", size: 'Petite',
    description: 'Une carte de 9 × 9 cases pour prendre en main les commandes.', width: 9, height: 9 },
  { id: 'abandoned-factory', name: 'Usine abandonnée', size: 'Moyenne',
    description: 'Une carte de 13 × 11 cases pour davantage d’espace.', width: 13, height: 11 },
  { id: 'volcanic-labyrinth', name: 'Labyrinthe volcanique', size: 'Grande',
    description: 'Une carte de 17 × 13 cases pour une arène plus étendue.', width: 17, height: 13 },
] as const;

export function prepareGame(config: GameConfig) {
  const level = levels.find((entry) => entry.id === config.levelId);
  if (!level) throw new Error('Niveau inconnu.');
  if (config.playerCount !== 1 && config.playerCount !== 2) {
    throw new Error('Le nombre de joueurs doit être 1 ou 2.');
  }
  const map = generateMap({ width: level.width, height: level.height });
  const players: Player[] = map.spawnPoints.slice(0, config.playerCount).map((position, index) => ({
    id: 'player-' + (index + 1), position: { ...position }, direction: 'down', speed: 1, alive: true,
  }));
  return { level, map, players };
}

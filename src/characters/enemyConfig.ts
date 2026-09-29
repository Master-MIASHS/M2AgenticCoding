// Characters — table de configuration des 6 ennemis (liste fixée pour le projet).
// Données pures, sans Phaser ni classes : un ennemi = mêmes champs, valeurs différentes.

// TODO: remplacer par l'import depuis types/ une fois les interfaces validées (Phase 0).
export interface Abilities {
  canPlaceBomb?: boolean;
  canPassDestructible?: boolean; // Ghost
  canDestroyBlocks?: boolean; // Sprinter
  immuneToOwnExplosion?: boolean; // Bomber
  canTrackPlayer?: boolean; // Titan
  canKickBombs?: boolean;
  canSummonSlimes?: boolean; // Titan
}

export type EnemyType = 'slime' | 'ghost' | 'titan' | 'bomber' | 'sprinter' | 'shielder';

export interface EnemyConfig {
  enemyType: EnemyType;
  speed: number;
  health: number;
  damage: number; // dégâts de contact
  attackRange: number; // portée d'attaque (0 = contact uniquement)
  abilities: Abilities;
  bombCapacity?: number; // seulement si abilities.canPlaceBomb
  bombRange?: number; // seulement si abilities.canPlaceBomb
  size?: number; // taille en cases occupées par côté (Titan : 2 = 2x2)
  shield?: { hp: number; regenSeconds: [number, number] }; // Shielder
}

export const ENEMY_CONFIGS: Record<EnemyType, EnemyConfig> = {
  // Facile — aucune capacité, se distingue uniquement par ses stats
  slime: {
    enemyType: 'slime',
    speed: 0.5,
    health: 1,
    damage: 0.5,
    attackRange: 0,
    abilities: {},
  },
  // Facile — traverse les murs destructibles
  ghost: {
    enemyType: 'ghost',
    speed: 1,
    health: 1,
    damage: 1,
    attackRange: 0,
    abilities: { canPassDestructible: true },
  },
  // Difficile — occupe 2x2 cases, traque le joueur, pose des bombes à portée
  // étendue et invoque des Slimes
  titan: {
    enemyType: 'titan',
    speed: 1.0,
    health: 5,
    damage: 1,
    attackRange: 4, // = bombRange
    abilities: { canPlaceBomb: true, canTrackPlayer: true, canSummonSlimes: true },
    bombCapacity: 1,
    bombRange: 4,
    size: 2,
  },
  // Moyen — pose des bombes, insensible à ses propres explosions
  // Aucun dégât de contact : tous ses dégâts viennent de l'explosion de sa bombe
  bomber: {
    enemyType: 'bomber',
    speed: 1.0,
    health: 1,
    damage: 0,
    attackRange: 0,
    abilities: { canPlaceBomb: true, immuneToOwnExplosion: true },
    bombCapacity: 1,
    bombRange: 2,
  },
  // Difficile — fonce en ligne droite et détruit les blocs sur son passage
  sprinter: {
    enemyType: 'sprinter',
    speed: 2.0,
    health: 1,
    damage: 1,
    attackRange: 0,
    abilities: { canDestroyBlocks: true },
  },
  // Moyen-Difficile — bouclier frontal cassé après 2 coups, régénéré après 5-8 s
  shielder: {
    enemyType: 'shielder',
    speed: 0.5,
    health: 3,
    damage: 1,
    attackRange: 0,
    abilities: {},
    shield: { hp: 2, regenSeconds: [5, 8] },
  },
};

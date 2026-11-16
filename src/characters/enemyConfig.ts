// Characters — table de configuration des 6 ennemis (liste fixée pour le projet).
// Données pures, sans Phaser ni classes : un ennemi = mêmes champs, valeurs différentes.

// TODO: remplacer par l'import depuis types/ une fois les interfaces validées (Phase 0).
//
// Noms et stats alignés avec les bots déjà implémentés par l'équipe IA
// (src/bots/strategies/ sur la branche IA_characters) : 'tracker' et
// 'gardien', pas 'titan'/'shielder' — cf. discussion #103.
export interface Abilities {
  canPlaceBomb?: boolean;
  canPassDestructible?: boolean; // Ghost
  canDestroyBlocks?: boolean; // Sprinter
  immuneToOwnExplosion?: boolean; // Bomber
  canTrackPlayer?: boolean; // Tracker
  canKickBombs?: boolean;
}

export type EnemyType = 'slime' | 'ghost' | 'tracker' | 'bomber' | 'sprinter' | 'gardien';

export interface EnemyConfig {
  enemyType: EnemyType;
  speed: number;
  health: number;
  damage: number; // dégâts de contact (portée toujours 0)
  abilities: Abilities;
  bombCapacity?: number; // seulement si abilities.canPlaceBomb
  bombRange?: number; // portée de l'explosion (cases), seulement si abilities.canPlaceBomb
  bombDamage?: number; // dégâts de l'explosion, seulement si abilities.canPlaceBomb — distinct de damage (contact)
  shield?: { hp: number; regenSeconds: [number, number] }; // Gardien
}

export const ENEMY_CONFIGS: Record<EnemyType, EnemyConfig> = {
  // Facile — aucune capacité, se distingue uniquement par ses stats
  slime: {
    enemyType: 'slime',
    speed: 0.5,
    health: 1,
    damage: 0.5,
    abilities: {},
  },
  // Facile — traverse les murs destructibles
  // speed aligné sur GHOST_STATS (GhostBot.ts, IA_characters) : 0.5, pas 1.
  ghost: {
    enemyType: 'ghost',
    speed: 0.5,
    health: 1,
    damage: 1,
    abilities: { canPassDestructible: true },
  },
  // Moyen — traque en permanence le joueur vivant le plus proche
  tracker: {
    enemyType: 'tracker',
    speed: 1.0,
    health: 1,
    damage: 1,
    abilities: { canTrackPlayer: true },
  },
  // Moyen — pose des bombes, insensible à ses propres explosions
  // Aucun dégât de contact : tous ses dégâts viennent de l'explosion de sa bombe
  bomber: {
    enemyType: 'bomber',
    speed: 1.0,
    health: 1,
    damage: 0,
    abilities: { canPlaceBomb: true, immuneToOwnExplosion: true },
    bombCapacity: 1,
    bombRange: 2,
    bombDamage: 1,
  },
  // Difficile — fonce en ligne droite et détruit les blocs sur son passage
  sprinter: {
    enemyType: 'sprinter',
    speed: 2.0,
    health: 1,
    damage: 1,
    abilities: { canDestroyBlocks: true },
  },
  // Moyen — bouclier frontal cassé après 2 coups, régénéré après 5-8 s
  gardien: {
    enemyType: 'gardien',
    speed: 0.5,
    health: 3,
    damage: 1,
    abilities: {},
    shield: { hp: 2, regenSeconds: [5, 8] },
  },
};

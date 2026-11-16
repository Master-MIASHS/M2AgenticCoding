import type { Player } from '../../types/Player';

/**
 * Personnage (joueur ou ennemi) avec ses points de vie.
 * Modèle pur — aucun Phaser.Sprite ici, le lien passe par le
 * CharacterRenderer côté Rendering.
 */
export interface Character extends Player {
  health: number;
  maxHealth: number;
}

/**
 * Crée un personnage à partir d'un joueur, avec sa vie au maximum.
 * Un personnage mort (`alive: false`) démarre à 0 PV.
 */
export function createCharacter(player: Player, maxHealth: number): Character {
  return { ...player, health: player.alive ? maxHealth : 0, maxHealth };
}

/**
 * Inflige `amount` dégâts au personnage et retourne le personnage mis à jour.
 * La vie ne descend pas sous 0 ; à 0 PV le personnage meurt.
 * Retourne le personnage inchangé s'il est déjà mort ou si `amount <= 0`.
 */
export function applyDamage(character: Character, amount: number): Character {
  if (!character.alive || amount <= 0) {
    return character;
  }
  const health = Math.max(0, character.health - amount);
  return { ...character, health, alive: health > 0 };
}

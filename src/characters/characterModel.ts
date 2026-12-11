import type { Effect } from '../../types/Effect';
import type { Player } from '../../types/Player';

/**
 * Personnage (joueur ou ennemi) avec ses points de vie et les boosts
 * cumulés (capacité de bombe, portée, bouclier, capacités débloquées).
 * Modèle pur — aucun Phaser.Sprite ici, le lien passe par le
 * CharacterRenderer côté Rendering.
 */
export interface Character extends Player {
  health: number;
  maxHealth: number;
  shield?: number;
  // `abilities` et `abilityTimers` sont hérités de `Player` (le Core doit
  // pouvoir les lire sur n'importe quel joueur, pas seulement un Character).
}

/**
 * Crée un personnage à partir d'un joueur, avec sa vie au maximum.
 * Un personnage mort (`alive: false`) démarre à 0 PV.
 * Lève une erreur si `maxHealth` n'est pas un nombre fini strictement positif.
 */
export function createCharacter(player: Player, maxHealth: number): Character {
  if (!Number.isFinite(maxHealth) || maxHealth <= 0) {
    throw new Error(`createCharacter: maxHealth invalide (${maxHealth})`);
  }
  return { ...player, health: player.alive ? maxHealth : 0, maxHealth };
}

/**
 * Inflige `amount` dégâts au personnage et retourne le personnage mis à jour.
 * La vie ne descend pas sous 0 ; à 0 PV le personnage meurt.
 * Des dégâts `Infinity` tuent donc le personnage quelle que soit sa vie.
 * Retourne le personnage inchangé s'il est déjà mort ou si `amount <= 0`.
 * Lève une erreur si `amount` est NaN.
 */
export function applyDamage(character: Character, amount: number): Character {
  if (Number.isNaN(amount)) {
    throw new Error('applyDamage: dégâts invalides (NaN)');
  }
  if (!character.alive || amount <= 0) {
    return character;
  }
  const health = Math.max(0, character.health - amount);
  return { ...character, health, alive: health > 0 };
}

function asNumber(effect: Effect): number {
  if (typeof effect.value !== 'number' || !Number.isFinite(effect.value)) {
    throw new Error(`applyEffect: valeur invalide pour "${effect.stat}" (${String(effect.value)})`);
  }
  return effect.value;
}

/**
 * Applique un effet (boost, soin...) au personnage et retourne le personnage
 * mis à jour. Les stats numériques (`speed`, `bombCapacity`, `bombRange`,
 * `shield`, `health`) s'ajoutent à la valeur courante ; `health` reste borné
 * entre 0 et `maxHealth` (à 0 PV le personnage meurt, comme avec `applyDamage`),
 * les autres stats ne descendent pas sous 0.
 * `ability` débloque la capacité nommée par `effect.value` (ex. `'canKickBombs'`) ;
 * si `duration` est un nombre fini > 0, la capacité est temporaire :
 * `abilityTimers` est posé (rafraîchi) à cette valeur, et c'est `tick()`
 * (Core) qui le décrémentera et expirera la capacité à 0. Sans `duration`
 * (ou avec une durée invalide), la capacité est permanente : aucun timer.
 * Pour les autres stats, `duration` n'est pas géré ici : l'expiration des
 * effets temporaires est à la charge de l'appelant.
 * Retourne le personnage inchangé s'il est mort.
 */
export function applyEffect(character: Character, effect: Effect): Character {
  if (!character.alive) {
    return character;
  }

  switch (effect.stat) {
    case 'health': {
      const health = Math.min(character.maxHealth, Math.max(0, character.health + asNumber(effect)));
      return { ...character, health, alive: health > 0 };
    }
    case 'speed':
      return { ...character, speed: Math.max(0, character.speed + asNumber(effect)) };
    case 'bombCapacity':
      return { ...character, bombCapacity: Math.max(0, (character.bombCapacity ?? 0) + asNumber(effect)) };
    case 'bombRange':
      return { ...character, bombRange: Math.max(0, (character.bombRange ?? 0) + asNumber(effect)) };
    case 'shield':
      return { ...character, shield: Math.max(0, (character.shield ?? 0) + asNumber(effect)) };
    case 'ability': {
      if (typeof effect.value !== 'string') {
        throw new Error(`applyEffect: valeur invalide pour "ability" (${String(effect.value)})`);
      }
      const abilities = { ...character.abilities, [effect.value]: true };
      // Capacité permanente (pas de durée valide) : pas de timer — et le
      // timer d'une application temporaire précédente de la même capacité
      // est SUPPRIMÉ, sinon `tick()` (Core) l'expirerait et désactiverait la
      // capacité devenue permanente.
      if (
        typeof effect.duration !== 'number' ||
        !Number.isFinite(effect.duration) ||
        effect.duration <= 0
      ) {
        if (!character.abilityTimers || !(effect.value in character.abilityTimers)) {
          return { ...character, abilities };
        }
        const abilityTimers = { ...character.abilityTimers };
        delete abilityTimers[effect.value];
        // Comme dans `tickAbilityTimers` (Core) : table vide omise.
        const remaining = Object.keys(abilityTimers).length > 0 ? abilityTimers : undefined;
        return { ...character, abilities, abilityTimers: remaining };
      }
      // Capacité temporaire : le timer est posé, et rafraîchi à chaque
      // re-application (re-ramassage du boost, discussion #6). `tick()`
      // (Core) le décrémentera et expirera la capacité à 0.
      const abilityTimers = { ...character.abilityTimers, [effect.value]: effect.duration };
      return { ...character, abilities, abilityTimers };
    }
  }
}

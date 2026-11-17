import type { Effect } from '../../types/Effect';
import type { Item } from '../../types/Item';

/**
 * Configuration centrale de l'équipe Bombs / Objects (tâche 1.1, issue #87).
 *
 * Données pures — aucun Svelte, aucun Phaser (voir AGENT.md : le core est du
 * TypeScript pur). Toutes les valeurs par défaut des bombes et des items sont
 * centralisées ici pour pouvoir équilibrer le jeu sans toucher à la logique :
 *
 * - Le Core (`src/core/actions.ts`) garde pour l'instant ses constantes
 *   privées (`BOMB_FUSION = 3`, `BOMB_RANGE = 3`) : elles doivent rester
 *   synchronisées avec ce fichier jusqu'à ce que le Core lise cette config
 *   (voir issue #87 et discussion #6).
 * - Le Rendering pourra lire la durée de mèche ici (adaptateur temporaire :
 *   `src/render/adapters/fuseDuration.ts`).
 * - Les ennemis (Characters) surchargent ces valeurs par défaut avec leurs
 *   propres `bombStats` (décision actée dans la discussion #6).
 *
 * Les timers et durées sont exprimés en **ticks** : `Bomb.timer` est
 * décrémenté à chaque appel de `tick()` (voir `types/Bomb.ts`).
 */

// ── Bombes ───────────────────────────────────────────────────────────────

/** Durée de la mèche, en ticks. Doit correspondre au `BOMB_FUSION` du Core. */
export const BOMB_FUSION_TICKS = 3;

/** Portée d'explosion par défaut, en cases de chaque côté du centre. */
export const BOMB_DEFAULT_RANGE = 3;

/**
 * Dégâts d'explosion par défaut. Utilisé quand le poseur ne définit pas
 * `bombStats.bombDamage` (copié dans `Bomb.damage` à la pose).
 */
export const BOMB_DEFAULT_DAMAGE = 1;

/**
 * Nombre maximum de bombes posées en même temps par un joueur (consommé par
 * `placeBomb` côté Core, accord point 3 de #29).
 */
export const BOMB_MAX_PER_PLAYER = 1;

/**
 * Sémantiques des stats de bombe — **valeurs absolues, pas des bonus** :
 * `Player.bombRange`, `Player.bombCapacity` et `bombStats.bombDamage`
 * (Characters) contiennent la valeur finale de la stat. Quand un champ est
 * absent, la valeur par défaut de cette config s'applique :
 *
 * - portée : `stats.bombRange ?? BOMB_DEFAULT_RANGE`
 * - dégâts : `stats.bombDamage ?? BOMB_DEFAULT_DAMAGE`
 * - bombes simultanées : `player.bombCapacity ?? BOMB_MAX_PER_PLAYER`
 *
 * Les noms reprennent `Effect.stat` (`bombRange` / `bombCapacity`) pour qu'un
 * boost modifie directement le champ du même nom (voir `types/Player.ts`).
 */

/**
 * Durée de vie d'une explosion : en V1 les explosions sont transitoires —
 * elles n'existent que pendant le tick où la bombe explose (voir
 * `types/Explosion.ts`), d'où une durée d'un tick.
 */
export const EXPLOSION_LIFETIME_TICKS = 1;

// ── Items / boosts ───────────────────────────────────────────────────────

/** Probabilité qu'un bloc détruit lâche un item (0..1). */
export const ITEM_DROP_CHANCE = 0.35;

/**
 * Durée avant disparition d'un item posé, en ticks.
 * `undefined` = l'item reste jusqu'au ramassage : dans `types/Item.ts`, c'est
 * l'absence de `despawnTimer` qui le signifie, un `0` posé par erreur ferait
 * disparaître l'item au tick suivant.
 */
export const ITEM_DESPAWN_TICKS: number | undefined = undefined;

/**
 * Poids relatifs du type d'item lâché à la destruction d'un bloc (tâche
 * 3.2) : un boost tombe environ 3 fois plus souvent qu'un cœur.
 */
export const ITEM_DROP_WEIGHTS: Record<Item['itemType'], number> = {
  boost: 3,
  heart: 1,
};

/**
 * Durée par défaut des effets temporaires, en ticks
 * (`Effect.duration` ; absente de cette table = permanent).
 *
 * Décision d'équipe (revue de #160, 2026-11-17) : `bombCapacity` et
 * `bombRange` sont **permanents** (Bomberman classique, cohérent avec #158),
 * ils sont donc absents ici. `health` est instantanée.
 */
export const EFFECT_DURATIONS = {
  speed: 15,
  shield: 15,
  ability: 10,
} as const satisfies Partial<Record<Effect['stat'], number>>;

import type { Effect } from '../../types/Effect';
import type { SuddenDeathConfig } from '../../types/GameState';
import type { Item } from '../../types/Item';

/**
 * Configuration centrale de l'équipe Bombs / Objects (tâche 1.1, issue #87).
 *
 * Données pures — aucun Svelte, aucun Phaser (voir AGENT.md : le core est du
 * TypeScript pur). Toutes les valeurs par défaut des bombes et des items sont
 * centralisées ici pour pouvoir équilibrer le jeu sans toucher à la logique :
 *
 * - Le Core lit directement cette config, sans constante privée en double :
 *   `placeBomb` (`src/core/actions.ts`) y prend la mèche, les dégâts, la
 *   portée et la capacité par défaut (#202, #272), et le ramassage d'items
 *   (`movePlayer`) y prend la valeur de départ d'une stat absente avant
 *   d'appliquer un boost ou un cœur.
 * - Le Rendering pourra lire la durée de mèche ici (adaptateur temporaire :
 *   `src/render/adapters/fuseDuration.ts`).
 * - Les ennemis (Characters) surchargent ces valeurs par défaut avec leurs
 *   propres `bombStats` (décision actée dans la discussion #6).
 *
 * Les timers et durées sont exprimés en **ticks** : `Bomb.timer` est
 * décrémenté à chaque appel de `tick()` (voir `types/Bomb.ts`).
 */

// ── Bombes ───────────────────────────────────────────────────────────────

/** Durée de la mèche, en ticks (`Bomb.timer` posé par `placeBomb`). */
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

// ── Joueurs ──────────────────────────────────────────────────────────────

/**
 * Points de vie de base d'un joueur, dans tous les modes (décision de jeu
 * actée). C'est le plafond qu'un cœur ramassé ne dépasse jamais quand le
 * joueur n'a pas de `maxHealth`. Les joueurs ne reçoivent pas encore ces
 * 3 PV au départ de la partie : `createInitialState` ne les remplit pas.
 */
export const PLAYER_MAX_HEALTH = 3;

/**
 * Invincibilité après CHAQUE dégât subi par un joueur (contact avec un
 * ennemi ou explosion), en **millisecondes** (décision de jeu actée) :
 * pendant ce temps, aucun dégât. Posée dans `Player.invincibleMs` par
 * `resolveGameRules`, décrémentée par `advanceTime` (Core). Exprimée en ms,
 * pas en ticks : un tick (1 s) est trop grossier pour 1,5 s.
 */
export const INVINCIBILITY_MS = 1500;

/**
 * Pas du temps fin, en millisecondes : le GameController appelle
 * `advanceTime(state, ADVANCE_TIME_MS)` à cet intervalle, en plus du tick.
 */
export const ADVANCE_TIME_MS = 100;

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
 * disparaître l'item au tick suivant. Quand une valeur est fixée, le Core
 * la pose en `despawnTimer` sur chaque item lâché par une caisse ; `tick()`
 * la décrémente et retire l'item à 0 (`removedItems`, raison `'expired'`).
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
 *
 * Expiration en jeu (Core) : `ability` via `Player.abilityTimers`, `speed`
 * et `shield` via `Player.boostTimers` (la stat reprend sa valeur d'avant
 * le boost). Re-ramasser un boost actif rafraîchit sa durée sans cumuler.
 */
export const EFFECT_DURATIONS = {
  speed: 15,
  shield: 15,
  ability: 10,
} as const satisfies Partial<Record<Effect['stat'], number>>;

// ── Mort subite (opt-in) ─────────────────────────────────────────────────

/** Tick de la première case annoncée par la mort subite : 120 ticks = 2 min. */
export const SUDDEN_DEATH_START_TICKS = 120;

/** Ticks entre deux cases annoncées (une case par pas). */
export const SUDDEN_DEATH_STEP_TICKS = 1;

/** Ticks pendant lesquels une case reste annoncée avant que son mur tombe. */
export const SUDDEN_DEATH_WARNING_TICKS = 3;

/**
 * Réglage par défaut de la mort subite, à passer tel quel à
 * `createInitialState(map, players, enemies, { suddenDeath: DEFAULT_SUDDEN_DEATH })`.
 * Absente de l'état = inactive (règle complète : `SuddenDeathConfig`).
 */
export const DEFAULT_SUDDEN_DEATH: SuddenDeathConfig = {
  startTick: SUDDEN_DEATH_START_TICKS,
  stepTicks: SUDDEN_DEATH_STEP_TICKS,
  warningTicks: SUDDEN_DEATH_WARNING_TICKS,
};

// ── Caisses spéciales (opt-in, `GameState.crateContents`) ────────────────

/** Mèche, en ticks, de la bombe qui apparaît à la destruction d'une caisse piégée. */
export const TRAP_BOMB_FUSE_TICKS = 2;

/** `ownerId` des bombes de caisse piégée (pas un joueur : rien n'est attribué). */
export const TRAP_OWNER_ID = 'trap';

/**
 * Proportion des caisses piégées choisies par `planCrateContents`
 * (arrondie à l'entier le plus proche, sur le nombre total de caisses).
 */
export const TRAP_CRATE_RATIO = 0.1;

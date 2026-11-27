import type Phaser from 'phaser';
import type { GameState } from '../../types/GameState';

/** Clés des sons dans le cache audio de Phaser, préchargés par preloadAudio(). */
export const AUDIO_KEYS = {
  bombPlaced: 'bomb-placed',
  explosion: 'explosion',
  playerDeath: 'player-death',
} as const;

export type AudioCue = (typeof AUDIO_KEYS)[keyof typeof AUDIO_KEYS];

/** Fichiers générés par src/render/sounds/generate-sounds.mjs. */
export const AUDIO_ASSET_PATHS: Record<AudioCue, string> = {
  [AUDIO_KEYS.bombPlaced]: '/assets/sfx-bomb-placed.wav',
  [AUDIO_KEYS.explosion]: '/assets/sfx-explosion.wav',
  [AUDIO_KEYS.playerDeath]: '/assets/sfx-player-death.wav',
};

/** Charge chaque son de AUDIO_KEYS qui n'est pas déjà dans le cache audio. */
export function preloadAudio(scene: Phaser.Scene): void {
  for (const key of Object.values(AUDIO_KEYS)) {
    if (!scene.cache.audio.exists(key)) {
      scene.load.audio(key, AUDIO_ASSET_PATHS[key]);
    }
  }
}

// TODO: ramassage de bonus — un bonus qui disparaît de `GameState.items` a pu être
// ramassé ou expiré (`despawnTimer`), et l'état ne permet pas de les distinguer.
// Ajouter la clé et la détection quand l'état exposera la cause de la disparition.

/**
 * Compare deux états successifs et retourne les sons à jouer (fonction pure, sans Phaser).
 * Sans état précédent, rien n'est joué : le premier état sert uniquement de référence.
 */
export function detectAudioCues(prev: GameState | null, next: GameState): AudioCue[] {
  if (!prev) return [];

  const cues: AudioCue[] = [];

  const knownBombs = new Set(prev.bombs.map((b) => b.id));
  for (const bomb of next.bombs) {
    if (!knownBombs.has(bomb.id)) cues.push(AUDIO_KEYS.bombPlaced);
  }

  const knownExplosions = new Set(prev.explosions.map((e) => e.id));
  for (const explosion of next.explosions) {
    if (!knownExplosions.has(explosion.id)) cues.push(AUDIO_KEYS.explosion);
  }

  const wasAlive = new Map(prev.players.map((p) => [p.id, p.alive]));
  for (const player of next.players) {
    if (wasAlive.get(player.id) === true && !player.alive) cues.push(AUDIO_KEYS.playerDeath);
  }

  return [...new Set(cues)];
}

/**
 * Gestionnaire audio : reçoit chaque nouveau GameState, joue les sons correspondant aux
 * changements. Ne modifie jamais l'état et n'écoute aucun input.
 */
export class AudioManager {
  private previous: GameState | null = null;

  constructor(private readonly scene: Phaser.Scene) {}

  update(state: GameState): void {
    const cues = detectAudioCues(this.previous, state);
    this.previous = state;
    for (const cue of cues) this.play(cue);
  }

  destroy(): void {
    this.previous = null;
  }

  private play(key: AudioCue): void {
    // Son non chargé : ignoré sans erreur.
    if (!this.scene.cache.audio.exists(key)) return;
    this.scene.sound.play(key);
  }
}

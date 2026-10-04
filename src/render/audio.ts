import type Phaser from 'phaser';
import type { GameState } from '../../types/GameState';

/** Clés audio attendues dans le cache Phaser (chargées par BootScene quand les fichiers existeront). */
export const AUDIO_KEYS = {
  bombPlaced: 'bomb-placed',
  explosion: 'explosion',
  playerDeath: 'player-death',
} as const;

export type AudioCue = (typeof AUDIO_KEYS)[keyof typeof AUDIO_KEYS];

// TODO: ramassage de bonus — GameState ne représente pas les bonus (pas de `items`,
// pas de TileType.ITEM). Ajouter la clé et la détection quand l'équipe Core/Objects
// aura figé cette interface.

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

  return cues;
}

/**
 * Gestionnaire audio : reçoit chaque nouvel GameState, joue les sons correspondant aux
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
    // Son absent (public/assets/ vide pour l'instant) : on ignore sans erreur.
    if (!this.scene.cache.audio.exists(key)) return;
    this.scene.sound.play(key);
  }
}

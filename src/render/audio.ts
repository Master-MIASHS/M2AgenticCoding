import type Phaser from 'phaser';
import type { GameState, GameStatus } from '../../types/GameState';
import { assetPath } from './assetPath';

/** Clés des sons dans le cache audio de Phaser, préchargés par preloadAudio(). */
export const AUDIO_KEYS = {
  bombPlaced: 'bomb-placed',
  explosion: 'explosion',
  playerDeath: 'player-death',
} as const;

export type AudioCue = (typeof AUDIO_KEYS)[keyof typeof AUDIO_KEYS];

/** Fichiers générés par src/render/sounds/generate-sounds.mjs. */
export const AUDIO_ASSET_PATHS: Record<AudioCue, string> = {
  [AUDIO_KEYS.bombPlaced]: assetPath('sfx-bomb-placed.wav'),
  [AUDIO_KEYS.explosion]: assetPath('sfx-explosion.wav'),
  [AUDIO_KEYS.playerDeath]: assetPath('sfx-player-death.wav'),
};

/** Musique de fond, jouée en boucle pendant la partie (générée par le même script). */
export const MUSIC_KEY = 'music-theme';
export const MUSIC_ASSET_PATH = assetPath('music-theme.wav');
// Multiplié par le volume global du joueur : la musique reste sous les effets sonores.
export const MUSIC_VOLUME = 0.3;

/** Charge chaque son de AUDIO_KEYS et la musique, sauf ceux déjà dans le cache audio. */
export function preloadAudio(scene: Phaser.Scene): void {
  const assets: [string, string][] = [
    ...Object.values(AUDIO_KEYS).map((key): [string, string] => [key, AUDIO_ASSET_PATHS[key]]),
    [MUSIC_KEY, MUSIC_ASSET_PATH],
  ];
  for (const [key, path] of assets) {
    if (!scene.cache.audio.exists(key)) {
      scene.load.audio(key, path);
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
 * changements et la musique tant que la partie est en cours. Ne modifie jamais l'état et
 * n'écoute aucun input.
 */
export class AudioManager {
  private previous: GameState | null = null;
  private music: Phaser.Sound.BaseSound | null = null;

  constructor(private readonly scene: Phaser.Scene) {}

  update(state: GameState): void {
    const cues = detectAudioCues(this.previous, state);
    this.previous = state;
    this.updateMusic(state.status);
    for (const cue of cues) this.play(cue);
  }

  destroy(): void {
    this.previous = null;
    this.stopMusic();
  }

  // Le dernier état d'une partie arrive avant l'écran de fin : la musique s'arrête là,
  // sans couper l'explosion ni la mort de ce même état, qui sont des sons séparés.
  private updateMusic(status: GameStatus): void {
    if (status !== 'playing') {
      this.stopMusic();
      return;
    }
    if (this.music || !this.scene.cache.audio.exists(MUSIC_KEY)) return;
    this.music = this.scene.sound.add(MUSIC_KEY, { loop: true, volume: MUSIC_VOLUME });
    this.music.play();
  }

  private stopMusic(): void {
    this.music?.stop();
    this.music?.destroy();
    this.music = null;
  }

  private play(key: AudioCue): void {
    // Son non chargé : ignoré sans erreur.
    if (!this.scene.cache.audio.exists(key)) return;
    this.scene.sound.play(key);
  }
}

import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { AUDIO_KEYS, AudioManager, detectAudioCues } from '../audio';
import type { GameState } from '../../../types/GameState';
import { TileType } from '../../../types/Map';

const makeState = (overrides: Partial<GameState> = {}): GameState => ({
  map: { width: 1, height: 1, tiles: [[TileType.FLOOR]], spawnPoints: [] },
  players: [{ id: 'p1', position: { x: 0, y: 0 }, direction: 'down', speed: 1, alive: true }],
  bombs: [],
  explosions: [],
  status: 'playing',
  ...overrides,
});

const bomb = { id: 'b1', ownerId: 'p1', position: { x: 0, y: 0 }, range: 2, timer: 3 };

describe('detectAudioCues', () => {
  it('ne joue rien pour le premier état', () => {
    expect(detectAudioCues(null, makeState({ bombs: [bomb] }))).toEqual([]);
  });

  it('détecte la pose d’une bombe, une seule fois', () => {
    const prev = makeState();
    const next = makeState({ bombs: [bomb] });
    expect(detectAudioCues(prev, next)).toEqual([AUDIO_KEYS.bombPlaced]);
    expect(detectAudioCues(next, next)).toEqual([]);
  });

  it('détecte une nouvelle explosion', () => {
    const prev = makeState({ bombs: [bomb] });
    const next = makeState({ explosions: [{ id: 'e1', position: { x: 0, y: 0 }, range: 2 }] });
    expect(detectAudioCues(prev, next)).toEqual([AUDIO_KEYS.explosion]);
  });

  it('détecte la mort d’un joueur seulement au passage alive true → false', () => {
    const alive = makeState();
    const dead = makeState({ players: [{ ...alive.players[0], alive: false }] });
    expect(detectAudioCues(alive, dead)).toEqual([AUDIO_KEYS.playerDeath]);
    expect(detectAudioCues(dead, dead)).toEqual([]);
  });

  it('ne renvoie qu’une clé pour deux explosions simultanées', () => {
    const prev = makeState();
    const next = makeState({
      explosions: [
        { id: 'e1', position: { x: 0, y: 0 }, range: 2 },
        { id: 'e2', position: { x: 0, y: 0 }, range: 2 },
      ],
    });
    expect(detectAudioCues(prev, next)).toEqual([AUDIO_KEYS.explosion]);
  });

  it('ne renvoie qu’une clé pour deux bombes posées simultanément', () => {
    const prev = makeState();
    const next = makeState({ bombs: [bomb, { ...bomb, id: 'b2' }] });
    expect(detectAudioCues(prev, next)).toEqual([AUDIO_KEYS.bombPlaced]);
  });
});

const makeScene = (loaded: string[]) => {
  const scene = {
    cache: { audio: { exists: vi.fn((key: string) => loaded.includes(key)) } },
    sound: { play: vi.fn() },
  };
  return { scene, manager: new AudioManager(scene as unknown as Phaser.Scene) };
};

describe('AudioManager', () => {
  it('ne joue rien au premier update()', () => {
    const { scene, manager } = makeScene([AUDIO_KEYS.bombPlaced]);
    manager.update(makeState({ bombs: [bomb] }));
    expect(scene.sound.play).not.toHaveBeenCalled();
  });

  it('joue une clé chargée avec sound.play', () => {
    const { scene, manager } = makeScene([AUDIO_KEYS.bombPlaced]);
    manager.update(makeState());
    manager.update(makeState({ bombs: [bomb] }));
    expect(scene.sound.play).toHaveBeenCalledTimes(1);
    expect(scene.sound.play).toHaveBeenCalledWith(AUDIO_KEYS.bombPlaced);
  });

  it('ignore sans erreur une clé non chargée', () => {
    const { scene, manager } = makeScene([]);
    manager.update(makeState());
    expect(() => manager.update(makeState({ bombs: [bomb] }))).not.toThrow();
    expect(scene.cache.audio.exists).toHaveBeenCalledWith(AUDIO_KEYS.bombPlaced);
    expect(scene.sound.play).not.toHaveBeenCalled();
  });

  it('ne joue rien au update() qui suit destroy()', () => {
    const { scene, manager } = makeScene([AUDIO_KEYS.bombPlaced]);
    manager.update(makeState());
    manager.destroy();
    manager.update(makeState({ bombs: [bomb] }));
    expect(scene.sound.play).not.toHaveBeenCalled();
  });
});

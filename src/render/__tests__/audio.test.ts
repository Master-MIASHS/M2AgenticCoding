import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import {
  AUDIO_KEYS,
  AudioManager,
  MUSIC_ASSET_PATH,
  MUSIC_KEY,
  MUSIC_VOLUME,
  detectAudioCues,
  preloadAudio,
} from '../audio';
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
  const music = { play: vi.fn(), stop: vi.fn(), destroy: vi.fn() };
  const scene = {
    cache: { audio: { exists: vi.fn((key: string) => loaded.includes(key)) } },
    sound: { play: vi.fn(), add: vi.fn(() => music) },
  };
  return { scene, music, manager: new AudioManager(scene as unknown as Phaser.Scene) };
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

const makeLoadingScene = (cached: string[]) => {
  const scene = {
    cache: { audio: { exists: vi.fn((key: string) => cached.includes(key)) } },
    load: { audio: vi.fn() },
  };
  preloadAudio(scene as unknown as Phaser.Scene);
  return scene;
};

describe('AudioManager : musique de fond', () => {
  const lastState = makeState({
    status: 'lost',
    players: [{ id: 'p1', position: { x: 0, y: 0 }, direction: 'down', speed: 1, alive: false }],
  });

  it('lance la musique en boucle, à volume bas, dès le premier état de partie', () => {
    const { scene, music, manager } = makeScene([MUSIC_KEY]);
    manager.update(makeState());
    expect(scene.sound.add).toHaveBeenCalledWith(MUSIC_KEY, { loop: true, volume: MUSIC_VOLUME });
    expect(MUSIC_VOLUME).toBeLessThan(1);
    expect(music.play).toHaveBeenCalledTimes(1);
  });

  it('ne relance pas la musique aux états suivants', () => {
    const { scene, music, manager } = makeScene([MUSIC_KEY]);
    manager.update(makeState());
    manager.update(makeState({ bombs: [bomb] }));
    expect(scene.sound.add).toHaveBeenCalledTimes(1);
    expect(music.play).toHaveBeenCalledTimes(1);
  });

  it('arrête la musique en fin de partie, sans couper la mort du même état', () => {
    const { scene, music, manager } = makeScene([MUSIC_KEY, AUDIO_KEYS.playerDeath]);
    manager.update(makeState());
    manager.update(lastState);
    expect(music.stop).toHaveBeenCalledTimes(1);
    expect(music.destroy).toHaveBeenCalledTimes(1);
    expect(scene.sound.play).toHaveBeenCalledWith(AUDIO_KEYS.playerDeath);
  });

  it('arrête la musique au destroy()', () => {
    const { music, manager } = makeScene([MUSIC_KEY]);
    manager.update(makeState());
    manager.destroy();
    expect(music.stop).toHaveBeenCalledTimes(1);
    expect(music.destroy).toHaveBeenCalledTimes(1);
  });

  it('ignore sans erreur une musique non chargée', () => {
    const { scene, manager } = makeScene([]);
    expect(() => manager.update(makeState())).not.toThrow();
    expect(scene.sound.add).not.toHaveBeenCalled();
  });
});

describe('preloadAudio', () => {
  it('charge les trois sons et la musique', () => {
    const { load } = makeLoadingScene([]);
    expect(load.audio.mock.calls.map(([key]) => key).sort()).toEqual(
      [...Object.values(AUDIO_KEYS), MUSIC_KEY].sort(),
    );
    expect(load.audio).toHaveBeenCalledWith(MUSIC_KEY, MUSIC_ASSET_PATH);
  });

  it('ne recharge pas une clé déjà présente dans le cache', () => {
    const { load } = makeLoadingScene([AUDIO_KEYS.explosion, MUSIC_KEY]);
    expect(load.audio).toHaveBeenCalledTimes(2);
    expect(load.audio).not.toHaveBeenCalledWith(AUDIO_KEYS.explosion, expect.anything());
    expect(load.audio).not.toHaveBeenCalledWith(MUSIC_KEY, expect.anything());
  });

  it('référence des fichiers WAV présents dans public/assets/', () => {
    const publicDir = fileURLToPath(new URL('../../../public', import.meta.url));
    const paths = makeLoadingScene([]).load.audio.mock.calls.map(([, path]) => path as string);
    expect(paths).toHaveLength(4);
    for (const path of paths) {
      const file = join(publicDir, path);
      expect(existsSync(file), file).toBe(true);
      const header = readFileSync(file).subarray(0, 12);
      expect(header.toString('ascii', 0, 4)).toBe('RIFF');
      expect(header.toString('ascii', 8, 12)).toBe('WAVE');
    }
  });

  it('fournit une musique WAV mono 22 050 Hz 16 bits de 16 à 24 s, nulle à la jonction de boucle', () => {
    const file = join(fileURLToPath(new URL('../../../public', import.meta.url)), MUSIC_ASSET_PATH);
    const bytes = readFileSync(file);
    expect(bytes.readUInt16LE(22)).toBe(1);
    expect(bytes.readUInt32LE(24)).toBe(22050);
    expect(bytes.readUInt16LE(34)).toBe(16);
    const seconds = bytes.readUInt32LE(40) / (22050 * 2);
    expect(seconds).toBeGreaterThanOrEqual(16);
    expect(seconds).toBeLessThanOrEqual(24);
    // En-tête de 44 octets : le premier et le dernier échantillon se suivent quand la musique boucle.
    expect(bytes.readInt16LE(44)).toBe(0);
    expect(bytes.readInt16LE(bytes.length - 2)).toBe(0);
  });
});

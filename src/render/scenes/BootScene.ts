import Phaser from 'phaser';

export const BOOT_SCENE_KEY = 'BootScene';
export const GAME_SCENE_KEY = 'GameScene';

interface SpritesheetAsset {
  key: string;
  path: string;
  frameWidth: number;
  frameHeight: number;
}

interface FileAsset {
  key: string;
  path: string;
}

// Manifest des assets servis depuis public/assets/. Ajouter une entrée ici
// quand le fichier correspondant est déposé (un fichier absent ferait échouer le chargement).
const ASSETS_BASE_PATH = 'assets/';

const SPRITESHEETS: SpritesheetAsset[] = [
  // { key: 'player', path: 'sprites/player.png', frameWidth: 32, frameHeight: 32 },
];

const TILES: FileAsset[] = [
  // { key: 'tiles', path: 'tiles/tiles.png' },
];

const SOUNDS: FileAsset[] = [
  // { key: 'explosion', path: 'sounds/explosion.ogg' },
];

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: BOOT_SCENE_KEY });
  }

  preload(): void {
    this.load.setPath(ASSETS_BASE_PATH);

    for (const { key, path, frameWidth, frameHeight } of SPRITESHEETS) {
      this.load.spritesheet(key, path, { frameWidth, frameHeight });
    }
    for (const { key, path } of TILES) {
      this.load.image(key, path);
    }
    for (const { key, path } of SOUNDS) {
      this.load.audio(key, path);
    }
  }

  create(): void {
    this.scene.start(GAME_SCENE_KEY);
  }
}
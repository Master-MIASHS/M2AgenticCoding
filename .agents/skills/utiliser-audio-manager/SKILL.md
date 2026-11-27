---
name: utiliser-audio-manager
description: "Utiliser, brancher, tester ou étendre l'AudioManager Phaser de BOOM! (src/render/audio.ts) qui joue les effets sonores à partir des changements du GameState. À utiliser pour ajouter un son, le déclencher ou l'intégrer dans une scène, pas pour régler le volume du joueur ni modifier les règles Core."
---

# Compétence : utiliser AudioManager

**Rôle de l'agent :** jouer le bon son au bon moment en lisant seulement le `GameState`,
sans jamais le modifier, et brancher l'audio dans une scène sans casser le cycle de vie
des autres renderers.

## 1. API

Tout se trouve dans `src/render/audio.ts` :

```ts
preloadAudio(scene)              // charge les 3 sons, sauf ceux déjà dans scene.cache.audio
detectAudioCues(prev, next)      // fonction pure : sons à jouer entre deux GameState
const audio = new AudioManager(scene)
audio.update(state)              // compare au state précédent et joue les sons
audio.destroy()                  // oublie le state précédent
```

- `detectAudioCues` renvoie au plus une fois chaque clé par appel :
  `bomb-placed` (nouvel `id` dans `bombs`), `explosion` (nouvel `id` dans `explosions`),
  `player-death` (joueur passé de `alive: true` à `false`).
- Sans état précédent (`prev === null`), elle renvoie `[]` : le premier state sert de référence.
  Le premier `update()` ne joue donc rien, ni le premier après `destroy()`.
- `AudioManager` joue chaque clé avec `scene.sound.play(key)`.
- Les clés sont dans `AUDIO_KEYS`, les fichiers dans `AUDIO_ASSET_PATHS`
  (`/assets/sfx-*.wav`, servis depuis `public/assets/`).

## 2. Branchement dans GameScene

C'est déjà fait dans `src/render/scenes/GameScene.ts`. `GameScene.ts` est partagé : préserver
tous les renderers et leurs appels existants.

```ts
preload()        { /* préchargements existants */ preloadAudio(this) }
create()         { /* renderers existants */ this.audioManager = new AudioManager(this) }
setGameState(s)  { /* lignes existantes */ this.audioManager?.update(s) }
shutdown()       { /* nettoyages existants */ this.audioManager?.destroy(); this.audioManager = undefined }
```

Appeler `update(state)` dans `setGameState()`, **jamais dans `update()`** : une explosion ne
reste dans l'état que pendant un tick, et serait manquée si plusieurs states arrivaient entre
deux frames.

## 3. Ajouter un son

1. Mettre le fichier dans `public/assets/` (ex. `sfx-mon-son.wav`). Les sons actuels sont
   générés par `src/render/sounds/generate-sounds.mjs` : ajouter une fonction de synthèse et une
   entrée dans sa liste `SOUNDS`, puis lancer `node src/render/sounds/generate-sounds.mjs`.
   Le README du dossier explique la régénération, les repères de niveau et le remplacement par
   un fichier CC0 sous le même nom.
2. Ajouter la clé dans `AUDIO_KEYS`.
3. Ajouter le chemin dans `AUDIO_ASSET_PATHS` (TypeScript l'exige pour chaque clé).
4. Ajouter la règle de détection dans `detectAudioCues`, à partir de champs du `GameState`.
5. Tester dans `src/render/__tests__/audio.test.ts` : la détection, et le test des fichiers
   WAV, qui attend aujourd'hui exactement 3 chemins.

## 4. Règles

- L'audio ne modifie jamais le `GameState` et n'écoute aucun input.
- Le volume et le mute sont globaux : `src/app/soundSettings.svelte.ts` (équipe Svelte), appliqué
  dans `BomberGame.svelte` via `game.sound.volume` et `game.sound.mute`. Ne pas les gérer dans
  l'AudioManager.
- Un son non chargé est ignoré sans erreur (`scene.cache.audio.exists(key)` est vérifié avant
  de jouer).
- Ne pas redéclarer `GameState` ni ses sous-types : importer depuis `types/`.

## 5. Piège connu : ramassage de bonus

Il n'y a pas encore de son de bonus (voir le TODO dans `audio.ts`). Un bonus qui disparaît de
`GameState.items` a pu être ramassé ou avoir expiré (`despawnTimer`), et l'état ne permet pas de
les distinguer. Ne pas deviner : attendre que le `GameState` expose la cause de la disparition.

## 6. Tests et validation

- `src/render/__tests__/audio.test.ts` : `detectAudioCues`, `AudioManager` avec une fausse scène,
  `preloadAudio` et présence des fichiers WAV.
- `src/render/scenes/__tests__/GameScene.audio.test.ts` : préchargement, création, transmission
  des states et destruction de l'AudioManager.

```bash
npm run lint
npm run check
npm run test
npm run build
```

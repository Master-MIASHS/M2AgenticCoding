# Effets sonores du rendu

Les sons joués par `AudioManager` (`src/render/audio.ts`) sont **générés par `generate-sounds.mjs`**. Pour les changer, on modifie le script puis on les régénère : un fichier retouché à la main serait écrasé à la génération suivante.

## Fichiers

Tous dans `public/assets/`, en WAV PCM 16 bits, mono, 22050 Hz, crête à 0,7, avec un fondu de 5 ms au début et à la fin pour éviter les clics.

| Fichier | Clé audio (`AUDIO_KEYS`) | Durée | Son |
| --- | --- | --- | --- |
| `sfx-bomb-placed.wav` | `bomb-placed` | 0,15 s | petit bip montant |
| `sfx-explosion.wav` | `explosion` | 0,9 s | grondement grave descendant, avec un souffle qui s'éteint |
| `sfx-player-death.wav` | `player-death` | 0,7 s | ton descendant avec un léger vibrato |

## Régénérer

Depuis la racine du dépôt, avec Node.js ; aucune dépendance à installer :

```bash
node src/render/sounds/generate-sounds.mjs
```

La génération est déterministe : sans modification du script, `git status` ne doit montrer aucun WAV modifié. Le souffle de l'explosion n'utilise pas d'aléatoire : c'est une somme de sinusoïdes à fréquences inharmoniques qui s'éteignent vite.

## Licence

Ces sons sont originaux : ils sont entièrement synthétisés par le script, sans aucun échantillon externe.

## Remplacer par des sons externes

Un son peut être remplacé par un fichier externe, de préférence sous licence CC0, par exemple chez Kenney ou sur OpenGameArt. Il suffit de le déposer dans `public/assets/` **sous le même nom** : `preloadAudio` charge les fichiers par leur nom, aucun code ne change. Pour un autre format (`.ogg`, `.mp3`), il faut aussi changer le chemin dans `src/render/audio.ts`.

Une fois un son remplacé, ne relance plus le script sans retirer ce son de la liste `SOUNDS` de `generate-sounds.mjs` : il écraserait le fichier externe.

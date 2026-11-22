# Effets sonores du rendu

Les sons joués par `AudioManager` (`src/render/audio.ts`) sont **générés par `generate-sounds.mjs`**. Pour les changer, on modifie le script puis on les régénère : un fichier retouché à la main serait écrasé à la génération suivante.

## Fichiers

Tous dans `public/assets/`, en WAV PCM 16 bits, mono, 22050 Hz, crête à 0,7, avec un fondu de 5 ms au début et à la fin pour éviter les clics.

| Fichier | Clé audio (`AUDIO_KEYS`) | Durée | Son |
| --- | --- | --- | --- |
| `sfx-bomb-placed.wav` | `bomb-placed` | 0,15 s | petit bip montant, de 660 à 1320 Hz |
| `sfx-explosion.wav` | `explosion` | 0,9 s | claquement aigu bref (1,5 à 6 kHz), puis souffle médium (200 Hz à 3 kHz) qui s'éteint lentement, sur un grondement qui descend de 180 à 70 Hz avec ses harmoniques 2 et 3 |
| `sfx-player-death.wav` | `player-death` | 0,7 s | 120 ms de silence, puis ton descendant de 620 à 210 Hz avec un léger vibrato |

### Pensés pour un petit haut-parleur

Un haut-parleur de portable ou de téléphone ne restitue presque rien sous 150 Hz. Les sons sont donc réglés pour que :

- moins de 40 % de l'énergie de l'explosion soit sous 150 Hz (environ 3 % aujourd'hui) ;
- l'explosion et la mort aient, sur leurs 300 premières ms, un niveau efficace (RMS) d'au moins 80 % de celui du bip de pose (environ 84 % et 124 % aujourd'hui) ;
- la mort ne descende pas sous 200 Hz environ, et commence 120 ms après le début du fichier pour ne pas se superposer à l'explosion qui la déclenche en général.

Après une modification d'un son, vérifier qu'il respecte toujours ces repères.

## Régénérer

Depuis la racine du dépôt, avec Node.js ; aucune dépendance à installer :

```bash
node src/render/sounds/generate-sounds.mjs
```

La génération est déterministe : sans modification du script, `git status` ne doit montrer aucun WAV modifié. Le souffle et le claquement de l'explosion n'utilisent pas d'aléatoire : ce sont des sommes de sinusoïdes à fréquences inharmoniques, qui se brouillent à l'oreille comme un bruit.

## Licence

Ces sons sont originaux : ils sont entièrement synthétisés par le script, sans aucun échantillon externe.

## Remplacer par des sons externes

Un son peut être remplacé par un fichier externe, de préférence sous licence CC0, par exemple chez Kenney ou sur OpenGameArt. Il suffit de le déposer dans `public/assets/` **sous le même nom** : `preloadAudio` charge les fichiers par leur nom, aucun code ne change. Pour un autre format (`.ogg`, `.mp3`), il faut aussi changer le chemin dans `src/render/audio.ts`.

Une fois un son remplacé, ne relance plus le script sans retirer ce son de la liste `SOUNDS` de `generate-sounds.mjs` : il écraserait le fichier externe.

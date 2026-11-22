# Effets sonores du rendu

Les sons joués par `AudioManager` (`src/render/audio.ts`) sont **générés par `generate-sounds.mjs`**. Pour les changer, on modifie le script puis on les régénère : un fichier retouché à la main serait écrasé à la génération suivante.

## Fichiers

Tous dans `public/assets/`, en WAV PCM 16 bits, mono, 22050 Hz, avec un fondu de 5 ms au début et à la fin pour éviter les clics. Crête à 0,7, sauf l'explosion, à 0,9 : c'est le son le plus fort du jeu.

| Fichier | Clé audio (`AUDIO_KEYS`) | Durée | Son |
| --- | --- | --- | --- |
| `sfx-bomb-placed.wav` | `bomb-placed` | 0,15 s | petit bip montant, de 660 à 1320 Hz |
| `sfx-explosion.wav` | `explosion` | 1,3 s | voir ci-dessous |
| `sfx-player-death.wav` | `player-death` | 0,7 s | 120 ms de silence, puis ton descendant de 620 à 210 Hz avec un léger vibrato |

### L'explosion

1. **Claquement** aigu de quelques millisecondes (1,5 à 6 kHz), seul pendant les 20 premières ms.
2. **Boum** : balayage grave de 160 à 55 Hz, saturé par une tangente hyperbolique pour créer des harmoniques audibles sur un petit haut-parleur.
3. **Grondement** médium (120 Hz à 1,5 kHz), modulé en amplitude par un trémolo qui ralentit de 18 à 12 Hz.
4. **Rebonds** : trois copies retardées et assourdies de ce premier impact, à 250, 450 et 700 ms, à 60 %, 40 % et 25 % de son intensité.
5. **Queue** qui s'éteint en douceur sur les 350 dernières ms.

Le tout passe par une saturation douce globale avant normalisation, ce qui augmente la puissance moyenne sans écrêter.

### Pensés pour un petit haut-parleur

Un haut-parleur de portable ou de téléphone ne restitue presque rien sous 150 Hz. Les sons sont donc réglés pour que :

- moins de 30 % de l'énergie de l'explosion soit sous 150 Hz (environ 24 % aujourd'hui) ;
- l'explosion ait, sur ses 300 premières ms, un niveau efficace (RMS) d'au moins 1,6 fois celui du bip de pose (environ 1,75 fois aujourd'hui), sans aucun échantillon écrêté ;
- la mort ait, sur ses 300 premières ms, un RMS d'au moins 80 % de celui du bip (environ 124 % aujourd'hui) ;
- la mort ne descende pas sous 200 Hz environ, et commence 120 ms après le début du fichier pour ne pas se superposer à l'explosion qui la déclenche en général.

Après une modification d'un son, vérifier qu'il respecte toujours ces repères.

## Régénérer

Depuis la racine du dépôt, avec Node.js ; aucune dépendance à installer :

```bash
node src/render/sounds/generate-sounds.mjs
```

La génération est déterministe : sans modification du script, `git status` ne doit montrer aucun WAV modifié. Le grondement et le claquement de l'explosion n'utilisent pas d'aléatoire : ce sont des sommes de sinusoïdes à fréquences inharmoniques, qui se brouillent à l'oreille comme un bruit.

## Licence

Ces sons sont originaux : ils sont entièrement synthétisés par le script, sans aucun échantillon externe.

## Remplacer par des sons externes

Un son peut être remplacé par un fichier externe, de préférence sous licence CC0, par exemple chez Kenney ou sur OpenGameArt. Il suffit de le déposer dans `public/assets/` **sous le même nom** : `preloadAudio` charge les fichiers par leur nom, aucun code ne change. Pour un autre format (`.ogg`, `.mp3`), il faut aussi changer le chemin dans `src/render/audio.ts`.

Une fois un son remplacé, ne relance plus le script sans retirer ce son de la liste `SOUNDS` de `generate-sounds.mjs` : il écraserait le fichier externe.

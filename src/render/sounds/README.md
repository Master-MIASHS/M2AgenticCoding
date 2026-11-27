# Effets sonores et musique du rendu

Les sons et la musique joués par `AudioManager` (`src/render/audio.ts`) sont **générés par `generate-sounds.mjs`**. Pour les changer, on modifie le script puis on les régénère : un fichier retouché à la main serait écrasé à la génération suivante.

## Fichiers

Tous dans `public/assets/`, en WAV PCM 16 bits, mono, 22050 Hz, avec un fondu de 5 ms au début et à la fin pour éviter les clics. Crête à 0,7 pour le bip, 0,8 pour la mort et 0,9 pour l'explosion : c'est le son le plus fort du jeu, et la mort, qui part au même tick, ne doit pas la couvrir. La musique a une crête de 0,5.

| Fichier | Clé audio (`AUDIO_KEYS`) | Durée | Son |
| --- | --- | --- | --- |
| `sfx-bomb-placed.wav` | `bomb-placed` | 0,15 s | petit bip montant, de 660 à 1320 Hz |
| `sfx-explosion.wav` | `explosion` | 1,3 s | voir ci-dessous |
| `sfx-player-death.wav` | `player-death` | 1,2 s | voir ci-dessous |
| `music-theme.wav` | `music-theme` (`MUSIC_KEY`) | 19,2 s | musique de fond en boucle, voir ci-dessous |

### L'explosion

1. **Claquement** aigu de quelques millisecondes (1,5 à 6 kHz), seul pendant les 20 premières ms.
2. **Boum** : balayage grave de 160 à 55 Hz, saturé par une tangente hyperbolique pour créer des harmoniques audibles sur un petit haut-parleur.
3. **Grondement** médium (120 Hz à 1,5 kHz), modulé en amplitude par un trémolo qui ralentit de 18 à 12 Hz.
4. **Rebonds** : trois copies retardées et assourdies de ce premier impact, à 250, 450 et 700 ms, à 60 %, 40 % et 25 % de son intensité.
5. **Queue** qui s'éteint en douceur sur les 350 dernières ms.

Le tout passe par une saturation douce globale avant normalisation, ce qui augmente la puissance moyenne sans écrêter.

### La mort

1. **Silence** de 150 ms, pour laisser passer le claquement de l'explosion qui cause en général la mort.
2. **Cri de choc** : la hauteur monte de 400 à 1000 Hz en 100 ms. Le timbre est une dent de scie adoucie par un passe-bas vers 2,5 kHz.
3. **Chute** de 1000 à 140 Hz en 700 ms, avec un vibrato qui accélère de 6 à 14 Hz et s'accentue, et un trémolo qui suit le vibrato.
4. **Choc grave** saturé (120 à 60 Hz) à la fin de la chute, pour que ses harmoniques restent audibles sur un petit haut-parleur.
5. **Extinction** en douceur sur les 300 dernières ms.

### La musique

Une boucle chiptune de 12 mesures à 150 BPM, en do majeur (accords do, sol, la mineur, fa) :

1. **Mélodie** en ondes carrées douces : seules les harmoniques sous 5 kHz sont gardées.
2. **Basse** en ondes triangle, en croches qui alternent la fondamentale et l'octave.
3. **Rythme** léger : grosse caisse sur les temps 1 et 3, caisse claire sur 2 et 4, charleston sur les contretemps.

Chaque note s'éteint avant la fin de sa durée, et la dernière mesure finit par un silence : le premier et le dernier échantillon valent 0, donc la boucle ne clique pas à la jonction.

`AudioManager` la lance en boucle au premier état de partie, à `MUSIC_VOLUME` (0,3) multiplié par le volume global du joueur, et l'arrête dès que la partie est finie (`status` différent de `'playing'`). Cet arrêt ne coupe ni l'explosion ni la mort de ce dernier état ; elles s'arrêtent seulement quand l'application détruit le jeu Phaser en passant à l'écran de fin.

### Pensés pour un petit haut-parleur

Un haut-parleur de portable ou de téléphone ne restitue presque rien sous 150 Hz. Les sons sont donc réglés pour que :

- moins de 30 % de l'énergie de l'explosion soit sous 150 Hz (environ 24 % aujourd'hui) ;
- l'explosion ait, sur ses 300 premières ms, un niveau efficace (RMS) d'au moins 1,6 fois celui du bip de pose (environ 1,75 fois aujourd'hui), sans aucun échantillon écrêté ;
- la mort ait, sur ses 300 premières ms, un RMS entre 0,30 et 0,36 (environ 0,33 aujourd'hui), donc moins que l'explosion ;
- au moins 90 % de l'énergie de la mort soit au-dessus de 150 Hz (environ 94 % aujourd'hui).

Après une modification d'un son, vérifier qu'il respecte toujours ces repères.

## Régénérer

Depuis la racine du dépôt, avec Node.js ; aucune dépendance à installer :

```bash
node src/render/sounds/generate-sounds.mjs
```

La génération est déterministe : sans modification du script, `git status` ne doit montrer aucun WAV modifié. Le grondement et le claquement de l'explosion, comme la batterie de la musique, n'utilisent pas d'aléatoire : ce sont des sommes de sinusoïdes à fréquences inharmoniques, qui se brouillent à l'oreille comme un bruit.

## Licence

Ces sons sont originaux : ils sont entièrement synthétisés par le script, sans aucun échantillon externe.

## Remplacer par des sons externes

Un son peut être remplacé par un fichier externe, de préférence sous licence CC0, par exemple chez Kenney ou sur OpenGameArt. Il suffit de le déposer dans `public/assets/` **sous le même nom** : `preloadAudio` charge les fichiers par leur nom, aucun code ne change. Pour un autre format (`.ogg`, `.mp3`), il faut aussi changer le chemin dans `src/render/audio.ts`.

Une fois un son remplacé, ne relance plus le script sans retirer ce son de la liste `SOUNDS` de `generate-sounds.mjs` : il écraserait le fichier externe.

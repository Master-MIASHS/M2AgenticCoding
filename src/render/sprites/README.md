# Sprites de la bombe, de l'explosion, des bonus, des ennemis et de la carte

`public/assets/bomb.png`, `public/assets/explosion.png`, `public/assets/items.png`, `public/assets/enemies.png` et `public/assets/tiles.png` sont **générés par les scripts de ce dossier**. Pour les changer, on modifie le code puis on les régénère : une retouche faite à la main dans les PNG serait écrasée à la génération suivante.

## Régénérer

Depuis la racine du dépôt, avec Node.js ; aucune dépendance à installer :

```bash
node src/render/sprites/generate-sprites.mjs
```

Avec `--preview`, le script écrit aussi des aperçus agrandis ×8 sur un damier, dans le dossier temporaire du système (le chemin est affiché). Ils servent à juger le résultat et ne vont jamais dans le dépôt.

La génération est déterministe : sans modification du code, les PNG régénérés sont identiques pixel pour pixel.

## Contenu du dossier

| Fichier | Rôle |
| --- | --- |
| `generate-sprites.mjs` | point d'entrée : dessine les planches et écrit les PNG |
| `bomb.mjs` | frames de la bombe |
| `explosion.mjs` | frames de l'explosion |
| `items.mjs` | jetons des bonus, dessinés en texte, et éclat de disparition |
| `enemies.mjs` | ennemis (attente, déplacement, action) et nuage de disparition |
| `tiles.mjs` | cases de la carte : sol, murs, caisses et leur bris, points d'apparition |
| `palette.mjs` | couleurs communes aux planches |
| `draw.mjs` | primitives de dessin : pixels, motifs en texte, contour, superposition, assemblage, aperçu |
| `png.mjs` | encodeur PNG minimal, fondé sur le zlib de Node |

## Disposition des planches

Toutes les frames font 32 × 32 px. Les renderers les affichent sur une case de 64 px, sans lissage.

### `bomb.png` : 9 colonnes × 2 lignes

| Colonnes | Contenu |
| --- | --- |
| 0 | bombe au repos : mèche entière, éteinte |
| 1-2 | mèche entière, étincelle A puis B |
| 3-4 | mèche aux trois quarts |
| 5-6 | mèche à moitié |
| 7-8 | mèche presque consumée |

Ligne 0 : corps normal. Ligne 1 : corps chauffé, alterné avec le corps normal pour le clignotement.

### `explosion.png` : 6 colonnes × 3 lignes

Lignes : centre, branche, extrémité. Branche et extrémité sont dessinées vers la droite ; le renderer les fait pivoter pour les autres directions.

| Colonnes | Phase |
| --- | --- |
| 0 | naissance |
| 1-2 | pleine intensité, variantes A et B pour le scintillement |
| 3-5 | dissipation, jusqu'à la fumée |

### `items.png` : 4 colonnes × 9 lignes

Lignes 0 à 7 : un jeton par bonus, dans l'ordre cœur, bombe +1, portée +1, vitesse, bouclier, kick, wall-pass (une flèche qui traverse une caisse sans la casser), bonus inconnu (« ? »). Colonne 0 : jeton au repos ; colonnes 1 à 3 : un reflet traverse le jeton.

Ligne 8 : éclat de disparition, en 4 étapes (colonnes 0 à 3).

Les icônes sont écrites en texte dans `items.mjs`, un caractère par pixel, avec une légende de couleurs ; le contour noir est ajouté automatiquement. Pour ajouter un bonus, ajouter une icône à la liste, avec sa clé, puis cette clé à `ITEM_ICON_ORDER` (`itemIcons.mjs`) et la ligne correspondante dans `ITEM_ICON_ROWS` (`ItemRenderer.ts`). La génération refuse une liste d'icônes qui ne suit pas `ITEM_ICON_ORDER`, et un test de l'`ItemRenderer` vérifie que `ITEM_ICON_ROWS` le suit aussi.

### `enemies.png` : 8 colonnes × 8 lignes

Lignes 0 à 6 : un ennemi par ligne, dans l'ordre slime, ghost, tracker, bomber, sprinter, gardien, type inconnu (« ? »). Ils sont dessinés tournés vers la droite ; le renderer les retourne quand ils vont vers la gauche.

| Colonnes | Contenu |
| --- | --- |
| 0-1 | attente : l'ennemi respire |
| 2-5 | déplacement : un cycle complet par case parcourue |
| 6-7 | action propre au type : le slime s'étale, le ghost se dissout dans un mur, le tracker s'alarme, le bomber lance sa bombe, le sprinter fonce ; la garde du gardien attend que l'état expose son bouclier (#193) |

Ligne 7 : nuage de disparition, commun à tous les ennemis, en 5 étapes (colonnes 0 à 4).

Chaque ennemi est dessiné par une fonction de `enemies.mjs`, à partir d'ellipses ombrées comme la bombe. Pour ajouter un type, ajouter sa fonction et son nom à `ENEMY_ORDER`, juste avant `unknown`, puis la ligne correspondante dans `ENEMY_ROWS` (`EnemyRenderer.ts`).

### `tiles.png` : 9 colonnes × 8 lignes

| Ligne | Contenu |
| --- | --- |
| 0 | sol en herbe, 4 variantes (colonnes 0 à 3) ; colonne 4 : le même sol, assombri par l'ombre d'un bloc posé sur la case du dessus |
| 1 à 3 | mur indestructible dont on voit la face avant (pas de mur juste en dessous), bloc de pierre bleue vu de trois quarts, une ligne par variante ; colonne = 4 s'il y a un mur au-dessus + 2 à gauche + 1 à droite |
| 4 et 5 | dessus de mur, quand un mur continue juste en dessous : ligne 4 sans mur au-dessus, ligne 5 avec ; colonne = 3 × bord gauche + bord droit (0 : pas de mur, 1 : mur à face avant, 2 : dessus de mur) |
| 6 | caisse destructible posée sur l'herbe (colonne 0), puis 4 étapes de bris (colonnes 1 à 4) sur fond transparent, à afficher par-dessus le sol qui la remplace |
| 7 | point d'apparition, plateforme lumineuse en 2 frames à alterner |

Les murs voisins se raccordent : un mur posé sur un autre ne montre que son dessus, en dalles de pierre, si bien qu'une colonne de murs forme une bande continue, comme une rangée. Les bords du dessus ne sont tracés que là où le mur s'arrête, pour que les angles se rejoignent sans trait.

Toutes les cases sont opaques, sauf les étapes de bris. `src/render/renderers/mapTiles.ts` donne les numéros de frame (`MAP_TILE_FRAMES`), le préchargement (`preloadMapTiles`) et la frame d'une case de la carte (`mapTileFrame`), avec les variantes, les raccords entre murs et l'ombre sous les blocs. `MapRenderer.ts` affiche chaque case avec cette frame.

## Modifier les sprites

- Couleurs : `palette.mjs`.
- Formes : constantes en tête de `bomb.mjs` et de `explosion.mjs`, motifs en texte de `items.mjs`, une fonction par ennemi dans `enemies.mjs`, une fonction par sorte de case dans `tiles.mjs`.
- Si la disposition d'une planche change (nombre ou ordre des frames), mettre à jour les constantes correspondantes dans `src/render/renderers/BombRenderer.ts`, `ExplosionRenderer.ts`, `ItemRenderer.ts`, `EnemyRenderer.ts` ou `mapTiles.ts`.

## Remplacer par des assets externes

Une planche peut être remplacée par un asset externe, de préférence sous licence CC0, par exemple chez Kenney ou sur OpenGameArt. S'il respecte la même disposition, aucun code ne change ; sinon, il faut adapter les constantes des renderers.

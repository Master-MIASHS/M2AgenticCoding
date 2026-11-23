# Sprites de la bombe, de l'explosion et des bonus

`public/assets/bomb.png`, `public/assets/explosion.png` et `public/assets/items.png` sont **générés par les scripts de ce dossier**. Pour les changer, on modifie le code puis on les régénère : une retouche faite à la main dans les PNG serait écrasée à la génération suivante.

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

### `items.png` : 4 colonnes × 8 lignes

Lignes 0 à 6 : un jeton par bonus, dans l'ordre cœur, bombe +1, portée +1, vitesse, bouclier, kick, bonus inconnu (« ? »). Colonne 0 : jeton au repos ; colonnes 1 à 3 : un reflet traverse le jeton.

Ligne 7 : éclat de disparition, en 4 étapes (colonnes 0 à 3).

Les icônes sont écrites en texte dans `items.mjs`, un caractère par pixel, avec une légende de couleurs ; le contour noir est ajouté automatiquement. Pour ajouter un bonus, ajouter une icône à la liste et la ligne correspondante dans `ITEM_ICON_ROWS` (`ItemRenderer.ts`).

## Modifier les sprites

- Couleurs : `palette.mjs`.
- Formes : constantes en tête de `bomb.mjs` et de `explosion.mjs`, motifs en texte de `items.mjs`.
- Si la disposition d'une planche change (nombre ou ordre des frames), mettre à jour les constantes correspondantes dans `src/render/renderers/BombRenderer.ts`, `ExplosionRenderer.ts` ou `ItemRenderer.ts`.

## Remplacer par des assets externes

Une planche peut être remplacée par un asset externe, de préférence sous licence CC0, par exemple chez Kenney ou sur OpenGameArt. S'il respecte la même disposition, aucun code ne change ; sinon, il faut adapter les constantes des renderers.

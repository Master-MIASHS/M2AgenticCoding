---
name: utiliser-sprites-rendu
description: "Utiliser, régénérer ou modifier les sprites pixel art du rendu de BOOM! (bombe, explosion, bonus, ennemis, cases de la carte) et brancher leurs renderers Phaser : planches de public/assets/, script generate-sprites.mjs, disposition des frames, champs du GameState lus par le rendu. À utiliser dès qu'une tâche affiche, retouche, ajoute ou teste une bombe, une explosion, un bonus, un ennemi ou l'apparence de la carte."
---

# Compétence : utiliser-sprites-rendu

**Rôle de l'agent :** cette fiche explique où se trouvent les sprites de la bombe, de l'explosion, des bonus et des ennemis, comment les régénérer ou en ajouter, et comment brancher les renderers qui les animent, sans redécouvrir le générateur ni casser le contrat avec le `GameState`.

> État au 16/11/2026 : la bombe et l'explosion sont sur `main` (#111). Les bonus arrivent avec la PR #132, qui contient cette fiche. Vérifie `src/render/` sur `main` pour les points « en cours ».

## 1. Où sont les sprites

| Planche | Frames | Contenu | Renderer |
|---|---|---|---|
| `public/assets/bomb.png` | 9 × 2 | bombe au repos, 4 longueurs de mèche × 2 étincelles ; 2ᵉ ligne : corps chauffé | `BombRenderer.ts` |
| `public/assets/explosion.png` | 6 × 3 | centre, branche, extrémité × naissance, pleine intensité (2), dissipation (3) | `ExplosionRenderer.ts` |
| `public/assets/items.png` | 4 × 9 | un jeton par bonus (dont wall-pass), avec 3 frames de reflet ; dernière ligne : éclat de disparition | `ItemRenderer.ts` |
| `public/assets/enemies.png` | 8 × 8 | un ennemi par ligne : attente (2), déplacement (4), action (2) ; dernière ligne : nuage de disparition | `EnemyRenderer.ts` |
| `public/assets/tiles.png` | 9 × 8 | sol (4 variantes + ombre), mur bleu (3 variantes × 8 raccords) et dessus de mur (18 raccords), caisse et son bris (4 étapes), point d'apparition (2 frames) | `MapRenderer.ts`, via `mapTiles.ts` (numéros de frame et choix d'une case) |

- Toutes les frames font **32 × 32 px** et sont affichées sur une case de **64 px** (`DEFAULT_TILE_SIZE`), sans lissage.
- Ces PNG sont **générés** : ne les retouche jamais à la main, la prochaine génération écraserait la retouche.

## 2. Régénérer les planches

Depuis la racine du dépôt, avec Node.js et sans dépendance à installer :

```bash
node src/render/sprites/generate-sprites.mjs
```

- `--preview` écrit en plus des aperçus agrandis ×8 sur damier dans le dossier temporaire du système (le chemin est affiché). Regarde-les avant de commiter.
- La génération est déterministe : sans modification du code, `git status` ne doit montrer aucun PNG modifié.
- Le détail de chaque fichier du générateur est dans `src/render/sprites/README.md`.

## 3. Modifier ou ajouter un sprite

- **Couleurs** : `src/render/sprites/palette.mjs`, commun aux trois planches.
- **Bombe, explosion** : constantes en tête de `bomb.mjs` et `explosion.mjs`.
- **Icône d'un bonus** : `items.mjs`, où chaque icône est écrite en texte, un caractère par pixel, avec sa légende de couleurs ; le contour noir est ajouté automatiquement.
- **Ajouter un bonus** :
  1. ajoute l'icône à la liste `ICONS` de `items.mjs`, avec sa clé (`key`), juste avant l'icône « ? », et la même clé au même rang dans `ITEM_ICON_ORDER` (`itemIcons.mjs`) : la génération refuse deux ordres différents ;
  2. dans `src/render/renderers/ItemRenderer.ts`, décale `ITEM_ICON_ROWS` et `VANISH_ROW` (l'éclat reste sur la dernière ligne), puis associe l'effet dans `ICON_BY_STAT`, ou dans `ICON_BY_ABILITY` pour une capacité. Un test vérifie que `ITEM_ICON_ROWS` suit `ITEM_ICON_ORDER` ;
  3. régénère, vérifie l'aperçu, et complète `ItemRenderer.test.ts`, dont la constante `VANISH_FIRST_FRAME` se décale aussi.
- **Cases de la carte** : une fonction par sorte de case dans `tiles.mjs`. `mapTileFrame(map, position)` choisit la frame d'une case : variante stable d'après la position, sol assombri sous un mur ou une caisse, et raccord des murs voisins (un mur posé sur un autre ne montre que son dessus ; les bords ne sont tracés que là où le mur s'arrête). `MapRenderer` affiche une image par case avec cette frame et la met à jour quand la case ou celle du dessus change. Le bris de la caisse et la lueur du point d'apparition sont dessinés mais pas encore joués.
- **Ajouter un ennemi** : écris sa fonction de dessin dans `enemies.mjs` (attente, déplacement, action, tourné vers la droite), ajoute son type à `ENEMY_ORDER` juste avant `unknown`, puis à `ENEMY_ROWS` dans `EnemyRenderer.ts` ; un type absent s'affiche avec l'allure générique « ? ».
- **Changer la disposition d'une planche** (nombre ou ordre des frames) : mets à jour les constantes du renderer correspondant (`SHEET_COLUMNS`, lignes, colonnes), sinon il affichera les mauvaises frames.
- **Asset externe** : de préférence sous licence CC0, et dans la même disposition. Sinon, il faut adapter les constantes du renderer.

## 4. Brancher les renderers dans une scène

C'est déjà fait dans `src/render/scenes/GameScene.ts`. Pour une autre scène, le schéma est le même :

```ts
preload()  { preloadBombTexture(this); preloadExplosionTexture(this); preloadItemTexture(this) }
create()   { this.bombs = new BombRenderer(this); this.explosions = new ExplosionRenderer(this); this.items = new ItemRenderer(this) }
update()   { this.bombs.render(state); this.explosions.render(state); this.items.render(state) } // à chaque frame
// à l'arrêt de la scène : destroy() sur chacun
```

- `render()` doit être appelé **à chaque frame** : les animations avancent avec `scene.time.now`.
- Un `GameState` complet se passe tel quel : chaque renderer ne lit que les champs dont il a besoin.
- Une explosion ne reste dans l'état que pendant un tick. Pour ne pas la manquer si deux états arrivent entre deux frames, `setGameState()` doit aussi la transmettre à l'`ExplosionRenderer`. **En cours :** PR #140.

## 5. Ce que le rendu lit dans le `GameState`

| Élément | Champs lus | Animation |
|---|---|---|
| `Bomb` | `id`, `position`, `timer` | la mèche raccourcit, puis la bombe clignote et pulse de plus en plus vite |
| `Explosion` | `id`, `position`, `range`, `cells` | propagation depuis le centre, scintillement tant qu'elle est dans l'état, puis dissipation |
| `Item` | `id`, `position`, `itemType`, `effect`, `despawnTimer` | apparition, flottement, reflet, clignotement avant expiration, éclat à la disparition |
| `BotEntity` (`state.enemies`, #207) | `id`, `type`, `position`, `alive` | glissement d'une case à l'autre au rythme observé, marche, réactions propres au type, nuage à la disparition |

- **Cases touchées** : `Explosion.cells` en priorité. À défaut, le rendu consulte la règle du Core `isHitByExplosion` case par case. L'option `resolveCells` permet d'en injecter une autre.
- **Durées totales** (mèche, vie d'un bonus) : lues dans la configuration centrale `src/objects/config.ts` (`BOMB_FUSION_TICKS`, `ITEM_DESPAWN_TICKS`), et remplaçables par les options `fuseDuration` et `despawnDuration`. Sans durée de vie connue, un bonus ne clignote pas. Dans les tests, simule ce module avec `vi.mock` pour ne pas dépendre d'un réglage de gameplay.
- **Icône d'un bonus** : choisie d'après `itemType` et `effect` (`itemIcon()`) ; un effet inconnu s'affiche avec « ? ».

## 6. Règles à respecter

- **Aucune règle de jeu dans le rendu** : ni durée de mèche, ni portée, ni cases touchées, ni ramassage. Le rendu lit l'état ; seules des durées purement visuelles sont choisies (propagation, dissipation, clignotement…), et elles sont réglables par options.
- **Rien sur le personnage** : les effets d'un bonus sur un joueur (bouclier, vitesse, soin) relèvent du `PlayerRenderer`.
- **Ne redéclare pas un type partagé** : lis les champs avec `Pick` sur `types/`. Une copie locale divergente a déjà cassé `main` (#135, corrigée par #137).
- **Rendu net** : le filtrage « plus proche voisin » s'applique texture par texture (`usePixelArtFiltering`). N'active pas `pixelArt` globalement : le sprite du personnage, en haute résolution, serait dégradé.
- **Profondeurs d'affichage** : carte 0, poussière des pas 3, bonus 4, bombes 5, ennemis 5.5, explosions 6, joueurs 10. La poussière n'est pas une planche de sprites : voir le skill `effet-poussiere-rendu`.
- **Réactions des ennemis** : elles ne font que lire l'état (bombe posée par le Bomber, Ghost sur un mur destructible, Sprinter qui franchit plusieurs cases d'un coup, joueur à 4 cases ou moins du Tracker) et ne décident de rien. Elles doivent refléter le comportement réel du bot : le « ! » du Tracker reprend le seuil où il accélère (`SPEED_BOOST_THRESHOLD` dans `trackerBot.ts`, réglable par `alertRange`), et le bouclier du Gardien reste toujours levé, comme dans le bot, en attendant que l'état l'expose (#193).

## 7. Tester et vérifier

- Les tests des renderers sont **à côté du fichier** (`src/render/renderers/NomDuFichier.test.ts`), avec une scène Phaser simulée. Prends `ItemRenderer.test.ts` comme modèle.
- Ailleurs dans `src/render/`, les tests vont dans un sous-dossier `__tests__/`.
- Avant de pousser : `npm run check`, `npm run lint`, `npm run test` et `npm run build`.

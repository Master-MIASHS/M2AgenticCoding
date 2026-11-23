---
name: utiliser-map-renderer
description: "Utiliser, intégrer, modifier ou tester le MapRenderer Phaser de BOOM! à partir de GameState.map. À utiliser pour afficher la carte ou faire évoluer son rendu, pas pour générer une carte, décider des collisions ou modifier les règles Core."
---

# Compétence : utiliser MapRenderer

**Rôle de l'agent :** afficher fidèlement la carte reçue dans le `GameState`, préserver
la séparation Core/Rendering et éviter de recréer des objets Phaser inutilement.

## 1. Contrat consommé

`MapRenderer` se trouve dans `src/render/renderers/MapRenderer.ts` et consomme un
`GameState` officiel :

```text
GameState.map
    ↓
MapRenderer.render(state)
    ↓
Phaser.GameObjects.Rectangle
```

- Lire une case avec `state.map.tiles[y][x]` : ligne `y` d'abord, colonne `x` ensuite.
- Respecter `map.width` et `map.height` ; ne supposer aucune taille fixe.
- Supporter les quatre valeurs officielles de `TileType` : `FLOOR`, `WALL`,
  `WALL_DESTRUCTIBLE` et `SPAWN`.
- Ne jamais modifier `GameState`, `GameMap`, `tiles` ou `spawnPoints`.

Pour les contrats de génération et les garanties d'une `GameMap`, utiliser le skill
`utiliser-cartes-maps` lorsqu'il est disponible. Ne recopier aucune logique de génération
dans le renderer.

## 2. API et comportement

```ts
const renderer = new MapRenderer(scene, {
  tileSize: 64, // valeur par défaut
  depth: 0,     // valeur par défaut
})

renderer.render(state)
renderer.destroy()
```

Le renderer conserve les objets par coordonnée `x,y` :

- une case inchangée réutilise ses rectangles existants ;
- un changement de `TileType` met à jour le rectangle de base et recrée seulement les
  détails visuels nécessaires ;
- `WALL_DESTRUCTIBLE → FLOOR` est donc un changement d'affichage, jamais une décision de
  destruction du mur ;
- si les dimensions ou les lignes de la carte rétrécissent, les objets devenus absents sont
  détruits ;
- `destroy()` détruit tous les objets restants et vide les références internes.

Le rendu actuel utilise uniquement des rectangles Phaser superposés : herbe, pierre, caisse
destructible et zone de spawn. Il ne nécessite aucun `preload()`. Les styles de base sont
centralisés dans `MAP_TILE_STYLES`.

## 3. Intégration dans une scène Phaser

`GameScene.ts` est un fichier partagé par plusieurs tâches Rendering. Avant de le modifier :

1. lire sa version actuelle sur `main` ;
2. vérifier les PR ouvertes qui le modifient ;
3. préserver tous les renderers, inputs et gestionnaires audio déjà présents ;
4. présenter le diff d'intégration si la tâche n'autorise pas explicitement la modification
   de ce fichier partagé.

Le cycle de vie attendu est :

```ts
private mapRenderer?: MapRenderer

create(): void {
  // conserver les initialisations existantes
  this.mapRenderer = new MapRenderer(this)
}

update(): void {
  if (this.gameState) {
    this.mapRenderer?.render(this.gameState)
    // conserver les autres renderers
  }
}

private shutdown(): void {
  this.mapRenderer?.destroy()
  this.mapRenderer = undefined
  // conserver les autres nettoyages
}
```

Ne déplacer aucune gestion d'état transitoire déjà faite dans `setGameState()` : certaines
explosions ou certains sons peuvent ne durer qu'un tick. MapRenderer peut, lui, être appelé à
chaque frame ; il réutilise ses objets quand la carte n'a pas changé.

## 4. Limites de responsabilité

MapRenderer ne doit jamais :

- générer procéduralement la carte ;
- décider si une case est traversable ;
- calculer ou appliquer une collision ;
- retirer un mur du `GameState` ;
- gérer joueurs, bombes, explosions ou bonus ;
- importer une règle du Core pour décider du contenu de la carte ;
- redéclarer localement `GameState`, `GameMap`, `Tile`, `TileType` ou `Position`.

Si un nouveau type de case apparaît dans les contrats officiels, mettre à jour le rendu et ses
tests, mais ne pas modifier le contrat depuis le périmètre Rendering.

## 5. Faire évoluer le visuel

- Pour un changement de couleurs ou de contours, modifier `MAP_TILE_STYLES`.
- Pour les détails construits avec des rectangles, modifier `createTileDetails()` en gardant un
  rendu déterministe par position.
- Toute nouvelle primitive créée doit être conservée dans les références de la case, réutilisée
  quand cela est possible et détruite lors d'un changement de type, d'un redimensionnement ou de
  `destroy()`.
- L'ajout de textures ou d'une tileset est une tâche séparée : définir les clés d'assets, leur
  préchargement, leur licence et les tests sans changer les contrats Core.

## 6. Tests et validation

Le test reste frère du renderer :

```text
src/render/renderers/MapRenderer.test.ts
```

Conserver au minimum les garanties suivantes :

- lecture `tiles[y][x]` et conversion vers le centre des cases ;
- rendu des quatre `TileType` ;
- réutilisation des objets entre deux appels identiques ;
- mise à jour d'une case, notamment `WALL_DESTRUCTIBLE → FLOOR` ;
- suppression des objets hors nouvelles dimensions ;
- nettoyage idempotent par `destroy()` ;
- absence de mutation d'un état gelé.

Avant de proposer une PR :

```bash
npm run lint
npm run check
npm run test
npm run build
git diff --check
```

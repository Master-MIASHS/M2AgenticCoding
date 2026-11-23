---
name: effet-poussiere-rendu
description: "Comprendre, régler, désactiver ou réutiliser la traînée de poussière soulevée quand un personnage change de case dans BOOM! (src/render/renderers/dustEffect.ts, branchée dans PlayerRenderer) : où elle naît, pourquoi elle est droite, la texture créée au chargement, la recette des grains, les profondeurs, et comment la tester. À utiliser dès qu'une tâche touche aux déplacements affichés, ajoute un effet de pas, de traînée ou de particules, ou veut faire soulever de la poussière à un autre personnage (bot, ennemi)."
---

# Compétence : effet-poussiere-rendu

**Rôle de l'agent :** cette fiche explique comment fonctionne la poussière des déplacements, où elle est branchée et comment la faire évoluer, pour ne pas recoder un second système de particules ni casser son intégration dans le rendu.

> État au 23/11/2026 : l'effet arrive avec la PR `feat/render-dust`, qui contient cette fiche. Vérifie `src/render/renderers/` sur `main` avant de t'en servir.

## 1. Ce que voit le joueur

À chaque fois qu'un personnage passe d'une case à une autre, une courte traînée de terre sèche part de ses talons et recule **en ligne droite** vers la case qu'il vient de quitter. Elle gonfle, ralentit et s'efface en moins de 0,6 s.

- **Sur la case d'arrivée, pas sur la case quittée.** Le sprite saute d'une case à l'autre sans trajet. Une poussière posée sur la case quittée resterait une case derrière lui, détachée de ses pieds.
- **Droite, pas en éventail.** Chaque grain reste à moins de `DUST_MAX_SIDE` (0,04 case) de l'axe du pas, et recule sans monter. Une montée courberait la traînée sur un pas horizontal.
- **Pas vers le bas** : la traînée part vers le haut, derrière le corps, qui la cache en grande partie. C'est voulu : on marche vers la caméra.
- **Jamais** à l'apparition d'un joueur, quand il reste sur place, ni quand il est mort.

## 2. Où c'est branché

| Fichier | Rôle |
|---|---|
| `src/render/renderers/dustEffect.ts` | l'effet : recette, texture, création et nettoyage des grains |
| `src/render/renderers/PlayerRenderer.ts` | le déclenche dans `updatePlayer()`, quand `positionChanged` est vrai |
| `src/render/scenes/GameScene.ts` | **rien à faire** : la poussière vit dans le `PlayerRenderer`, déjà créé et détruit par la scène |

Le déclenchement se fait **dans le rendu uniquement** : il compare la position affichée à la précédente. Aucun champ du `GameState`, du Core ni du `GameController` n'est lu ni ajouté pour la poussière.

## 3. L'API

```ts
import { DustEffects, computeDustPuff, ensureDustTexture, DUST_DEPTH, DUST_MAX_SIDE, DUST_TEXTURE_KEY } from './dustEffect'
```

- `new DustEffects(scene, tileSize, depth = DUST_DEPTH)` : crée la texture si besoin et gère les bouffées en cours.
  - `spawn(position, direction)` : lance une traînée aux pieds d'un personnage posé sur `position`, qui vient de faire un pas vers `direction`.
  - `destroy()` : détruit les grains encore visibles. À appeler avec le renderer qui la possède.
  - `activeCount` : nombre de grains encore affichés (utile en test).
- `computeDustPuff(position, direction, tileSize)` : **fonction pure, sans Phaser**. Elle renvoie les grains (positions de départ et d'arrivée en pixels, taille, croissance, opacité, teinte, délai, durée).
- `ensureDustTexture(scene)` : crée une seule fois la texture `dust-puff`. Elle renvoie `false` si le canvas est indisponible ; la poussière est alors simplement désactivée, sans erreur.

**Désactiver la poussière** : `new PlayerRenderer(scene, { dust: false })`, par exemple pour une scène de test ou un écran de démonstration.

## 4. Régler l'effet

Tout est en tête de `dustEffect.ts`, en fractions de case : les réglages suivent donc la taille des cases.

- **`RECIPE`** : un grain par ligne. `back` et `toBack` donnent la distance derrière les pieds au départ et à l'arrivée, `side` un léger décalage latéral, `size` le diamètre, `grow` la croissance, `alpha` l'opacité de départ, `delay` et `duration` le rythme, `tint` l'index de la teinte.
- **`DUST_TINTS`** : les teintes de terre sèche. Si la couleur du sol change (`MAP_TILE_STYLES` dans `MapRenderer.ts`), vérifie que la poussière reste visible dessus.
- **`DUST_MAX_SIDE`** : l'écart latéral maximal. Un test le vérifie : l'augmenter rouvre l'éventail.

Règles à garder :
- **Pas d'aléatoire.** La recette est fixe, et la bouffée est identique à chaque pas. `AGENT.md` réserve l'aléatoire au PRNG seedé `createRng(seed)` ; au 23/11/2026, il n'est pas encore sur `main`. Si tu veux de la variété, attends-le ou varie la recette de façon déterministe, mais n'utilise jamais `Math.random()`.
- **Pas de filtrage pixel art sur `dust-puff`.** C'est un dégradé doux, volontairement lissé. N'appelle pas `usePixelArtFiltering` dessus.
- **Ne mets pas la texture dans `public/assets/`** ni dans `generate-sprites.mjs` : elle est dessinée au chargement (dégradé radial blanc, teinté grain par grain).

## 5. Profondeurs d'affichage

Carte 0, **poussière 3**, bonus 4, bombes 5, explosions 6, joueurs 10. La poussière passe donc sous les bonus et les bombes, et derrière le personnage.

## 6. Réutiliser pour un autre personnage (bot, ennemi)

Ne recode pas d'effet : crée un `DustEffects` dans le renderer de ce personnage, appelle `spawn(nouvellePosition, direction)` au moment où sa position affichée change, et `destroy()` dans son propre `destroy()`. Reprends exactement le schéma de `PlayerRenderer.updatePlayer()`, et le §2 reste vrai : rien à changer dans `GameScene`.

## 7. Tester

Les tests sont à côté des fichiers (`src/render/renderers/*.test.ts`), avec une scène Phaser simulée.

- **`dustEffect.test.ts`** : la recette (traînée droite, derrière les pieds, déterministe, proportionnelle à la taille des cases), la texture créée une seule fois, et le cycle de vie des grains (création invisible, effacement, destruction sans doublon).
- **`PlayerRenderer.test.ts`** : poussière seulement au changement de case, sur la case d'arrivée, jamais pour un joueur mort, option `dust: false`, nettoyage au `destroy()`.

La scène simulée doit fournir `textures.exists`, `textures.createCanvas` (un `context` avec `createRadialGradient` et `fillRect`, et `refresh`), `add.image` (avec `setDepth`, `setTint`, `setScale`, `setAlpha`, `destroy`, qui renvoient l'objet) et `tweens.add` / `tweens.killTweensOf`. Reprends la scène de `dustEffect.test.ts`.

Pour voir l'effet en vrai : `npm run dev`, lance une partie et déplace-toi avec les flèches ou ZQSD.

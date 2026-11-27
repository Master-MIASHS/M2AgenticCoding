# Bombs / Objects

Règles des bombes, explosions et items, écrites en **fonctions pures** : elles ne modifient
jamais le `GameState` et ne connaissent ni Phaser ni Svelte. Le Core les appelle.

| Fichier | Rôle |
|---|---|
| `explosion.ts` | `computeBlastZone` (cases touchées et murs destructibles atteints), `resolveChainReaction` (réaction en chaîne), dégâts d'explosion |
| `items.ts` | catalogue de boosts, création et ramassage d'items |
| `config.ts` | valeurs d'équilibrage (mèche, portée, dégâts, items) |

## Page d'aperçu (développement)

Un outil pour **voir** les objets sans dépendre du rendu du jeu. Il n'est pas inclus dans le
build de production (Vite ne construit que `index.html`).

```bash
npm run dev
```

puis ouvrir `http://localhost:5173/src/objects/objects-visual.html`.

- Murs indestructibles en **bleu**, murs destructibles en brun, points de départ, bombes (avec
  leur timer), cases touchées par les explosions et items.
- **Clic** : poser une bombe, ajouter ou retirer un mur destructible, ou poser un item (choix dans
  la liste « Clic »). Une bombe ou un item ne se pose que sur le sol ou un point de départ.
- **Portée** et **Timer** règlent les prochaines bombes.
- **Tick suivant** appelle le vrai `tick` du Core : la bombe décompte, explose, la chaîne se
  propage et les murs destructibles sont détruits.
- **Réinitialiser** recrée la carte.

Les cases touchées suivent la règle du Core (`isHitByExplosion`), y compris pour une explosion
sans `cells`.

### Limites

Il n'y a **pas de personnage** dans l'aperçu : ni dégâts, ni ramassage, ni fin de partie. Les
items posés restent donc à l'écran. La carte est celle de `generateMap` (statique pour
l'instant).

La logique est dans `preview.ts` et la vue pure dans `objectsView.ts`, toutes deux testées.

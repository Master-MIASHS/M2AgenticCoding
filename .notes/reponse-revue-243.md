Merci pour la revue — elle est précise et les cinq points sont fondés. **Les 2, 3 et 4 sont corrigés et poussés** (deecc8b). Les 1 et 5 ne dépendent pas de moi seul, détail en bas.

### 2. `mode.ts` — supprimé

Tu as raison sur les deux volets, et le second est le plus gênant : son en-tête décrivait un projet où plus rien n'était branché, ce qui était vrai à l'écriture et faux depuis #208. **J'ai laissé une documentation qui dit le contraire du code.** Le fichier est supprimé.

`RL_STRATEGIES` vit maintenant dans `rl/definitions.ts`, et c'est la seule liste : `RL_DEFINITIONS` en dérive par `.map()`, `BOT_REGISTRY` dérive de `RL_DEFINITIONS`. Les clés sont celles du registre (`rl-bomber`), plus le type de base — une seule façon de nommer un ennemi RL.

Un test verrouille la chaîne, parce que supprimer le doublon ne suffit pas à empêcher qu'il revienne :

```ts
it('ne connaît aucun ennemi RL absent du registre partagé', () => {
  const registre = Object.keys(BOT_REGISTRY).filter(isRlKey).sort()
  expect(registre).toEqual(rlRegistryKeys())
  ...
})
```

J'ai aussi rafraîchi l'en-tête de `registry.ts`, qui souffrait du même mal : il affirmait encore que `BomberDeps` / `SprinterDeps` n'étaient implémentées par aucun module, alors que `src/bots/deps.ts` existe depuis #208.

### 3. Doublons — importés depuis `shared.ts`

`manhattan` et `neighbour` supprimés de `rl/observation.ts`, et les cinq fichiers qui les prenaient là passent par `shared.ts`. J'en ai profité pour dériver `DIRECTIONS` de `DIRECTION_OFFSETS` au lieu de le réécrire : c'était une troisième liste des mêmes quatre directions, et comme l'encodage de l'observation indexe ses bits par cet ordre, deux listes décalées d'un cran fausseraient silencieusement toutes les Q-tables apprises.

### 4. Bombes sans limite — plafonnées

Vrai bug, bien vu. Plafond ajouté, en comptant `state.bombs` par `ownerId` comme tu le proposes.

Une nuance sur l'endroit où lire la capacité : je ne l'ai **pas** prise dans `stats.bombCapacity`, parce que ce champ n'existe pas dans `BotStats` et que l'ajouter aurait agrandi le contrat partagé — précisément ce qui est en attente d'accord au point 1. Elle vient de la fiche du personnage, `src/characters/enemyConfig.ts`, qui porte déjà `bombCapacity: 1` pour le Bomber, avec repli sur `BOMB_MAX_PER_PLAYER`. Un ennemi RL passe par `baseTypeOf` : `rl-bomber` et `bomber` jouent le même personnage, donc les mêmes limites.

Trois tests : refus d'une seconde bombe tant que la première est active, comptage par poseur et non global, et pose à nouveau autorisée une fois la mèche consommée.

**Un point qui mérite d'être dit** : l'entraînement RL pose ses bombes par cette même `applyEnemyBomb`, donc le plafond s'y applique aussi. Les six politiques réentraînées restent pourtant identiques bit à bit à celles committées — c'est la preuve qu'aucune ne dépendait de la possibilité de spammer.

### 1 et 5 — pas de mon ressort seul

**1.** D'accord sur le principe. @mahamatarda, les quatre champs ajoutés à `types/BotStrategy.ts` sont tous optionnels : `bombs?` / `explosions?` sur `BotGameState` (sans eux aucune stratégie ne peut raisonner sur le danger), `bomb?` sur `BotAction` (sans lui le contrat ne sait exprimer qu'un déplacement, donc un Bomber n'y entre pas), et `direction?` sur `BotEntity` — c'est celui qui touche `state.enemies` de #207, et la seule trace du passé disponible dans l'état, dont une politique figée a besoin pour ne pas osciller entre deux cases. Rien ne casse sans eux. Ton accord ici ou dans #199 et c'est réglé.

**5.** Je prends ta validation de la convention. @Melanie-Gomis est prévenue ; reste à acter l'ordre de merge entre #243 et #198 — la seconde fusionnée absorbe le conflit sur `registry.ts`. Je n'ai pas de préférence, dis-moi.

Non bloquant : `Refs #155` et `Refs #199` sont dans le commit. Restent la casse des noms de fichiers RL, et une précision dans la description sur le fait que le mode est prêt à brancher mais pas encore sélectionnable — je m'en occupe dans la foulée.

Au vert après correction : `check` 0 erreur, `lint` propre, **638 tests**, `build` OK.

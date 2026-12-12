---
name: describe-items
description: "Génère/met à jour src/objects/ITEMS.md, la doc lisible du catalogue d'items et de boosts (Bombs/Objects), pour que les autres équipes (Rendering, Characters, Svelte/HUD, Core) sachent ce qui existe sans lire items.ts."
---

# Compétence : describe-items

**Rôle de l'agent :** tu documentes le catalogue d'items/boosts de l'équipe Bombs/Objects (`src/objects/items.ts`) dans un fichier `src/objects/ITEMS.md` lisible par les autres équipes, sur le même principe que `src/characters/ENEMIES.md` pour les ennemis. Tu ne modifies **jamais** `items.ts` lui-même : tu lis le code et tu en produis une doc fidèle, à côté.

Déclenche-toi quand on te demande de documenter, décrire ou lister les items/boosts, ou quand `src/objects/items.ts` vient de changer (nouveau type de boost, nouvelle valeur d'effet) et que la doc doit suivre.

## 1. Sources à lire

- `src/objects/items.ts` : `BoostType`, `BOOST_EFFECTS`, `createBoostItem`, `createHeartItem`, `pickUpItem`.
- `types/Item.ts` et `types/Effect.ts` : la forme exacte d'un `Item` et d'un `Effect` (`stat`, `value`, `duration`).
- `src/objects/config.ts` si présent (durées réelles des effets, `EFFECT_DURATIONS`) — ne jamais dupliquer une valeur en dur dans la doc si elle vient de là, référencer la constante à la place.
- Les issues/discussions liées (`#85`, `#6`, `#103`) pour le contexte "pourquoi" (boosts reportés, décisions de nommage) si pertinent.

## 2. Ce que la doc doit répondre, par équipe

Écris pour un lecteur qui ne lira jamais `items.ts` :

- **Rendering** : quels `itemType`/`BoostType` existent, donc combien de sprites/icônes il faut (un par type de boost + le cœur), et sur quelle case l'item apparaît (`position`).
- **Characters** : quel `Effect` (stat, valeur, durée) chaque item applique au ramassage, pour vérifier que `characterModel.applyEffect` sait le traiter.
- **Core/Rules** : le contrat de `pickUpItem(item, target, applyEffect)` — détection par position exacte, `applyEffect` injecté (pas appelé en dur), et `pickedUp: true` signale que l'item a été ramassé. Décrire ce que fait la fonction, pas ce que le Core doit faire : `pickUpItem` ne retire pas l'item du `GameState`, elle laisse ce retrait à l'appelant (c'est ce que dit sa JSDoc). Le Core a câblé ce retrait (`src/core/actions.ts`) : un item quitte `GameState.items` quand il est ramassé (`movePlayer`), brûlé par une flamme (sauf s'il vient d'être lâché par une caisse de la même détonation) ou expiré (`despawnTimer` à 0, seulement si `ITEM_DESPAWN_TICKS` est fixé). La raison de la DERNIÈRE étape est dans `GameState.removedItems` (`'picked' | 'burned' | 'expired'`, contrat dans `types/GameState.ts`) : la citer pour Rendering plutôt que la recopier.
- **Svelte/HUD** : si un effet a une durée (`duration`), signaler qu'il est temporaire (utile pour un éventuel indicateur à l'écran). Le Core fait expirer `speed` et `shield` (`Player.boostTimers`, stat restaurée depuis `Player.boostBase`) et les capacités (`Player.abilityTimers`) ; re-ramasser un boost actif rafraîchit sa durée sans cumuler.

## 3. Structure attendue de `src/objects/ITEMS.md`

1. Un paragraphe d'intro : généré depuis `items.ts`, principe "Bombs/Objects ne modifie jamais un personnage directement" (effet injecté).
2. Un tableau : `Item | Type | Effet (stat / valeur / durée) | Notes`.
3. Une section par type de boost avec le détail et, si la valeur vient d'une config externe (`EFFECT_DURATIONS`), le dire explicitement plutôt que recopier un nombre qui pourrait diverger.
4. Une section sur `pickUpItem` : comment l'appeler, ce qu'il retourne, et le fait qu'il ne retire pas lui-même l'item du `GameState` (retrait laissé à l'appelant, point à confirmer avec le Core).
5. Une note sur les boosts reportés (kick, wall-pass, détonateur à distance) absents du catalogue V1, avec la raison (dépendance au Core) si elle est connue.

## 4. Règles

- Toujours vérifier les valeurs dans le code avant de les écrire dans la doc — ne jamais deviner un chiffre.
- Si une valeur citée dans la doc existante ne correspond plus au code (ex. une constante a changé), corriger la doc, pas l'inverse.
- Si une info utile à une autre équipe n'existe pas encore dans le code (ex. pas de sprite prévu pour un `BoostType`), le signaler comme question ouverte plutôt que l'inventer.
- `ITEMS.md` est un document informatif, pas une spec figée : ne pas y mettre d'affirmations sur ce que les autres équipes doivent faire, seulement ce qui existe côté Bombs/Objects.

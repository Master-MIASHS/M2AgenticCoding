---
name: integrer-historique-parties
description: "Enregistrer, lire ou afficher l'historique des parties de BOOM! (src/app/historyStore.svelte.ts) : recordGame à la fin d'une partie, store réactif history, bilan summarize/outcomeOf, composant GameHistory dans l'écran de fin, et tests qui dépendent de localStorage. À utiliser dès qu'une tâche ajoute une statistique, un score, un classement, un nouveau champ de partie, ou affiche l'historique ailleurs."
---

# Compétence : integrer-historique-parties

**Rôle de l'agent :** cette fiche explique comment s'appuyer sur l'historique des parties déjà en place, au lieu de réécrire un second stockage des scores ou un second calcul des victoires.

> État au 23/11/2026 : l'historique arrive avec la PR `feat/game-history`, qui contient cette fiche. Vérifie `src/app/` sur `main` avant de t'en servir.

## 1. Ce qui existe

| Fichier | Rôle |
|---|---|
| `src/app/historyStore.svelte.ts` | stockage et calculs, sans interface |
| `src/app/GameHistory.svelte` | affichage : bilan, 5 dernières parties, bouton pour effacer |
| `src/app/App.svelte` | enregistre la partie dans `endGame()` |
| `src/app/GameOver.svelte` | affiche l'historique via sa prop `children` |
| `src/app/levels.ts` | liste unique des niveaux (`LEVELS`, `findLevel`) : nom affiché pour chaque `levelId` |

- Le stockage est **le `localStorage` du navigateur**, sous la clé `boom:history`. Il n'y a pas de backend : n'en ajoute pas.
- On garde au plus **20 parties** (`MAX_GAMES`), les plus récentes en premier.
- Le module appartient à l'équipe **Svelte/Application**. Le Core, Phaser et les bots ne doivent jamais l'importer.

## 2. L'API du store

```ts
import { history, recordGame, clearHistory, outcomeOf, summarize, MAX_GAMES, type GameRecord } from './historyStore.svelte'
```

- `GameRecord` : `{ endedAt, levelId, playerCount, winnerId, durationMs }`. `endedAt` est une date ISO et `winnerId` vaut `null` sans vainqueur.
- `history` : tableau **réactif** (`$state`). Lis-le directement dans un composant ou dans un `$derived`. Ne le modifie jamais à la main : passe par `recordGame` ou `clearHistory`, qui sauvegardent.
- `recordGame(record)` : ajoute une partie en tête, coupe à `MAX_GAMES`, sauvegarde.
- `clearHistory()` : vide l'historique et le stockage.
- `outcomeOf(record)` : `'victory' | 'defeat' | 'draw'`.
- `summarize(records)` : `{ games, winsByPlayer, defeats, draws }`.

**Règle de résultat, à ne pas recoder ailleurs :** en solo, le Core ne désigne jamais de vainqueur. Une fin sans gagnant est donc une **défaite** en solo et une **égalité** à plusieurs. Utilise `outcomeOf` plutôt que de tester `winnerId` toi-même.

## 3. Enregistrer une partie

Une seule partie est enregistrée, au seul endroit où la fin est connue : `endGame()` dans `App.svelte`, appelé par `onGameOver` de `<BomberGame>`. N'appelle pas `recordGame` depuis `BomberGame`, le `GameController` ou Phaser : la partie serait comptée deux fois, ou par une couche qui ne doit pas connaître Svelte.

- La durée vient de `gameStartedAt`, posé dans `startGame()`. « Rejouer » repasse par `startGame()`, donc le chronomètre repart à zéro. `App.test.ts` le vérifie avec une horloge simulée (`vi.useFakeTimers({ toFake: ['Date'] })`).
- `playerCount` est le nombre de joueurs réels (`game.players.length`), pas celui demandé au Lobby.

## 4. Ajouter un champ à une partie (score, kills…)

1. Ajoute le champ à `GameRecord`.
2. Ajoute-le à la validation `isRecord`, qui écarte au chargement toute entrée mal formée. Rends-le **optionnel**, sinon les historiques déjà sauvegardés chez les joueurs disparaissent.
3. Renseigne-le dans `endGame()`.
4. S'il entre dans le bilan, étends `HistorySummary` et `summarize`, puis l'affichage de `GameHistory.svelte`.
5. Complète `historyStore.test.ts`.

Si l'information vient du Core (score, kills), elle doit exister dans `GameState`. Sinon, demande-la à Core/Rules plutôt que de la calculer côté app.

## 5. Afficher l'historique ailleurs

- **Dans l'écran de fin** : c'est déjà fait, `<GameOver …><GameHistory /></GameOver>`.
- **Sur un autre écran** (accueil, lobby) : réutilise `<GameHistory />` tel quel, ou lis `history` et `summarize(history)` pour une vue plus courte. Ne crée pas de second store.
- **Noms de niveaux** : lis-les avec `findLevel(id)` dans `src/app/levels.ts`, la liste unique des niveaux, partagée avec le Lobby et `gameSetup.ts`. Ne recopie jamais un libellé : ajouter un niveau se fait dans `LEVELS` seulement.
- **Noms des joueurs** : `Player` n'a pas de `name`, donc l'historique affiche les ids (`p1`, `p2`).

## 6. Tester

Le module lit `localStorage` **dès son import**. Deux conséquences :

- **Installer le stockage avant l'import**, avec l'outil commun `src/app/__tests__/memoryStorage.ts`, dans un `vi.hoisted`. Node 25+ expose son propre `localStorage` global, inutilisable sans `--localstorage-file`, qui masque celui de jsdom.
- **Réimporter le module pour tester un rechargement** : `vi.resetModules()` puis `await import('../historyStore.svelte')`, après avoir écrit dans `localStorage`.

Modèle complet : `src/app/__tests__/historyStore.test.ts`. Ajoute `beforeEach(() => localStorage.clear())` pour que les tests restent indépendants.

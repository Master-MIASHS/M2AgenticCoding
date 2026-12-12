---
name: edit-bot-visual
description: Workflow rapide pour modifier le visualiseur de bots BOOM! (src/bots/bot-visual.html + bot-visual.ts, ~900 lignes). Contient la carte des sections du fichier TS, les règles de synchro HTML/TS (ids DOM, classes CSS des bots, BOT_DEFS, stepBot) et la validation vitest. À utiliser dès qu'on touche à bot-visual.html, bot-visual.ts, ou aux 6 bots de base (couleurs, panneaux, rendu).
---

# Modifier le visualiseur de bots (bot-visual.html / bot-visual.ts)

Objectif : localiser la section grâce à la carte ci-dessous, lire uniquement la
fenêtre concernée, éditer, puis valider.

> État au 23/11/2026 : sur demande de la review de la PR `test/bots-visual`, les
> bots adaptatifs (port de `feat/adaptive-enemies`) et les 6 bots RL (port de
> `feat/rl-bots`) ont été **retirés** du visualiseur : ces systèmes n'existaient
> pas sur `main` et doivent arriver par leurs propres PR. Quand ils seront
> mergés, le visualiseur les importera comme il importe déjà les 6 bots de base.
> Ne pas les réintroduire dans le visualiseur tant que leurs branches ne sont
> pas sur `main`.

## Fichiers concernés

| Fichier | Rôle | Taille |
|---|---|---|
| `src/bots/bot-visual.html` | Coquille UI : CSS (classes des cases/bots), panneaux sidebar, ids DOM, infobar | ~135 lignes — **lisable en entier sans problème** |
| `src/bots/bot-visual.ts` | Moteur : 6 bots, boucle, rendu, init DOM | ~904 lignes — **lire par section, pas en entier** |
| `src/bots/__tests__/bot-visual.bombs.test.ts` | Parité bombes avec le Core (décompte puis détonation) | — |
| `src/bots/__tests__/bot-visual.guardian.test.ts` | Orientation du bouclier du Gardien | — |

## Workflow (à suivre à chaque modification)

1. **Changement UI seul** (CSS, textes, panneaux, options de carte) :
   lire `bot-visual.html` en entier (petit), l'éditer. Ne toucher au TS que si un
   id DOM ou une classe CSS est ajouté/renommé (voir invariants).
2. **Changement de logique** :
   - Localiser la section avec la carte ci-dessous, ou sinon :
     `grep "^// ── " src/bots/bot-visual.ts` (les en-têtes de sections sont des
     lignes `// ── NOM ──`) ou grep par nom de fonction.
   - Lire **seulement** la fenêtre de 30 à 80 lignes autour de la zone cible.
3. **Après l'édition** : vérifier les invariants de synchro ci-dessous, puis valider.

> Les numéros de ligne de la carte sont un instantané (23/11/2026). S'ils ne
> correspondent plus, ne pas chercher : re-localiser avec le grep ci-dessus.

## Carte des sections de `bot-visual.ts` (lignes approx.)

| Lignes | Section |
|---|---|
| 1–73 | En-tête (rappels d'architecture) + imports (dont `BOMB_FUSION_TICKS` de `src/objects/config.ts`) |
| 74–85 | Constantes de démo (`BOMBER_NEAR_OWN_BOMB`, `SPRINTER_STUN_TICKS`, `TRACKER_SPEED_NORMAL`) — la mèche n'est plus une constante locale, voir `BOMB_FUSION_TICKS` |
| 86–117 | Types (`BotGroup` = `'base'`, union `BotId`, `BotDef`, `Bot`, `VisualExplosion`) |
| 118–164 | **Fonctions exportées (cibles des tests)** : `addBotBomb`, `stepBombs` (délègue au `tick()` du Core), `damageGuardian` |
| 165–253 | État global + helpers de lecture / géométrie (glue vers le Core) |
| 254–275 | **`BOT_DEFS`** : les 6 bots de la sidebar (`id`, `name`, `emoji`, `cls`, `group`, `type`) |
| 276–308 | Cartes (`generateMap` / `createEmptyMap` + `setTile`) |
| 309–329 | `botView()` — vue `BotGameState` reconstruite pour les stratégies |
| 330–523 | Les 6 bots de base : `stepGhost`, `stepSlime`, `stepGardien`, `makeBomber` + `bomberDeps`, `makeSprinter` + `sprinterDeps`, `stepTracker`, `destroyBlockAt` |
| 524–573 | Bombes + explosions : `isWallBreaker` (démo), `applyDemoWallBreak`, `applyExplosionDamage` |
| 574–591 | Joueur : `KEY_DIR`, `placePlayerBomb` |
| 592–644 | **`stepBot`** (switch sur les 6 ids) + `tick()` |
| 645–709 | Rendu grille + infobar (`setText`, `render`) |
| 710–739 | Sidebar : `updateSideInfo` (état d'un bot par ligne) |
| 740–778 | **`init()`** — état du Core + placements des bots |
| 779–796 | `log()` |
| 797–861 | Contrôles : `getActive`, `getSpeed`, `startAuto`/`stopAuto`, `GROUP_LABELS`, `buildSidebar` |
| 862–904 | Démarrage : tous les bindings DOM (derrière `typeof document` — vitest tourne en node) |

## Invariants de synchro HTML ↔ TS (à vérifier après chaque édition)

1. **Classes CSS des bots** : le champ `cls` de chaque entrée `BOT_DEFS` doit
   correspondre à une classe définie dans le bloc `<style>` du HTML (lignes ~40–60) :
   - cases : `floor`, `wall`, `destruct`, `spawn`
   - bots : `ghost`, `slime`, `gardien`, `bomber`, `sprinter`, `tracker`
   - divers : `player`, `bomb-cell`, `explo` (+ `@keyframes flash`)
2. **Union `BotId`** (~ligne 89) : doit contenir les 6 ids sans exception.
3. **Switch `stepBot`** (~ligne 595) : doit couvrir tous les ids.
4. **Ids DOM** : tout `getElementById('x')` du TS doit exister dans le HTML, et
   réciproquement pour les ids rendus. Inventaire statique : `grid`, `botList`,
   `mapSel`, `btnReset`, `btnStep`, `btnPlay`, `btnBomb`, `speed`, `speedLbl`,
   `log`, `tickD`, `posD`, `statusD`. Ids dynamiques (générés par `buildSidebar`) :
   `cb-<id>` (checkbox) et `state-<id>` (ligne d'état) par bot.
5. **Textes = règles** : le `<h1>` (« vraies stratégies + vrai Core · dev server
   requis (npm run dev) ») et l'infobar (« portée 3, détonation 3 ticks — règles
   du Core : décompte puis détonation ») doivent rester cohérents avec
   `BOMB_FUSION_TICKS` (`src/objects/config.ts`).

## Règles métier à ne pas casser

- Mèche des bombes bots = **3 ticks**, lue dans `BOMB_FUSION_TICKS`
  (`src/objects/config.ts`, la même que le Core) — ne pas redéfinir de constante
  locale : **décompte d'abord, détonation ensuite**. `stepBombs` délègue au vrai
  `tick()` du Core — ne pas réimplémenter.
- Mécanique de démonstration explicite (absente du Core, à documenter si modifiée) :
  les bombes du joueur et du Bomber cassent le PREMIER mur `WALL` touché
  (`isWallBreaker` + `applyDemoWallBreak`).
- Le périmètre du visualiseur est le code déjà reviewé sur `main` (stratégies +
  Core) : ne pas y porter de code de branche non mergée.
- Tout accès au DOM reste confiné aux fonctions d'initialisation derrière
  `typeof document` (sinon vitest casse).

## Validation (à lancer depuis la racine du dépôt)

```sh
npx vitest run src/bots/__tests__/bot-visual   # tests ciblés du visualiseur
npm test                                        # suite complète (vitest run)
npm run check                                   # svelte-check + tsc (types)
npx eslint src/bots/bot-visual.ts               # no-unused-vars est en erreur
```

À savoir : `tests/unit/eslint-svelte-ts.test.ts` a un timeout de 5 s et peut
échouer seul sous la charge parallèle de la suite complète (démarrage à froid
d'ESLint) ; le relancer à part pour confirmer un échec apparent.

Pour tester visuellement : `npm run dev` (vite) puis ouvrir
`http://localhost:5173/src/bots/bot-visual.html` — le dev server est requis
(imports ES modules).

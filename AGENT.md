# BOOM! — Contexte agent

## Contexte

BOOM! est un jeu de bombes façon Bomberman, développé en Git par des sous-équipes travaillant en parallèle sur le même dépôt. Chaque équipe ne touche qu'à son périmètre et communique avec les autres via des interfaces déjà figées — jamais en modifiant le code d'une autre équipe.

## Stack technique (fixe, ne pas proposer d'alternative)

- **Svelte + TypeScript + Vite** pour l'application (menu, lobby, HUD).
- **Phaser** pour tout ce qui est rendu, animation, input clavier et audio en jeu.
- **Aucun backend** : application 100 % statique.
- **Vitest** pour les tests, CI GitHub Actions, déploiement automatique (Vercel/Netlify).

## Le principe architectural non négociable

> **Phaser connaît le Game Core. Le Game Core ne connaît pas Phaser.**
> **Svelte connaît le Game Controller. Le Game Controller fait le lien.**

Concrètement : `core/` ne doit jamais importer Phaser ni Svelte. `render/` (Phaser) lit le `GameState` mais ne décide jamais des règles — il signale des intentions (`onPlayerMove(direction)`) au lieu de modifier l'état lui-même. C'est cette séparation qui permet à toutes les équipes d'avancer en parallèle avec des Pull Requests indépendantes.

## Architecture (fixe, ne pas dévier)

```
                     ┌──────────────────┐
                     │    SVELTE APP    │
                     │ Menu / Lobby/HUD │
                     └────────┬─────────┘
                              │
                       <BomberGame />
                              │
                     ┌────────▼────────┐
                     │ GAME CONTROLLER │   ← orchestration / events, seul pont Svelte ↔ jeu
                     └────────┬────────┘
                              │
                 ┌────────────▼────────────┐
                 │       GAME CORE         │   ← GameState, Rules, Actions (seule source de vérité)
                 └──┬─────┬──────┬─────┬──┘
                    │     │      │     │
             ┌──────▼┐ ┌──▼───┐ ┌▼─────▼──┐
             │  Map  │ │Chars │ │  Bombs   │
             │       │ │      │ │ & Items  │
             └───────┘ └──┬───┘ └──────────┘
                           │
                      ┌────▼─────┐
                      │   BOTS   │   ← BotStrategy.decide(state, playerId), zéro dépendance Phaser
                      │ Strategy │
                      └──────────┘
                              │
                              ▼
                     ┌────────────────┐
                     │     PHASER     │   ← lit le GameState, ne décide jamais des règles
                     │                │
                     │ Rendering      │
                     │ Animation      │
                     │ Input          │
                     │ Audio          │
                     └────────────────┘
                ┌─────────────────────────┐
                │ TEST / CI / INTEGRATION │   ← transverse à toutes les couches ci-dessus
                └─────────────────────────┘
```

## Structure du repo (fixe, ne pas réorganiser sans concertation)

> Avant de créer une nouvelle fonction utilitaire générique (aléatoire seedé, génération de nom,
> plus court chemin dans un graphe, etc.) ou de te demander où écrire un test : voir le skill
> `.agents/skills/conventions-projet-boom/SKILL.md`. Cette page décrit la structure figée ; ce
> skill décrit le réflexe à avoir *avant* d'ajouter du code, pour éviter qu'un même utilitaire soit
> réécrit plusieurs fois dans des branches différentes.
>
> Avant d'ajouter un score, une statistique ou un classement, ou d'afficher les parties jouées :
> voir le skill `.agents/skills/integrer-historique-parties/SKILL.md`, qui décrit l'historique déjà
> en place (`src/app/historyStore.svelte.ts`) pour éviter un second stockage des résultats.
>
> Avant d'ajouter un effet de pas, de traînée ou de particules à un déplacement : voir le skill
> `.agents/skills/effet-poussiere-rendu/SKILL.md`, qui décrit la poussière déjà soulevée par les
> personnages (`src/render/renderers/dustEffect.ts`) et comment la réutiliser pour un bot ou un ennemi.

```
boom/
├── types/                              # INTERFACES PARTAGÉES (phase 0, transverse)
│   ├── GameState.ts
│   ├── Player.ts
│   ├── Bomb.ts
│   ├── Explosion.ts
│   ├── Item.ts
│   ├── Effect.ts
│   ├── Map.ts
│   ├── Position.ts
│   ├── Direction.ts
│   └── BotStrategy.ts
├── .agents/
│   └── skills/                          # skills partagés entre équipes (gh audit, revue de PR, conventions...)
├── .github/
│   └── workflows/
│       └── ci.yml                       # lint + check + tests + build sur chaque PR   (Testing/Integration/CI)
├── public/
│   └── assets/                          # sprites, tuiles, sons                        (Generation/Maps + Phaser/Rendering)
├── src/
│   ├── app/                              # SVELTE / APPLICATION
│   │   ├── Home.svelte
│   │   ├── Lobby.svelte
│   │   ├── Hud.svelte
│   │   ├── BomberGame.svelte               # <BomberGame map={} players={} on:gameOver={...} />
│   │   ├── App.svelte                       # bascule Home / Lobby / BomberGame
│   │   └── __tests__/
│   ├── controller/                         # GAME CONTROLLER
│   │   └── GameController.ts                 # relie Game Core ↔ Phaser ↔ Svelte
│   ├── core/                                # CORE / RULES — TS pur, zéro import Svelte/Phaser
│   │   ├── state.ts                           # GameState (source de vérité)
│   │   ├── actions.ts                          # movePlayer(), placeBomb(), tick()
│   │   ├── rules.ts                             # collisions, victoire/défaite
│   │   └── __tests__/
│   ├── characters/                          # CHARACTERS — joueurs + mouvements + états
│   │   ├── characterModel.ts                  # { id, position, direction, speed, alive } — pas de Phaser.Sprite ici
│   │   ├── movement.ts
│   │   ├── enemyConfig.ts
│   │   └── __tests__/
│   ├── bots/                                 # BOTS / AI — zéro dépendance Phaser
│   │   ├── strategies/                          # une stratégie par ennemi, voir types/BotStrategy.ts
│   │   │   ├── GhostBot.ts
│   │   │   ├── trackerBot.ts
│   │   │   ├── bomberBot.ts
│   │   │   ├── sprinterBot.ts
│   │   │   ├── gardienBot.ts
│   │   │   └── slimeBot.ts
│   │   ├── registry.ts                          # type d'ennemi → stratégie ; dit aussi lesquels ne sont pas encore branchés
│   │   ├── shared.ts                            # géométrie de grille et lecture d'état, communes aux stratégies
│   │   └── __tests__/
│   ├── objects/                              # BOMBS / OBJECTS
│   │   ├── bomb.ts                             # { id, ownerId, position, range, timer }
│   │   ├── explosion.ts                         # chaînes d'explosions
│   │   ├── items.ts                              # bonus, consommables
│   │   └── __tests__/
│   ├── generation/                            # GENERATION / MAPS
│   │   ├── generateMap.ts                       # generateMap({ width, height }) — difficulty à venir
│   │   ├── grid.ts                                # primitives de grille (createEmptyMap, setTile...)
│   │   ├── rng.ts                                 # createRng(seed) — SEUL PRNG seedé du projet, voir le skill conventions-projet-boom
│   │   ├── algorithms/                            # random, dfs/backtracking, prim, cellular automata — tous importent rng.ts, aucun n'en redéfinit un
│   │   └── __tests__/                               # validité des cartes, accessibilité des spawns
│   ├── render/                                 # PHASER / RENDERING
│   │   ├── scenes/
│   │   │   ├── BootScene.ts
│   │   │   └── GameScene.ts
│   │   ├── renderers/                             # ici, les tests sont des *.test.ts frères du fichier
│   │   │   ├── MapRenderer.ts                       # testé (pas de sous-dossier __tests__/ dans ce dossier)
│   │   │   ├── PlayerRenderer.ts                    # soulève aussi la poussière des pas (dustEffect.ts)
│   │   │   ├── dustEffect.ts                        # traînée de poussière réutilisable, voir le skill effet-poussiere-rendu
│   │   │   ├── BombRenderer.ts
│   │   │   ├── ExplosionRenderer.ts
│   │   │   └── gridPosition.ts, pixelArt.ts, ...      # utilitaires extraits des renderers pour être partagés
│   │   ├── sprites/                               # scripts de génération des planches de sprites (.mjs)
│   │   ├── input.ts
│   │   └── audio.ts
│   └── main.ts                                  # point d'entrée Vite, monte App.svelte
├── tests/
│   ├── unit/                                     # tests transverses, pas liés à un seul module    (Testing/Integration/CI)
│   └── integration/                              # scénarios bout-en-bout                           (Testing/Integration/CI)
├── vite.config.ts
├── package.json
├── tsconfig.json
└── README.md
```

## Équipes et périmètres

| Équipe | Effectif indicatif | Périmètre | Ne touche jamais à |
|---|---:|---|---|
| **Core / Rules** ⭐ | 4 | `types/`, `GameState`, actions (`movePlayer`, `placeBomb`, `tick`, `resolveExplosion`), règles de collision/victoire | Phaser, les composants Svelte |
| **Phaser / Rendering** | 4 | `<BomberGame/>` (partie rendu), scènes Phaser, sprites, animations, caméra, input clavier/manette, sons | La logique de jeu — il signale des intentions (`onPlayerMove`), il ne modifie jamais l'état lui-même |
| **Generation / Maps** | 3 | Génération procédurale des cartes (`generateMap`), plusieurs algorithmes, garantie d'accessibilité des spawns | Le Game Core lui-même (il produit une `Map`, il ne l'interprète pas) |
| **Characters** | 3 | Modèle joueur (position, direction, vitesse, état), mouvement, statistiques | Un `Phaser.Sprite` directement — le lien passe par un `CharacterRenderer` côté Phaser/Rendering |
| **Bombs / Objects** | 2–3 | Bombes, explosions, chaînes d'explosions, blocs destructibles, bonus | Svelte, Phaser |
| **Svelte / Application** | 3 | Accueil, lobby, choix de niveau, HUD, écran de victoire, scores, `GameController`, contrat `<BomberGame/>` | La logique interne du Game Core, le code Phaser |
| **Testing / Integration / CI** | 2 | Tests unitaires/property/intégration de tous les modules, pipeline CI, résolution des problèmes d'assemblage entre équipes | Le comportement fonctionnel des autres équipes — elle le vérifie, ne le modifie pas |

Total indicatif : ~21–22 personnes pour ces 7 équipes — à ajuster légèrement pour tomber sur l'effectif réel de la classe.

> **Option à trancher en équipe** : séparer les **Bots/IA** de Characters en une 8ᵉ équipe dédiée est envisageable si l'objectif pédagogique inclut l'agentique (plusieurs stratégies : `GhostBot`, `trackerBot`, `bomberBot`, `sprinterBot`, `gardienBot`, `slimeBot`, voire un `LLMBot`). L'interface `BotStrategy` ci-dessus rend ce découpage possible sans rien changer ailleurs si vous décidez de l'adopter.

## Règles de collaboration (toujours valables)

- Tu ne modifies que les fichiers relevant du périmètre de l'équipe indiquée dans "Ta tâche" ci-dessous.
- Tu respectes les interfaces déjà figées dans `types/`. Si une interface te semble insuffisante, tu le signales au lieu de la modifier toi-même.
- Tu écris ou mets à jour les tests correspondant à ton périmètre.
- Tu n'ajoutes aucune dépendance, aucun fichier de config global, ni aucune fonctionnalité qui ne serait pas explicitement demandée dans "Ta tâche".
- Avant d'écrire une fonction utilitaire générique (ex. un PRNG seedé), tu vérifies qu'elle n'existe pas déjà ailleurs dans le repo (y compris sur une autre branche/PR) — tu la réutilises au lieu de la redéfinir. Exemple concret : `createRng(seed)` dans `src/generation/rng.ts` est le seul PRNG seedé du projet, tous les algorithmes de génération doivent l'importer plutôt que d'en écrire un localement.
- Si la tâche te semble nécessiter de sortir de ton périmètre, tu t'arrêtes et tu l'expliques plutôt que d'élargir le scope toi-même.

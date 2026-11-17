---
name: conventions-projet-boom
description: "Réflexe à avoir avant d'écrire une fonction utilitaire générique (aléatoire seedé, génération de nom, plus court chemin dans un graphe, calcul géométrique partagé...) ou avant de décider où placer un fichier/un test dans le projet BOOM!. Vérifie si l'utilitaire existe déjà ailleurs dans le repo avant d'en écrire un nouveau, et où écrire les tests selon le dossier. À consulter dès qu'une tâche ressemble à « il me faut une fonction qui fait X » ou « où est-ce que je mets ce fichier/ce test ? »."
---

# Compétence : conventions-projet-boom

**Rôle de l'agent :** éviter qu'une même brique utilitaire soit réécrite indépendamment par
plusieurs équipes (ex. trois PR ont chacune défini leur propre PRNG seedé avant qu'on centralise
dans `createRng`, voir #130), et donner une réponse claire à « où est-ce que j'écris ce test ? ».

## 1. Le réflexe, avant d'écrire une fonction utilitaire générique

Une fonction utilitaire **générique** = une logique qui ne dépend pas des règles du jeu BOOM! et
qui pourrait servir à plusieurs équipes : aléatoire seedé/déterministe, génération de nom aléatoire,
plus court chemin dans un graphe, calcul géométrique (distance, interpolation, clamp...), formatage
de temps, etc. **Avant d'en écrire une** :

1. **Cherche si elle existe déjà** : `grep -rn "nom_de_la_fonction\|mot-clé_du_domaine" src/ types/`
   (ex. avant d'écrire un PRNG : `grep -rn "seed\|random\|rng" src/`). Une implémentation existante
   sous un autre nom est un piège fréquent — cherche par comportement, pas seulement par nom exact.
2. **Vérifie aussi les branches/PR ouvertes**, pas seulement `main` : un utilitaire tout juste
   ajouté ailleurs peut ne pas être encore mergé. Demande si un doute (`git log --all --oneline -S
   "mot-clé"`, ou simplement demander dans l'équipe/PR concernée).
3. **Si ça existe** : importe-le, ne le redéfinis pas localement — même « en attendant », même « en
   mieux ». Si tu as besoin d'une variante, propose de faire évoluer l'existant plutôt que d'en
   créer un parallèle.
4. **Si ça n'existe vraiment pas** : crée-le à un endroit qu'une autre équipe retrouvera facilement
   (voir §2), documente son usage, et signale-le (commentaire de PR, discussion) pour qu'une autre
   équipe qui en a besoin le découvre au lieu de le recoder.

## 2. Où placer un utilitaire partagé

Il n'existe pas (encore) de dossier `src/shared/` unique dans ce repo — les utilitaires partagés
vivent pour l'instant là où le premier besoin est apparu, et deviennent "partagés" par convention
plutôt que par un déplacement de fichier. Exemples réels dans ce repo (voir `AGENT.md` pour l'arbre
complet) :

- **`src/generation/rng.ts`** — `createRng(seed)`, le seul PRNG seedé du projet. Vit dans
  `generation/` parce que c'est Generation/Maps qui en a eu besoin en premier, mais **toute**
  équipe qui a besoin d'un nombre aléatoire déterministe l'importe depuis là plutôt que d'en écrire
  un nouveau (bots, apparition d'objets, etc. — pas seulement la génération de cartes).
- **`src/render/renderers/gridPosition.ts`, `pixelArt.ts`** — extraits d'un renderer spécifique
  (`PlayerRenderer`) pour être réutilisés par les autres renderers, sans dupliquer la logique de
  conversion grille→pixels ou de filtrage pixel art. Bon exemple de centralisation *a posteriori*,
  dans le dossier où le besoin est partagé (`render/renderers/`), pas à la racine du projet.

**Règle pratique** : si un utilitaire est partagé par toutes les équipes sans lien avec un domaine
précis (ex. un algorithme générique de plus court chemin, une génération de nom aléatoire), propose
de le placer dans `src/shared/` (nouveau dossier à créer le cas échéant) plutôt que dans le dossier
d'une équipe en particulier — mais **n'impose pas un déplacement** d'un fichier existant comme
`rng.ts` sans l'accord de l'équipe qui le possède ; documente juste que c'est partagé.

## 3. Où écrire un test

Trois conventions coexistent dans ce repo selon le dossier — respecte celle déjà en place plutôt
que d'en imposer une nouvelle :

| Dossier | Convention observée |
|---|---|
| `src/core/`, `src/characters/`, `src/app/`, `src/bots/`, `src/objects/`, `src/generation/` | `__tests__/nomDuFichier.test.ts`, sous-dossier dédié |
| `src/render/renderers/` | `NomDuFichier.test.ts` **frère** du fichier testé, pas de sous-dossier `__tests__/` |
| `tests/unit/` (racine du repo) | Tests transverses, qui ne testent pas un seul module précis (ex. le canari ESLint, les tests historiques `game_state.test.ts`/`grid.test.ts`) |
| `tests/integration/` (racine du repo) | Scénarios bout-en-bout, intégration entre plusieurs couches |

Si tu ajoutes un test pour un fichier dans un dossier qui a déjà des tests, regarde comment les
fichiers voisins font et suis le même motif. Si le dossier n'a encore aucun test, utilise
`__tests__/` (c'est la convention la plus répandue dans ce repo).

## 4. Ce qui reste hors de ce skill

Ce skill couvre la **gestion globale du projet** (structure, utilitaires partagés, emplacement des
tests). Il ne couvre pas les conventions propres au domaine d'une équipe (ex. comment utiliser une
`GameMap` — voir `.agents/skills/utiliser-cartes-maps/SKILL.md` — ou comment revoir une PR — voir
`.agents/skills/verify-merge-pr/SKILL.md`). Si ta question est "comment fonctionne l'algorithme DFS
de génération de labyrinthe", ce n'est pas ce skill qu'il te faut.

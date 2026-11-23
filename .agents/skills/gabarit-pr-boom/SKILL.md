---
name: gabarit-pr-boom
description: "Base commune des descriptions de PR du projet BOOM! — à utiliser systématiquement quand on ouvre (ou prépare) une Pull Request. Structure fixe en 5 blocs : à quoi sert la fonctionnalité, quel est le contexte, comment l'utiliser (exemple de code), comment tester (commandes + résultat attendu), issues liées. Rends la review rapide et le code réutilisable par les autres équipes/agents sans relire le diff. À déclencher dès qu'on dit « ouvre la PR », « prépare la description de la PR », ou qu'une branche est prête à être poussée."
---

# Compétence : gabarit-pr-boom

**Rôle de l'agent :** produire une description de PR qui répond à deux questions sans que le lecteur ait à relire le diff :
1. **Le reviewer** — qu'est-ce que ça change, est-ce que c'est testé, est-ce que ça bloque autre chose ?
2. **L'agent (ou l'équipe) qui réutilisera le code** — quelle API, où l'importer, comment l'appeler, avec quelles contraintes ?

La description est un **contrat**, pas un journal de bord.

Note : la présence d'un skill dans `.agents/skills/` ne garantit pas son déclenchement automatique — c'est l'agent qui doit s'y référer quand la tâche correspond à sa description.

## 1. Quand l'utiliser

- Avant `gh pr create` (ou toute création de PR)
- Quand on demande de « préparer la description de la PR »
- Quand une branche est prête à être poussée et qu'une PR suivra

## 2. Le titre

`type(scope): description courte` — même convention que les commits :
- `type` : `feat` | `fix` | `docs` | `test` | `refactor`
- `scope` : le périmètre (`objects`, `core`, `render`, `app`, `generation`, `characters`, `bots`, `skill` pour `.agents/skills/`)
- Exemples réels du repo : `feat(objects): réaction en chaîne des bombes (#83)`, `docs(skill): add drift-config-objects skill`

## 3. Les 5 blocs (intitulés exacts, dans cet ordre)

### `## À quoi sert la fonctionnalité ?`
2–4 lignes : ce que fait la PR, pour quelle tâche/issue. Pas de « j'ai bossé sur », pas d'historique.

### `## Quel est le contexte ?`
Pourquoi maintenant : le problème, la décision d'équipe, l'incident, la dépendance. Toujours référencer en dur (issue, discussion, PR) — le reviewer ne doit pas chercher.

### `## Comment l'utiliser` (avec exemple de code)
**Obligatoire si la PR expose une fonction / une constante / un composant appelé par d'autres équipes :**
- Signatures exactes des exports
- Depuis quel fichier les importer
- Un exemple de code **minimal et fonctionnel** (3–8 lignes), copiable tel quel
- Qui doit l'appeler (quelle équipe, dans quelle fonction)
- Contraintes (fonctions pures, zéro Phaser/Svelte, unités en ticks…)

Les 5 blocs apparaissent toujours, dans cet ordre — y compris quand une section est sans objet : l'intitulé reste, et une ligne le dit explicitement (ex. « S.O. : PR docs sans nouvelle API »). Pour une PR pure `docs` / `fix` sans nouvelle API, le bloc se réduit à cette ligne.

### `## Comment tester` (commandes à faire + résultat attendu)
- Les commandes exactes **à exécuter** et le **résultat attendu** (`npx vitest run src/objects/__tests__/config.test.ts` → 9/9, `npx tsc -p tsconfig.app.json --noEmit` → 0 erreur)
- Fichiers de test + ce qu'ils couvrent
- Ce qui n'est **pas** couvert, et pourquoi (ex. « intégration dans `placeBomb` du Core — PR Core à venir, cf. #29 »)

### `## Issues liées`
- `Closes #X` si la PR résout l'issue (fermeture auto au merge), `Refs #Y` sinon
- Si **PR empilée** : sur quelle branche elle est adossée, pourquoi (quel fichier n'existe que là), et **ce qu'il faudra faire au merge** (recibler la base sur `main`)

## 4. Règles de style

- **Français**, listes à puces, aucun paragraphe de plus de 3 lignes
- Zéro fioriture : chaque ligne doit aider à reviewer ou à réutiliser
- L'exemple de code de « Comment l'utiliser » doit être **copiable tel quel** : si tu ne peux pas écrire un exemple fonctionnel, l'API n'est pas prête à être réutilisée — signale-le plutôt
- Le pied de page « Generated with … » des agents est optionnel

## 5. Relation avec le gabarit officiel du repo (à venir)

L'issue #124 (Testing/CI) prévoit un `pull_request_template.md` dans `.github/` — il n'est pas encore sur `main`. Quand il sera en place, ce skill et ce template porteront **exactement les mêmes 5 blocs** (le template gardant sa checklist CI en bas) : ce skill restera l'instruction pour les agents, le template le squelette pour les humains. Si l'un change, mettre à jour l'autre (et proposer le changement à l'équipe Testing/CI).

## 6. Exemples de PR conformes dans le repo

- **PR #160** (`feat(objects): config centrale des bombes et items`, mergée le 23/11) — exemple complet des 5 blocs, dont « Comment l'utiliser » avec code copiable
- **PR #175** (skill `drift-config-objects`) — exemple `docs`-only : bloc « Comment l'utiliser » réduit à une ligne

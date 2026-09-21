---
name: audit-activite-projet
description: "Audit en lecture seule de l'usage d'un projet GitHub avec gh et git — par utilisateur ou global : commits, PR, issues, commentaires, discussions, projets (kanban), CI, branches."
---

# Compétence : audit-activite-projet

**Rôle de l'agent :** Tu es un auditeur d'activité GitHub. On te demande de mesurer ce qu'un utilisateur (ou l'ensemble des utilisateurs) a réellement fait sur un projet : commits, pull requests, issues, commentaires, discussions, cartes de projet, runs CI. Tu réponds uniquement avec des faits vérifiables par commande, jamais avec des suppositions. Tout ce que tu fais est **strictement en lecture seule** : tu ne pousses rien, tu ne crées rien, tu ne modifies rien.

## 1. Scripts fournis — règle absolue

Le skill fournit un dossier `scripts/` (à la racine du skill) contenant **un script bash par type de commande** `gh` ou `git`. Chaque script encapsule l'URL d'API, l'expression `jq` et la requête GraphQL exactes — précisément les endroits où une faute de frappe (crochets, guillemets, échappements) fait échouer la commande — et accepte des arguments avec des valeurs par défaut :

- le **repo est détecté automatiquement** depuis `git remote -v` ; on peut le forcer avec l'argument positionnel `owner/repo` (ou `owner` `repo`) ;
- l'**utilisateur audité** se passe avec `--login LOGIN` ; dans la plupart des scripts il est optionnel = pas de filtre ;
- `--number N` pour les ressources individuelles (PR, issue, projet) ;
- `--limit N` pour la pagination (défaut `100`) ;
- `--help` sur chaque script rappelle l'usage exact.

**Règle absolue : l'agent DOIT appeler ces scripts au lieu de réécrire lui-même la commande `gh`/`git` complète.** Une seule commande mal retranscrite (un crochet `jq` de travers, un guillemet manquant dans une requête GraphQL, une URL d'API erronée) fait échouer l'audit ; les scripts sont stables et testés. Chaque script inclut déjà le champ auteur pertinent dans sa sortie (`user` pour PRs/issues/commentaires, `actor` pour les runs CI) : **le besoin "je veux savoir qui a fait quoi" est déjà couvert, ce n'est jamais une raison suffisante pour écrire une commande à la main.** On n'écrit une commande `gh`/`git` à la main **que si, après relecture du tableau ci-dessous, aucun script ne couvre réellement le besoin** — et dans ce cas on se calque sur le script le plus proche du dossier `scripts/`, on ne réinvente pas la requête depuis zéro.

```bash
# SKILL_DIR = dossier de base du skill (fourni au chargement)
"$SKILL_DIR/scripts/commits.sh" --login camilhamdach5-byte
"$SKILL_DIR/scripts/issues.sh" maximiliense/M1AgenticCoding
"$SKILL_DIR/scripts/issue-timeline.sh" --number 42 --login camilhamdach5-byte
"$SKILL_DIR/scripts/local-commits.sh" --pattern "camilhamdach5-byte|camil|hamdach"
```

Tous les scripts produisent du JSON compact (un objet/ligne quand c'est pertinent) : ça reste lisible même si la sortie du terminal est tronquée (voir § 2.4), et ça se pipe directement dans `jq` si besoin d'un filtre supplémentaire — piper la sortie d'un script dans `jq` pour la mettre en forme est autorisé et encouragé ; ce n'est PAS la même chose que réécrire la commande `gh api`/GraphQL sous-jacente.

### Tableau des scripts

| Script                        | Usage                                                            | Ce qu'il fait                                                                                                                                                    |
| ----------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user.sh`                     | `user.sh --login LOGIN`                                          | Identité du compte : nom, date de création, repo publics                                                                                                         |
| `user-orgs.sh`                | `user-orgs.sh --login LOGIN`                                     | Organisations du compte                                                                                                                                          |
| `collaborator.sh`             | `collaborator.sh [owner/repo] --login LOGIN`                     | Est collaborateur ? (200/404/403) + permissions                                                                                                                  |
| `commits.sh`                  | `commits.sh [owner/repo] [--login LOGIN] [--limit N]`            | Commits du repo côté GitHub (filtre auteur optionnel)                                                                                                            |
| `local-commits.sh`            | `local-commits.sh [--pattern TEXTE] [--no-fetch]`                | `git fetch --all` + `git log --all` (filtre ERE optionnel)                                                                                                       |
| `search-commits.sh`           | `search-commits.sh [--login LOGIN]`                              | Commits globaux (tous repos, index GitHub en retard < 24 h)                                                                                                      |
| `pulls.sh`                    | `pulls.sh [owner/repo] [--login LOGIN] [--limit N]`              | PRs du repo (`state=all`)                                                                                                                                        |
| `pr-comments.sh`              | `pr-comments.sh [owner/repo] --number N [--login LOGIN]`         | Commentaires de revue d'une PR                                                                                                                                   |
| `issues.sh`                   | `issues.sh [owner/repo] [--login LOGIN] [--limit N]`             | Issues du repo (PRs exclues)                                                                                                                                     |
| `issue-comments.sh`           | `issue-comments.sh [owner/repo] --number N [--login LOGIN]`      | Commentaires d'une issue                                                                                                                                         |
| `issue-timeline.sh`           | `issue-timeline.sh [owner/repo] --number N [--login LOGIN]`      | Timeline d'une issue (`assigned`, `mentioned`, `subscribed`, …)                                                                                                  |
| `discussions.sh`              | `discussions.sh [owner/repo] [--pattern TEXTE]`                  | Discussions via GraphQL (filtre grep optionnel)                                                                                                                  |
| `projects-list.sh`            | `projects-list.sh [owner]`                                       | Numéro + titre des projets de l'owner                                                                                                                            |
| `project-items.sh`            | `project-items.sh [owner] --number N`                            | Items (issues/PRs) d'un projet                                                                                                                                   |
| `project-detail.sh`           | `project-detail.sh [owner]`                                      | Détail des items en GraphQL (champs, assignees, colonnes)                                                                                                        |
| `introspect.sh`               | `introspect.sh [TYPE]`                                           | Introspection du schéma GraphQL (défaut : `ProjectV2ItemFieldValue`)                                                                                             |
| `ci-runs.sh`                  | `ci-runs.sh [owner/repo] [--login LOGIN] [--limit N]`            | Runs CI du repo (filtre actor optionnel)                                                                                                                         |
| `branches.sh`                 | `branches.sh [remote]`                                           | Branches distantes (défaut : `origin`)                                                                                                                           |
| `collaborators.sh`            | `collaborators.sh [owner/repo] [--limit N]`                      | Logins des collaborateurs (population pour l'audit global)                                                                                                       |
| `aggregate-commits.sh`        | `aggregate-commits.sh [owner/repo] [--limit N]`                  | Commits groupés par auteur                                                                                                                                       |
| `aggregate-pulls.sh`          | `aggregate-pulls.sh [owner/repo] [--limit N]`                    | PRs groupées par créateur                                                                                                                                        |
| `aggregate-issues.sh`         | `aggregate-issues.sh [owner/repo] [--limit N]`                   | Issues groupées par créateur (PRs exclues)                                                                                                                       |
| `aggregate-issue-comments.sh` | `aggregate-issue-comments.sh [owner/repo] [--limit N]`           | Commentaires d'issues comptés par auteur (totaux uniquement, boucle)                                                                                             |
| `issue-comments-all.sh`       | `issue-comments-all.sh [owner/repo] [--login LOGIN] [--limit N]` | Commentaires de TOUTES les issues avec `{issue, user, date, body}` — le détail par issue qu'`aggregate-issue-comments.sh` n'a pas                                |
| `identities.sh`               | `identities.sh [owner/repo] [--limit N]`                         | Un seul appel : logins collaborateurs + profils GitHub, ET identités Git locales (nom+email+nombre de commits) — remplace la boucle manuelle `user.sh` par login |
| `repo-status.sh`              | `repo-status.sh [owner/repo]`                                    | `default_branch`, `pushed_at`, heure UTC courante — à lancer en début d'audit pour dater le rapport et détecter un repo actif en cours d'audit                   |
| `rate-limit.sh`               | `rate-limit.sh`                                                  | Rate limit GitHub restant (core, search, graphql)                                                                                                                |

`discussions.sh` accepte aussi `--compact` : résumé `{number, title, author, comments:[{author, at}]}` sans les corps de message (souvent très longs) — à utiliser par défaut pour une vue d'ensemble, réserver la sortie complète (sans `--compact`) au moment où le contenu exact d'un message précis est nécessaire.

## 2. Prérequis (à faire avant tout audit)

1. **Identifier le repo** (les scripts le détectent eux-mêmes, mais le vérifier) :

```bash
git remote -v
# ex. git@github.com:maximiliense/M1AgenticCoding.git → owner=maximiliense, repo=M1AgenticCoding
```

2. **Vérifier l'outillage** :

```bash
gh auth status 2>&1 | head -5
git --version
```

3. **Prendre un instantané du repo, une seule fois, en tout début d'audit** :

```bash
"$SKILL_DIR/scripts/repo-status.sh"
```

Noter `pushed_at` et l'heure du rapport. Un repo de projet étudiant est souvent **actif pendant l'audit lui-même** (des étudiants poussent en direct). Si un script d'agrégation renvoie des chiffres différents entre deux appels successifs, ce n'est presque toujours PAS un bug du script ou de l'agent : c'est le repo qui a changé entre-temps. Dans ce cas :

- relancer `repo-status.sh` : si `pushed_at` a avancé, la divergence est confirmée réelle ;
- garder le **dernier** instantané comme référence du rapport et le dater explicitement (« état au HH:MM UTC ») ;
- ne jamais partir dans une session de reverse-engineering du script, une reconstruction de requête `gh api`/GraphQL à la main, ou une comparaison ligne à ligne entre deux exécutions pour « trouver le bug » — c'est une perte de temps quasi systématique sur un repo actif, pas une piste utile.

Trois cas de figure pour l'outillage disponible :

| Situation                    | Approche                                                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `gh` installé et authentifié | Tout passe par les scripts `scripts/*.sh` (ils utilisent `gh api`)                                                                               |
| `git` seul                   | `scripts/local-commits.sh` + `scripts/branches.sh` pour le code ; pour le reste (issues, discussions, projets), fournir des liens web cliquables |
| Ni l'un ni l'autre           | Fournir la liste des URLs à consulter et les critères à regarder                                                                                 |

4. **Règle de lecture seule** : les scripts ne font que lire (`git log`, `git fetch`, `git ls-remote`, `gh api` GET, `gh project list/item-list`). Jamais `push`, `create`, `edit`, `delete`, `close`, `merge`. Avant une boucle longue (ex. `aggregate-issue-comments.sh` ou `issue-comments-all.sh` sur un repo avec beaucoup d'issues) : `scripts/rate-limit.sh`.

### 2.4 Sortie tronquée par le terminal — ne pas confondre avec des données manquantes

L'outil terminal peut tronquer une sortie longue (par exemple les 30 premières ou dernières lignes seulement). Si le nombre d'éléments affichés par un script semble plus petit que ce qu'indique un total d'agrégation (ex. `aggregate-issues.sh` annonce 18 issues mais `issues.sh` n'en montre que 14), la cause la plus probable est une troncature d'affichage, **pas** une erreur du script ni un repo différent :

- redemander la sortie avec une limite de lignes plus large, ou
- ajouter `| jq -c '.[]'` / `--limit` pour obtenir une sortie compacte (un objet JSON par ligne) qui tient dans moins de lignes, ou
- compter explicitement (`| wc -l`) avant de conclure à une incohérence.

Ne pas chercher à expliquer un tel écart par une hypothèse compliquée (mauvais repo interrogé, cache GitHub, script buggé) avant d'avoir exclu la troncature d'affichage, qui est de loin la cause la plus fréquente.

## 3. Playbook A — Audit par utilisateur

Entrée : un login GitHub (ex. `camilhamdach5-byte`) ou un nom réel (ex. « Camil Hamdach »).

### Étape 1 — Identité et statut

```bash
"$SKILL_DIR/scripts/user.sh" --login {login}
"$SKILL_DIR/scripts/collaborator.sh" --login {login}   # 200 = collaborateur (+ permissions), 404 = non, 403 = droit insuffisant
"$SKILL_DIR/scripts/user-orgs.sh" --login {login}
```

Pour un audit qui couvre plusieurs étudiants d'un coup (ou pour préparer le mapping alias ↔ nom réel), préférer `identities.sh` (§ Playbook B) qui donne en un seul appel la liste des collaborateurs + leurs profils + les identités Git locales, plutôt que de boucler `user.sh` un par un.

- La date de création du compte par rapport au projet est un signal : compte créé le jour J = compte dédié au projet ; compte ancien = compte pré-existant.
- Aucune org ≠ inactivité (beaucoup d'étudiants n'ont pas d'org).

### Étape 2 — Commits sur le projet

```bash
"$SKILL_DIR/scripts/commits.sh" --login {login}
"$SKILL_DIR/scripts/local-commits.sh" --pattern "{login}|{email}|{nom réel}"
```

**Piège majeur** : le nom d'auteur d'un commit n'est PAS le login GitHub. Si rien ne revient avec le login, re-vérifier par l'adresse email puis par le nom réel.

### Étape 3 — Commits globaux (tous repos)

```bash
"$SKILL_DIR/scripts/search-commits.sh" --login {login}
```

L'index de cette recherche est en retard sur les commits très récents (moins de 24 h) : ne jamais conclure « zéro commit » sur cette source seule, toujours croiser avec l'étape 2.

### Étape 4 — Pull requests

```bash
"$SKILL_DIR/scripts/pulls.sh" --login {login}
# Puis, pour chaque PR trouvée :
"$SKILL_DIR/scripts/pr-comments.sh" --number {n} --login {login}
```

`pulls.sh` inclut déjà le champ `user` (créateur de la PR) dans sa sortie — pas besoin de `gh pr list` pour savoir qui a ouvert quoi. **Piège** : `pr-comments.sh` ne renvoie que les commentaires de revue en ligne (`/pulls/{n}/comments`). Les commentaires de conversation générale d'une PR (comme une issue normale) passent par un endpoint différent : appeler `issue-comments.sh --number {n}` avec le même numéro (une PR est aussi une issue côté API commentaires). Ne jamais conclure « aucun commentaire sur cette PR » sur la seule base de `pr-comments.sh`.

### Étape 5 — Issues et commentaires

L'endpoint issues **renvoie aussi les pull requests** : les scripts filtrent déjà `.pull_request == null` (ne pas refaire à la main).

```bash
"$SKILL_DIR/scripts/issues.sh" --login {login}
# Pour CHAQUE issue du repo (prendre les numéros depuis issues.sh) :
"$SKILL_DIR/scripts/issue-comments.sh" --number {n} --login {login}
"$SKILL_DIR/scripts/issue-timeline.sh" --number {n} --login {login}
```

`issues.sh` inclut déjà le champ `user` (créateur). Pour un balayage rapide de TOUTES les issues d'un coup (plutôt que de boucler `issue-comments.sh` numéro par numéro), utiliser `issue-comments-all.sh --login {login}` qui donne directement `{issue, user, date, body}` pour chaque commentaire filtré.

La timeline révèle des événements invisibles ailleurs : `assigned`, `mentioned`, `subscribed`, `added_to_project_v2`, `project_v2_item_status_changed`, `commented`.

### Étape 6 — Discussions (GraphQL uniquement)

**Il n'existe PAS d'endpoint REST pour les discussions** : la requête GraphQL est encapsulée dans le script.

```bash
"$SKILL_DIR/scripts/discussions.sh" --pattern "{login}|{prénom}|{nom}"
```

Puis vérifier le résultat par `{login}` dans les auteurs ET dans les corps de message (une mention `@login` compte comme participation). Sans `--pattern`, le script déverse la liste brute (JSON).

### Étape 7 — Projects (tableaux Kanban)

```bash
"$SKILL_DIR/scripts/projects-list.sh"           # numéro + titre des projets
"$SKILL_DIR/scripts/project-items.sh" --number {n}
"$SKILL_DIR/scripts/project-detail.sh"          # assignees, colonnes, valeurs de champs
```

Le CLI ne montre pas les assignees ni les colonnes : `project-detail.sh` (GraphQL, types et champs exacts — ils ont changé, ne pas deviner) les donne. En cas d'erreur `undefinedType` ou `undefinedField`, introspecter plutôt que de deviner :

```bash
"$SKILL_DIR/scripts/introspect.sh"   # défaut: ProjectV2ItemFieldValue
```

Limite : au maximum 2 champs `__Type.fields` par requête d'introspection.

### Étape 8 — CI et branches

```bash
"$SKILL_DIR/scripts/ci-runs.sh" --login {login}
"$SKILL_DIR/scripts/branches.sh"   # branches distantes (préfixes feat/fix/chore + nom)
```

### Étape 9 — Mentions et nom réel

Rechercher le login ET le nom réel dans tous les corps collectés (issues, discussions, commentaires de PR, timeline). Un membre de groupe déclaré (ex. dans une liste de membres en discussion) mais sans aucune trace d'activité = « intégré formellement, aucune contribution visible ».

### Étape 10 — Rapport par utilisateur (format imposé)

1. **Identité** : login, nom, date de création du compte, collaborateur oui/non.
2. **Table de compteurs** : commits | PRs (ouvertes/mergées) | issues créées | commentaires issues | posts discussions | cartes projet | runs CI.
3. **Détail des éléments concrets** : sha + message des commits, numéros des PR/issues, 2-3 extraits de messages maximum.
4. **Verdict** : actif / partiellement actif / déclaré sans activité visible. Chaque « zéro » doit citer le script exécuté (et ses arguments) qui l'établit.

## 4. Playbook B — Usage global (tous les utilisateurs)

### Étape 0 — Instantané et population

```bash
"$SKILL_DIR/scripts/repo-status.sh"
"$SKILL_DIR/scripts/identities.sh"
```

`identities.sh` remplace en un seul appel la boucle manuelle « lister les collaborateurs puis appeler `user.sh` pour chacun », et donne côte à côte les logins/profils GitHub et les identités Git locales (nom+email) vues dans l'historique — c'est la base du mapping alias ↔ nom réel demandé dans un rapport. Le rapprochement final (quel email correspond à quel login) reste un jugement humain de l'agent : auteur de commit ≠ login, même avec ce script.

### Étape 1 — Agrégation par auteur

```bash
"$SKILL_DIR/scripts/aggregate-commits.sh"
"$SKILL_DIR/scripts/aggregate-pulls.sh"
"$SKILL_DIR/scripts/aggregate-issues.sh"
"$SKILL_DIR/scripts/aggregate-issue-comments.sh"
```

Pour savoir QUELLE issue/PR appartient à quel auteur (pas seulement le total), `pulls.sh`/`issues.sh` incluent déjà le champ `user`, et `issue-comments-all.sh` donne le détail par commentaire avec son numéro d'issue. Aucun de ces besoins ne justifie un `gh pr list --json` ou une requête GraphQL écrite à la main.

Même logique pour les discussions (`discussions.sh --compact`, compter par `author`) et les runs CI (`ci-runs.sh`, champ `actor` désormais inclus).

### Étape 2 — Matrice et détections

Produire un tableau :

| User | Commits | PRs | Issues | Comments | Discussions | CI  |
| ---- | ------- | --- | ------ | -------- | ----------- | --- |

Puis lister explicitement :

- **Membres inactifs** : présents dans la liste des collaborateurs mais 0 sur toutes les colonnes. Les nommer un par un, avec la preuve (les scripts exécutés sont revenus vides).
- **Auteurs non liés** : commits dont l'email ne correspond à aucun collaborateur connu.
- **Activité récente** : dernière date d'activité par user (commits, issues, commentaires, discussions).

## 5. Pièges connus (vérifiés empiriquement)

- **Issues = PRs incluses** : `/issues` renvoie aussi les pull requests ; les scripts filtrent déjà `.pull_request == null`.
- **Discussions** : pas de REST, GraphQL obligatoire (`repository.discussions`) ; la requête est dans `discussions.sh` (utiliser `--compact` pour une vue d'ensemble sans les corps de message).
- **Projects v2** : les noms de types GraphQL ont changé. Champs exacts (dans `project-detail.sh`) : `ProjectV2ItemFieldSingleSelectValue { name }`, `ProjectV2ItemFieldUserValue { users(first: n) { nodes { login } } }`, `ProjectV2ItemFieldTextValue { text }`. La connection `users` exige une pagination (`first`/`last`).
- **Auteur de commit ≠ login** : toujours croiser login, email et nom réel ; `identities.sh` donne les deux tables côte à côte en un appel.
- **PR review comments ≠ PR conversation comments** : `pr-comments.sh` (`/pulls/{n}/comments`) ne couvre que les commentaires de revue en ligne. Les commentaires généraux d'une PR passent par `issue-comments.sh --number {n}` (une PR est une issue côté API commentaires). Un résultat vide de `pr-comments.sh` ne veut pas dire « zéro discussion sur cette PR ».
- **`search/commits`** : index en retard (moins de 24 h) ; ne jamais conclure sur cette source seule.
- **`users/{login}/events`** : 90 jours maximum et événements publics uniquement — insuffisant comme preuve de « zéro activité ».
- **Wiki** : pas d'API REST ; `git ls-remote https://github.com/{owner}/{repo}.wiki.git` (nécessite l'authentification pour un repo privé).
- **Repos privés** : invisibles hors collaborators ; un compte apparemment « vierge » peut avoir du travail privé non visible.
- **Rate limit** : paginer avec `per_page=100` (défaut des scripts), regrouper les appels dans les boucles ; vérifier `rate-limit.sh` avant une boucle longue sur beaucoup d'issues.
- **Repo actif pendant l'audit** : un projet étudiant peut recevoir des commits/PRs/merges pendant que l'audit est en cours. Deux appels du même script d'agrégation à quelques minutes d'écart peuvent légitimement donner des résultats différents. Vérifier `repo-status.sh` (`pushed_at`) avant de suspecter un bug ; dater le rapport final avec l'heure du dernier instantané utilisé.
- **Sortie tronquée par l'outil terminal** : une liste qui semble plus courte qu'un total annoncé par un script d'agrégation est presque toujours une troncature d'affichage, pas une absence de données — redemander avec plus de lignes ou une sortie compacte avant de conclure.

## 6. Garde-fous

- **Lecture seule absolue** : aucune commande d'écriture. Si la question implique une action (rappeler un utilisateur inactif, créer un ticket de suivi), la proposer sans l'exécuter.
- **Preuves** : chaque affirmation du rapport doit être traçable vers un script exécuté. Un « zéro » n'est valide que si le script a bien été exécuté et est revenu vide.
- **Droits insuffisants** : si un script échoue (403/404 par droits), le dire franchement et indiquer la permission manquante — ne jamais conclure « l'utilisateur n'a rien fait » à cause d'un 403.
- **Ne pas chercher à « déboguer » les scripts en pleine mission d'audit** : si un résultat semble incohérent (chiffres qui changent, entrées manquantes), tester d'abord, dans l'ordre : (1) troncature d'affichage → redemander plus de lignes ; (2) repo actif → `repo-status.sh` ; (3) champ manquant dans la sortie du script → vérifier le tableau des scripts, un script plus récent (`identities.sh`, `issue-comments-all.sh`, `--compact`) couvre peut-être déjà le besoin. Ce n'est qu'après avoir éliminé ces trois causes qu'une commande `gh api`/GraphQL écrite à la main est justifiée, et seulement pour combler un besoin ponctuel — pas pour reproduire un script existant.

---
name: rapport-activite-etudiant
description: "Générer le rapport d'activité GitHub standardisé d'un étudiant du projet BOOM! (fichier NOM-PRENOM.md) : identification, synthèse, points d'attention, définition de l'application, développement, chronologie. À utiliser dès qu'on demande un rapport sur l'activité d'une personne (ex. « write a report about XXX activity », « fais le rapport d'activité de XXX »)."
---

# Compétence : rapport-activite-etudiant

**Rôle de l'agent :** on te demande de rédiger le rapport d'activité GitHub d'un étudiant du projet (ex. « write a report about ARDACHAM Mahamat activity »). Tu produis un fichier markdown **exactement conforme au template** `report-template.md` (à la racine de ce skill) : mêmes sections, même ordre, même esprit. Le rapport est un audit : chaque affirmation doit être vérifiée par une commande, jamais supposée. Langue du rapport : **français**.

**Fichier produit :** `NOM-PRENOM.md` à la **racine du dépôt** — `NOM` en majuscules et `PRENOM` en capitale, **exactement comme dans la colonne « Nom — Prénom » du `README.md`** (ex. `ARDACHAM-Mahamat.md`). Ne pas committer sauf demande explicite.

## 1. Structure imposée du rapport (non négociable)

Le rapport suit **exactement** l'ordre et les titres du template :

1. **Titre** : `# {{NOM}} {{PRENOM}} — Activité GitHub`
2. **Chapeau** (citation) : « Audit généré le **DATE** à partir de l'API GitHub et de l'historique git du dépôt [owner/repo](url). »
3. **`## Identification`** — tableau : Nom — Prénom, Pseudo GitHub (lien profil), Email, Équipe (n° + nom + périmètre).
4. **`## Synthèse`** — tableau d'indicateurs : commits sur `main`, commits (branches), PRs créées, issues créées, issues assignées (dont ouvertes non traitées), commentaires, discussions, reviews.
5. **`## ⚠️ Points d'attention`** — liste numérotée (règles en § 3.3).
6. **`## 1. Définition de l'application / choix du projet`** — sous-sections : Contexte / Implication de l'étudiant / Commentaires « faibles » / Commentaires « forts » / Bilan de l'implication (§ 3.4).
7. **`## 2. Développement`** — sous-sections : Commits / Pull requests / Issues créées / **Issues assignées mais non traitées** / Commentaires (développement).
8. **`## Chronologie des faits saillants`** — tableau date → événement.

Toute section reste présente même vide : on écrit alors explicitement « Aucun. » / « Aucune. » / « Aucun point d'attention particulier. » — **jamais de section supprimée**.

## 2. Procédure

### Étape 1 — Identifier l'étudiant

1. Lire le `README.md` (section « Teams ») : colonne « Nom — Prénom » ↔ « Identifications GitHub (pseudo + mails) ». Y prendre le nom exact (pour le titre et le nom du fichier), le(s) login(s) GitHub, l'email, l'équipe et son périmètre.
2. Plusieurs logins pour la même personne (ex. « même personne, identité Git ») : en couvrir **tous** (commits, issues, PRs, commentaires par login), et le mentionner dans l'Identification.
3. Si le nom demandé n'est pas dans le README (compte non identifié) : utiliser le login donné, laisser « (nom ?) » dans le titre, et le signaler dans le chapeau.

### Étape 2 — Collecter les données (lecture seule)

Vérifier d'abord : `git remote -v` (owner/repo) et `gh auth status`.
Si le skill `audit-activite-projet` est disponible, ses scripts `scripts/*.sh` couvrent déjà la collecte (voir son SKILL.md) ; les commandes ci-dessous sont l'équivalent direct.

**Commits — deux sources obligatoires** (le piège n°1, § 4) :

```bash
# 1. branche par défaut (main) seulement :
gh api "repos/OWNER/REPO/commits?author=LOGIN&per_page=100" \
  --jq '[.[] | {sha: .sha[0:7], date: .commit.author.date, msg: (.commit.message | split("\n")[0])}]'

# 2. toutes les branches (fetch local) :
git fetch --quiet origin
git --no-pager log --all --format='%h|%an|%ae|%ad|%s' --date=short --author='{LOGIN|EMAIL}'
```

**Pull requests créées :**

```bash
gh pr list --repo OWNER/REPO --author LOGIN --state all --limit 100 \
  --json number,title,state,createdAt,mergedAt,baseRefName,headRefName,url
# pour chaque PR :
gh pr view N --repo OWNER/REPO --json title,state,createdAt,mergedAt,additions,deletions,changedFiles,commits,files \
  --jq '{..., commits: [.commits[] | {sha: .oid[0:7], author: .commit.author.name, msg: ((.commit.message // "") | split("\n")[0])}], files: [.files[].path]}'
gh pr checks N --repo OWNER/REPO      # état CI
gh pr view N --repo OWNER/REPO --json reviews --jq '[.reviews[] | {user: .author.login, state}]'
```

**Issues créées et assignées :**

```bash
gh issue list --repo OWNER/REPO --author LOGIN --state all --limit 100 \
  --json number,title,state,stateReason,createdAt,closedAt,assignees
gh issue list --repo OWNER/REPO --assignee LOGIN --state all --limit 100 \
  --json number,title,state,createdAt,updatedAt,comments
# cas subtils (ré-ouverture, regroupement, qui a clos) :
gh api "repos/OWNER/REPO/issues/N/timeline" --jq '[.[] | {event, at: .created_at, actor: (.actor.login // null)}]'
```

**Commentaires (issues + PRs) — sur tout le dépôt, filtrés par auteur :**

```bash
gh api --paginate "repos/OWNER/REPO/issues/comments?per_page=100" \
  --jq '[.[] | select(.user.login=="LOGIN") | {issue: .issue_url, createdAt: .created_at, body: .body}]'
gh api --paginate "repos/OWNER/REPO/pulls/comments?per_page=100" \
  --jq '[.[] | select(.user.login=="LOGIN") | {pr: .pull_request_url, path, createdAt: .created_at, body: .body}]'
```

**Discussions — GraphQL uniquement, avec les réponses imbriquées** (pièges n°2 et n°3, § 4). D'abord la vue d'ensemble (REST), puis le contenu par lots de 3–4 discussions :

```bash
# vue d'ensemble (toutes les discussions, auteurs, compteurs) :
gh api --paginate "repos/OWNER/REPO/discussions?per_page=100" \
  --jq '[.[] | {number, title, author: .user.login, comments: .comments}]'

# contenu complet d'un lot (post d'origine + commentaires + RÉPONSES) :
gh api graphql -f query='query { repository(owner: "OWNER", name: "REPO") {
  d6: discussion(number: 6) { number title createdAt author { login } body comments(first: 100) { nodes { author { login } createdAt body replies(first: 100) { nodes { author { login } createdAt body } } } } }
  d7: discussion(number: 7) { number title createdAt author { login } body comments(first: 100) { nodes { author { login } createdAt body replies(first: 100) { nodes { author { login } createdAt body } } } } }
}'
```

Ne **jamais** faire une seule requête GraphQL couvrant toutes les discussions avec replies : `MAX_NODE_LIMIT_EXCEEDED` (500 000 nœuds).

**Contexte « définition de l'application » :** pour la section 1, il faut situer **où et comment** le choix de l'application s'est opéré. Sur le projet BOOM! c'est la discussion **#2 « Concevoir un jeu vidéo en équipe »** (concept, nom de l'application, mécaniques, moteur, découpage des équipes, architecture) — lire son post d'origine et repérer les jalons (date + auteur) ; vérifier la participation de l'étudiant dans ce fil (commentaires **et** réponses). Adapter si le projet change de discussion principale.

### Étape 3 — Rédiger

Remplir le template `report-template.md` section par section, en français :

- dates `dd/mm/aaaa` (ou `dd/mm hh:mm` dans la chronologie) ;
- liens cliquables : issues `https://github.com/OWNER/REPO/issues/N`, PRs `.../pull/N`, commits `.../commit/SHA7`, discussions `.../discussions/N`, profil `https://github.com/LOGIN` ;
- citations exactes entre guillemets français (« … »), tronquées par « … » si nécessaire ;
- les compteurs de la **Synthèse** doivent être cohérents avec le détail des sections suivantes.

### Étape 4 — Vérification finale

- Recouper les compteurs (Synthèse ↔ détail) : nombre de commits, de PRs, d'issues, de commentaires.
- Chaque « non traité » / « rouge » / « partagé » doit s'appuyer sur une donnée observée (stateReason, état de `gh pr checks`, auteurs des commits de la branche).
- Relire les règles du § 3 (points d'attention, faibles/forts) avant d'envoyer.

## 3. Règles de contenu

### 3.1 Identification & Synthèse

Faits bruts, sans jugement. La Synthèse donne la vue d'ensemble chiffrée ; les jugements vont dans les Points d'attention et les Bilans.

### 3.2 Définition — « faibles » vs « forts »

- **Commentaire « faible »** : validation (« ok », « ça me va », « bonne idée »), point d'avancement / information, organisation pure (désignation d'un responsable, logistique) — **aucun contenu nouveau** sur l'application.
- **Commentaire « fort »** : le collaborateur **propose** quelque chose — le concept ou le nom de l'application, une mécanique, une fonctionnalité, un choix technique, une architecture — ou pose une question qui oriente le design.
- Chaque commentaire de l'étudiant sur un sujet de définition/discussion doit être classé dans l'une des deux listes, avec citation. Les listes vides s'écrivent « Aucun. » (avec, pour les forts, la phrase standard du template).
- Le **Bilan de l'implication** est un paragraphe qualitatif : niveau (très limitée / limitée / moyenne / forte), nature (organisationnelle / informative / propositive), timing par rapport à la phase de définition.

### 3.3 Points d'attention

**Admissibles** (problèmes de workflow / collaboration) :

- issue assignée à l'étudiant, ouverte, **non traitée** (aucun commentaire, checklist non mise à jour, PR liée en échec ou non mergée) ;
- PR ouverte non mergée, CI en échec ;
- branche partagée : commits d'un **autre** étudiant inclus dans la PR ;
- titre de PR trompeur par rapport au contenu réel ;
- autre anomalie Git/workflow vérifiée (ex. issue ré-ouverte sans traitement).

**Exclus** (ne jamais les signaler) :

- « aucun commit sur `main` » / travail non mergé : **`main` est gérée via des PR par une équipe dédiée**, c'est le fonctionnement normal ;
- les blocages et dépendances **internes au projet** (ex. attendre une réponse d'une autre équipe) : ce sont des éléments de projet, pas des points d'attention sur l'étudiant.

### 3.4 Développement

- **Commits** : distinguer `main` des branches ; lier chaque SHA ; indiquer la répartition (« Tous sur la branche `X`, aucun sur `main`. »).
- **PRs** : état (🟢 mergée / 🟡 ouverte / 🔴 ouverte CI en échec), branche, volume, CI, reviews, fichiers, et les commits contenus **avec leurs auteurs** (c'est là qu'on détecte la branche partagée).
- **Issues** : table de l'ensemble des issues créées avec **motif de clôture** (`stateReason` : `not_planned` ≠ `completed`) ; sous-section dédiée « **Issues assignées mais non traitées** » — c'est la sous-section la plus importante du rapport : pour chaque issue ouverte assignée à l'étudiant (ou qu'il a créée et laissée ouverte sans assignation), expliquer précisément pourquoi elle est considérée non traitée.
- **Commentaires (développement)** : les commentaires hors définition (sur PRs d'implémentation, suivi d'issues de dev) ; préciser s'il y a eu des reviews sur les PR des autres.

### 3.5 Chronologie des faits saillants

Tableau date → événement, du premier au dernier fait saillant (création du fil d'équipe, création des issues, ouverture de PR, clôtures, pushs d'autrui sur sa branche, état actuel). Événements factuels uniquement, avec les logins des autres acteurs quand pertinent.

## 4. Pièges connus (vérifiés empiriquement)

1. **`commits?author=` ne couvre que la branche par défaut.** Un étudiant peut avoir 0 commit côté API et plusieurs commits sur une feature branch. Toujours croiser avec `git fetch && git log --all --author=`. Inversement, les commits des autres sur la même branche apparaîtront dans la PR — vérifier l'auteur de chaque commit contenu.
2. **Les discussions ont des réponses imbriquées.** Le compteur REST (`comments`) ≠ nombre de commentaires de premier niveau. GraphQL : lire `comments.nodes[].replies.nodes[]`. Un étudiant peut « ne participer à aucune discussion » au niveau 1 mais avoir des réponses cachées (ou l'inverse) — ne conclure qu'après avoir lu les deux niveaux.
3. **Limite GraphQL 500 000 nœuds.** Pas de requête « toutes les discussions + replies » d'un coup : lots de 3–4 discussions par appel.
4. **Issues et PRs partagent l'espace de numéros.** L'API REST `/issues` inclut les PRs (filtrer sur `.pull_request == null`) ; `gh issue list` les exclut déjà. Citer un numéro sans vérifier qu'il s'agit bien d'une issue (et non d'une PR) est une erreur classique.
5. **`stateReason` fait la différence.** `NOT_PLANNED` = fermée sans être traitée (souvent regroupée dans une tâche parente) ; `COMPLETED` = traitée ; une issue `OPEN` avec `stateReason: REOPENED` a été fermée puis ré-ouverte (vérifier **par qui** dans la timeline — un tiers peut l'avoir ré-ouverte, ce qui la rend « attendue »).
6. **`.commit.message` peut être `null`** dans `gh pr view --json commits` : toujours `( // "")` dans le `jq`.
7. **Le dépôt est actif pendant l'audit.** Dater le rapport (chapeau) ; si deux appels successifs divergent, c'est le dépôt qui a bougé, pas un bug.
8. **La sortie terminal est parfois tronquée** : compter avec `jq 'length'` / `wc -l` avant de conclure à un écart.
9. **Une issue fermée n'est pas forcément « traitée »** : lire `closedAt` + `stateReason` (+ timeline si doute) avant d'annoncer « closed ».

## 5. Garde-fous

- **Lecture seule** pendant la collecte : jamais `push`, `create`, `edit`, `merge`, `close`. La seule écriture est le fichier rapport `NOM-PRENOM.md` (et ce uniquement après collecte).
- Ne pas inventer : si une donnée n'est pas disponible (ex. `gh` non authentifié), le dire dans le rapport (« donnée non vérifiée ») plutôt que de la supposer.
- Le rapport est un document de travail pour l'encadrement : ton factuel, pas de blâme, les jugements sont réservés aux sections prévues (Points d'attention, Bilans, Issues non traitées).

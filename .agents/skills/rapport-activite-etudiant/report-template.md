# {{NOM}} {{PRENOM}} — Activité GitHub

> Audit généré le **{{DATE_JJJJAAAA}}** à partir de l'API GitHub et de l'historique git du dépôt [`{{OWNER}}/{{REPO}}`](https://github.com/{{OWNER}}/{{REPO}}).

## Identification

| | |
|---|---|
| Nom — Prénom | **{{NOM}} {{PRENOM}}** |
| Pseudo GitHub | [`{{LOGIN}}`](https://github.com/{{LOGIN}}) |
| Email | {{EMAIL}} |
| Équipe | **{{N°}}. {{NOM ÉQUIPE}}** — {{PÉRIMÈTRE (ex. `types/`, `src/core/`)}} |

## Synthèse

| Indicateur | Valeur |
|---|---|
| Commits sur `main` | {{N}} |
| Commits (branches) | {{N}} ({{branches concernées}}, {{période}}) |
| Pull requests créées | {{N}} — {{état synthétique : ouverte(s)/fermée(s), CI, mergée(s)}} |
| Issues créées | {{N}} ({{N}} fermées, **{{N}} ouvertes**) |
| Issues assignées | {{N}} — dont **{{N}} ouverte(s) non traitée(s)** ({{numéros}}) |
| Commentaires (issues / PR) | {{N}} |
| Discussions | {{N}} créée(s), **{{N}} commentaire(s) posté(s) dans les discussions** |
| Reviews de PR d'autres membres | {{N}} |

## ⚠️ Points d'attention

{{N points numérotés en gras d'introduction, un par problème de workflow / collaboration constaté.
Exemples admissibles :
- issue assignée ouverte sans traitement (pas de commentaire, checklist non mise à jour, PR liée rouge / non mergée) ;
- PR ouverte non mergée avec CI en échec ;
- branche partagée : commits d'un autre étudiant inclus dans la PR ;
- titre de PR trompeur par rapport au contenu réel.
NE PAS y signaler :
- « aucun commit sur main » — main est gérée via des PR par une équipe dédiée, ce n'est pas un problème ;
- les blocages / dépendances internes au projet (coordination inter-équipes) : ce sont des éléments de projet, pas des points d'attention.
Si rien à signaler : « Aucun point d'attention particulier. »}}

## 1. Définition de l'application / choix du projet

### Contexte : où et comment l'application a été définie

{{Le lieu principal (discussion(s)) où le choix de l'application s'est opéré : numéro, titre, auteur, date d'ouverture, nombre de commentaires et de participants.}}

| Date | Événement | AUTEUR |
|---|---|---|
| {{dd/mm hh:mm}} | {{jalon : concept retenu, nom de l'application, mécaniques, choix technique, découpage des équipes, auto-assignation, architecture, prompt…}} | {{login}} |

Participants : {{liste des logins distincts}} — **{{LOGIN}} y figure / n'y figure pas**.

### Implication de l'étudiant

| Lieu | Contribution | Nature |
|---|---|---|
| Discussion #{{n}} « {{titre}} » | {{auteur / N commentaires / résumés}} | {{organisationnel / informatif / proposition…}} |
| Discussion #{{n}} (choix de l'application) | {{…}} | {{…}} |
| Issue #{{n}} « {{titre}} » | {{N commentaire(s)}} | {{…}} |

### Commentaires « faibles » (validation, information, organisation — sans proposition)

{{n. **Lieu** (date) :
> citation exacte (tronquée avec « … » si besoin)

Une phrase sur le caractère non propositif.
Ou : « Aucun. »}}

### Commentaires « forts » (proposition de l'application ou de fonctionnalités)

{{n. **Lieu** (date) :
> citation exacte

Ou, s'il n'y en a aucun : « **Aucun.** L'étudiant n'a proposé ni le concept de l'application, ni de mécanique, ni de fonctionnalité, ni de choix technique, dans aucune discussion ni aucune issue. »}}

### Bilan de l'implication

{{Un paragraphe : niveau d'implication (très limitée / limitée / moyenne / forte), nature des apports (organisationnelle, informative, propositive), timing par rapport à la phase de définition (avant / pendant / après), ce qui manque.}}

## 2. Développement

### Commits ({{N}})

{{Répartition : « Tous sur la branche `X`, aucun sur `main`. » ou répartition par branche.}}

| SHA | Date | Message |
|---|---|---|
| [`{{sha7}}`](https://github.com/{{OWNER}}/{{REPO}}/commit/{{sha7}}) | {{dd/mm/aaaa}} | {{message du commit}} |

### Pull requests

#### [#{{n}}](https://github.com/{{OWNER}}/{{REPO}}/pull/{{n}}) — « {{titre}} » — {{🟢 mergée / 🟡 ouverte / 🔴 ouverte, CI en échec}}

| | |
|---|---|
| Branche | `{{head}}` → `{{base}}` |
| Créée le | {{dd/mm/aaaa hh:mm}} |
| Volume | {{N}} fichiers, **+{{A}} / −{{D}}** |
| CI | {{✅ succès / ❌ échec — nom du check}} |
| Reviews | {{aucune / qui, avec quel verdict}} |
| Commits contenus | {{N}} ({{dont N de {{autres logins}}} si la branche est partagée) |

**Fichiers modifiés** : {{liste}}

{{Commentaires notables de l'étudiant sur la PR : date + citation.}}

### Issues créées ({{N}})

| # | Titre | État | Détail |
|---|---|---|---|
| [#{{n}}](https://github.com/{{OWNER}}/{{REPO}}/issues/{{n}}) | {{titre}} | {{✅ fermée le dd/mm hh:mm / ❌ fermée le dd/mm hh:mm / 🟢 ouverte — {{assignée / sans assignation}}, {{N}} commentaire(s)}} | {{motif de clôture : `not_planned` (regroupée dans #X), `completed`, ré-ouverte par {{login}}, …}} |

#### Issues assignées mais non traitées

{{- **[#{{n}}](url)** ({{assignée à {{LOGIN}} / créée par lui}}, ouverte) : {{pourquoi non traitée : aucun commentaire, checklist non mise à jour, PR liée en échec / non mergée…}}
Ou : « Aucune. »}}

### Commentaires (développement)

{{Sur l'issue #{{n}} « {{titre}} » (date) :
> citation

Sur sa PR #{{n}} (date) :
> citation

Aucun commentaire de review sur les PR des autres membres. (adapter)}}

## Chronologie des faits saillants

| Date | Événement |
|---|---|
| {{dd/mm hh:mm}} | {{événement factuel, avec les logins des autres acteurs quand pertinent}} |

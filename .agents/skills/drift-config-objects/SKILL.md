---
name: drift-config-objects
description: "Détection des dérives de configuration Bombs/Objects : des valeurs du domaine (bombes, items, effets, explosions) codées en dur ailleurs que dans src/objects/config.ts, la source de vérité de l'équipe. À utiliser dès qu'on demande de « vérifier les dérives de config » ou « config drift », avant d'ouvrir/merger une PR qui change une valeur bombes/items/effets, ou quand deux fichiers semblent définir deux valeurs différentes pour le même paramètre de gameplay. Lecture seule hors src/objects/ : le skill rapporte, il ne corrige jamais le code d'une autre équipe."
---

# Compétence : drift-config-objects

**Rôle de l'agent :** détecter systématiquement les valeurs du domaine Bombs/Objects qui
sont codées en dur en dehors de `src/objects/config.ts` — au lieu de laisser deux sources
de vérité diverger jusqu'à la contradiction.

**D'où vient ce skill :** l'incident #168 — `DEFAULT_SHIELD_DURATION = 300` dans
`src/objects/items.ts` (PR #158) vs `EFFECT_DURATIONS.shield` dans `src/objects/config.ts`
(PR #160) : 60× d'écart sur le même bouclier, découvert par accident lors d'une review
croisée. Ce skill transforme la découverte accidentelle en vérification systématique.

## 0. Prérequis

1. `git fetch` récent — la dérive est évaluée sur l'état le plus frais de `main`, **plus
   les PRs ouvertes du domaine** : les fichiers nouveaux (ex. `items.ts`) n'existent souvent
   que sur une PR pas encore mergée. Les lire via
   `gh api repos/<owner>/<repo>/contents/<fichier>?ref=<head_sha>`.
2. La source de vérité = `src/objects/config.ts` (tâche 1.1, issue #87). Si le fichier n'est
   pas encore sur `main`, le signaler : on évalue alors les PRs entre elles, en précisant
   quelle version de la config fait référence.
3. Unités : tous les timers et durées sont en **ticks** ; 1 tick = 1 s par défaut
   (`DEFAULT_TICK_MS = 1000` dans `src/controller/GameController.ts`). Toujours raisonner en ticks.

## 1. Étape 1 — Inventaire de la source de vérité

Lire `src/objects/config.ts` et lister chaque constante exportée avec sa valeur courante.
C'est la référence : tout le reste se compare à ça.

## 2. Étape 2 — Chasse aux valeurs suspectes

Trois greps complémentaires sur `src/` (et `types/`) :

1. **Nombres en dur dans des champs du domaine** :
   `grep -rnE "(timer|range|damage|duration|chance|weight|despawn)\s*[:=]\s*[0-9]" src/ --include="*.ts"`
2. **Constantes au nom du domaine** :
   `grep -rnE "(BOMB_|ITEM_|EFFECT_|FUSION|RANGE|DAMAGE|DURATION|DROP|DESPAWN|WEIGHT|SHIELD)" src/ --include="*.ts"`
3. **Marqueurs explicites** (les plus fiables : quelqu'un a déjà identifié la dette) :
   `grep -rn "TODO(#87)\|à migrer.*config\|config centrale" src/ --include="*.ts"`

Exclure toujours : `src/objects/config.ts` lui-même, et les tests qui *assertent* des
valeurs de config (un `expect(X).toBe(15)` est un filet de sécurité, pas une dérive).

## 3. Étape 3 — Classification

| Verdict | Critère | Exemple réel |
|---|---|---|
| 🔴 **DRIFT** | valeur différente de la config pour le même paramètre | `items.ts` : shield 300 vs config 15 |
| 🟡 **DUPLICATE** | même valeur, mais dupliquée hors de la config | `core/actions.ts` : `BOMB_FUSION = 3` vs `BOMB_FUSION_TICKS = 3` |
| ⚪ **ORPHAN** | valeur du domaine absente de la config | à trancher : ajouter à la config, ou légitimement locale |
| ✅ **OK** | importe déjà la config | `owner.bombStats?.range ?? BOMB_DEFAULT_RANGE` |

Anti-faux-positifs :
- Un nombre qui n'est pas du domaine (taille de sprite, volume, grille, pixels) n'est **pas** une dérive.
- Un fallback qui importe la config (`?? BOMB_DEFAULT_RANGE`) = ✅ OK.
- En cas de doute sur le sens d'un nombre : le signaler en ⚪ ORPHAN avec une question,
  jamais en 🔴 DRIFT.

## 4. Étape 4 — Le rapport

Format fixe, en français :

```
## Rapport de dérive — source de vérité : `src/objects/config.ts`

| Fichier | Valeur en dur | Config | Verdict | Action |
|---|---|---|---|---|
| src/objects/items.ts:21 | DEFAULT_SHIELD_DURATION = 300 | EFFECT_DURATIONS.shield = 15 | 🔴 DRIFT (20×) | … |

**Bilan :** X 🔴 · Y 🟡 · Z ⚪
```

## 5. Périmètre (non négociable)

- **Lecture seule** sur tout ce qui est hors `src/objects/` : le skill *signale*, il ne
  *corrige* jamais `core/`, `characters/`, `render/`, `app/`.
- Les correctifs dans `src/objects/` passent par une PR normale du périmètre, avec tests.
- Les 🟡 localisés chez une autre équipe partent en commentaire sur le fil de coordination
  (ex. issue #29), jamais en patch direct.

## 6. Quand l'exécuter

- À la demande : « vérifie les dérives de config ».
- Avant de merger une PR Bombs/Objects qui change une valeur : le rapport doit être **0 🔴**.
- Après le merge d'une PR du domaine (nouveau fichier = nouvelle surface de dérive).

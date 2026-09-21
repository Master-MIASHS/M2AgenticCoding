---
name: boom-pr-workflow
description: Git and PR workflow for BOOM! — main is protected, branch naming, local CI checks, SSH push, PR link, commit attribution, and known CI failures. Use when committing, pushing or preparing a pull request.
---

# Workflow Git / PR de BOOM!

`main` est protégé sur GitHub : jamais de push direct, toujours branche + Pull Request.

## Branches

Une branche par lot, depuis `main` à jour : `feat/<sujet>` (ex. `feat/hud-bombergame`, `feat/lobby`, `feat/home-shell`), `chore/<sujet>` pour l'outillage. Ne commiter que les fichiers de son périmètre (`git add <fichiers>`, pas `git add -A`).

## Avant de pousser : rejouer la CI en local

```bash
npm run check && npm run build     # doivent passer
npm run lint                       # échoue : pas d'eslint.config.* (ESLint 10) et --ext n'existe plus
npm run test                       # échoue s'il n'y a aucun fichier de test
```

`lint` et `test` sont des problèmes de setup connus, à traiter par l'équipe Testing/Integration/CI (config ESLint, dépendance `typescript-eslint`). Ne pas les corriger dans une PR de fonctionnalité : PR séparée `chore/ci-...`. Ajouter au moins un test dans son périmètre règle le cas `test` (il faut alors le `vitest.config.ts` de `feat/home-shell`, voir skill `boom-svelte-component`). Seul `lint` reste alors rouge.

Avant de rebaser/merger, `git fetch origin` : `main` avance vite (types `Position`/`Map` déjà mergés). Les `Mock*` locaux sont à remplacer par `types/` au fur et à mesure.

## Pousser

Le HTTPS n'a pas de credentials sur cette machine ; le remote `origin` utilise SSH :

```bash
git remote set-url origin git@github.com:maximiliense/M2AgenticCoding.git
git push -u origin <branche>
```

`gh` n'est pas installé : la PR s'ouvre via le lien affiché au push, `https://github.com/maximiliense/M2AgenticCoding/pull/new/<branche>`.

## Commits

Messages en style conventionnel (`feat(app): ...`, `chore: ...`). Terminer par la ligne d'attribution : `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`. Description de PR terminée par `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

## Description de PR

Indiquer l'équipe et le lot, les fichiers touchés, le résultat de `check`/`build`, et les échecs `lint`/`test` connus s'ils subsistent.

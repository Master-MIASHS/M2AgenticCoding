---
name: boom-svelte-component
description: Conventions for writing Svelte components in src/app/ (Svelte/Application team) — Svelte 5 runes, props, mocked types, BEM styles, and what a component must never do. Use when creating or editing Home, Lobby, Hud, BomberGame or App.
---

# Composants Svelte de BOOM!

Périmètre : équipe Svelte/Application, dossier `src/app/`. Ne jamais importer Phaser ni `core/` depuis un composant : passer par `GameController` (pas encore implémenté).

## Conventions (déjà appliquées dans `Hud.svelte` et `BomberGame.svelte`)

- **Svelte 5 runes** : `$props()`, `$derived()`, `$state()`. Pas de `export let`.
- **Props** : une `interface Props` typée, déstructurée avec `let { ... }: Props = $props()`. Valeurs par défaut dans la déstructuration.
- **Événements** : props callback (`onGameOver?: (winnerId: string | null) => void`), pas de `on:gameOver` ni `createEventDispatcher`.
- **Types** : `types/` est encore vide (Core/Rules ne l'a pas figé). Déclarer des types locaux préfixés `Mock` (`MockPlayer`, `MockMap`) avec le commentaire `// TODO(Core/Rules): remplacer par types/<X>.ts une fois les interfaces figées.` Ne jamais modifier `types/` : signaler l'insuffisance à Core/Rules.
- **Styles** : bloc `<style>` scopé, classes en BEM (`hud__player--dead`).
- **Données** : mockées en dur tant que `GameController` n'existe pas. Pas de state global.

## Contrat `<BomberGame />`

Props `map`, `players`, `onGameOver?`. Un `div` de montage lié par `bind:this={phaserMount}` où Phaser s'instanciera plus tard. Le composant ne modifie jamais le GameState : il signale des intentions au Game Controller.

## Répartition connue

- Lot A : `Home.svelte` + `App.svelte` (bascule d'écran, assemblage en dernier).
- Lot B : `Lobby.svelte`.
- Lot C : `Hud.svelte` + `BomberGame.svelte`.

Ne pas éditer le fichier d'un·e collègue : le noter en commentaire de PR. Ne pas toucher `App.svelte` sans passer par le lot A.

## Tests

Un test par composant dans `src/app/__tests__/<Composant>.test.ts`, avec `@testing-library/svelte` (`render`, `screen`, `fireEvent`, `cleanup`).

- Le `vitest.config.ts` (plugin `svelte()`, jsdom, `resolve.conditions: ['browser']`) est introduit par la PR `feat/home-shell`. Sans lui, `mount()` de Svelte 5 échoue avec `lifecycle_function_unavailable` (Svelte résout sa build serveur). Tant que cette PR n'est pas mergée, l'importer temporairement pour tester en local (`git show origin/feat/home-shell:vitest.config.ts > vitest.config.ts`) **sans le commiter**.
- Ne pas modifier ce fichier depuis une PR de composant : il relève de l'équipe Testing/CI.
- Garder `// @vitest-environment jsdom` en tête de chaque fichier de test (convention de `Home.test.ts`), et `afterEach(cleanup)`.
- Tester le contrat (rendu, callbacks, classes), pas l'implémentation : les tests doivent survivre au remplacement d'un placeholder par le vrai composant.

## Piège svelte-check

Un composant sans `$props()` (placeholder) voit ses props typées `never` : lui passer `onStart` ou `config` fait échouer `npm run check` pour tout le monde. Déclarer d'abord `interface Props` + `$props()` dans le composant avant de le brancher ailleurs.

# Svelte + TS + Vite

This template should help get you started developing with Svelte and TypeScript in Vite.

## Recommended IDE Setup

[VS Code](https://code.visualstudio.com/) + [Svelte](https://marketplace.visualstudio.com/items?itemName=svelte.svelte-vscode).

## Need an official Svelte framework?

Check out [SvelteKit](https://github.com/sveltejs/kit#readme), which is also powered by Vite. Deploy anywhere with its serverless-first approach and adapt to various platforms, with out of the box support for TypeScript, SCSS, and Less, and easily-added support for mdsvex, GraphQL, PostCSS, Tailwind CSS, and more.

## Technical considerations

**Why use this over SvelteKit?**

- It brings its own routing solution which might not be preferable for some users.
- It is first and foremost a framework that just happens to use Vite under the hood, not a Vite app.

This template contains as little as possible to get started with Vite + TypeScript + Svelte, while taking into account the developer experience with regards to HMR and intellisense. It demonstrates capabilities on par with the other `create-vite` templates and is a good starting point for beginners dipping their toes into a Vite + Svelte project.

Should you later need the extended capabilities and extensibility provided by SvelteKit, the template has been structured similarly to SvelteKit so that it is easy to migrate.

**Why `global.d.ts` instead of `compilerOptions.types` inside `jsconfig.json` or `tsconfig.json`?**

Setting `compilerOptions.types` shuts out all other types not explicitly listed in the configuration. Using triple-slash references keeps the default TypeScript setting of accepting type information from the entire workspace, while also adding `svelte` and `vite/client` type information.

**Why include `.vscode/extensions.json`?**

Other templates indirectly recommend extensions via the README, but this file allows VS Code to prompt the user to install the recommended extension upon opening the project.

**Why enable `allowJs` in the TS template?**

While `allowJs: false` would indeed prevent the use of `.js` files in the project, it does not prevent the use of JavaScript syntax in `.svelte` files. In addition, it would force `checkJs: false`, bringing the worst of both worlds: not being able to guarantee the entire codebase is TypeScript, and also having worse typechecking for the existing JavaScript. In addition, there are valid use cases in which a mixed codebase may be relevant.

**Why is HMR not preserving my local component state?**

HMR state preservation comes with a number of gotchas! It has been disabled by default in both `svelte-hmr` and `@sveltejs/vite-plugin-svelte` due to its often surprising behavior. You can read the details [here](https://github.com/rixo/svelte-hmr#svelte-hmr).

If you have state that's important to retain within a component, consider creating an external store which would not be replaced by HMR.

```ts
// store.ts
// An extremely simple external store
import { writable } from "svelte/store";
export default writable(0);
```

# M2AgenticCoding

## Déploiement

Le jeu est publié sur GitHub Pages à l'URL
`https://maximiliense.github.io/M2AgenticCoding/`, via le workflow
`.github/workflows/deploy.yml` qui se déclenche à chaque push sur `main`
(ou manuellement via `workflow_dispatch`).

> **Action manuelle requise une seule fois** (droits admin sur le dépôt) :
> dans *Settings → Pages*, régler *Source* sur **GitHub Actions** (pas
> « Deploy from a branch »). Sans ce réglage, le workflow construit et
> uploade l'artefact mais aucune page n'est servie.

## Teams

Les équipes du projet **BOOM!** et leur périmètre. Chaque équipe ne travaille que sur son périmètre et communique avec les autres via les interfaces partagées de `types/`.

### 1. Core / Rules — `types/`, `src/core/`

Source de vérité du jeu : `GameState`, actions (`movePlayer`, `placeBomb`, `tick`, `resolveExplosion`) et règles de collision / victoire-défaite. TypeScript pur — aucune dépendance Phaser ni Svelte.

| Nom — Prénom     | Identifications GitHub (pseudo + mails) |
| ---------------- | --------------------------------------- |
| ARDACHAM Mahamat | `mahamatarda` — justarda33@gmail.com    |
| Ilyas El Boujadaini   | `ilyaselb34` -  elbj.ilyas@gmail.com |
| Idriss Makroum   | `drikomak` — drikomak@gmail.com         |

### 2. Phaser / Rendering — `src/render/`

Lit le `GameState` et affiche la partie : scènes Phaser, sprites, animations, caméra, input clavier, sons. Signale des intentions (`onPlayerMove`), ne modifie jamais l'état du jeu.

| Nom — Prénom | Identifications GitHub (pseudo + mails)                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------- |
| BOUEKE Omer Bokassa | `Bokassa09` — bouekeomerbocassa@gmail.com |
| BERTHOU Lucas| `Crunch68` — lucas.berthou3@gmail.com                                                                      |
| Aimane Okha  | `aimaneok` — ayman.okha@gmail.com ; `evoloftgames` — evoloftgames@gmail.com (même personne, identité Git) |

### 3. Generation / Maps — `src/generation/`

Génération procédurale des cartes (random, DFS/backtracking, Prim, automates cellulaires) avec garantie d'accessibilité des spawns. Produit une `Map`, ne l'interprète pas.

| Nom — Prénom     | Identifications GitHub (pseudo + mails)  |
| ---------------- | ---------------------------------------- |
| NDIAYE Moustapha | `tafisko57` — taphandiaye570@gmail.com   |
| Laasili Omia     | `omialaasili` — laasiliomia@gmail.com    |
| Ahamada Anziza   | `anzizaahmd` — anziza.ahamada1@gmail.com |
| Mouhoub Akil | `akilmhb-eng` — akilmhb@gmail.com |

### 4. Characters — `src/characters/`

Modèle des personnages (position, direction, vitesse, état), mouvement et statistiques. Aucun `Phaser.Sprite` ici — le lien passe par le `CharacterRenderer` côté Rendering.


| Nom — Prénom          | Identifications GitHub (pseudo + mails)                    |
| --------------------- | ---------------------------------------------------------- |
| El Alaoui Youssef     | `YoussefElAlaoui10`                                        |
| Gomis Mélanie         | `Melanie-Gomis` — melanie.gomis@etu.univ-montp3.fr         |
| Yanis Bencharif       | `yanis624`                              |

### 5. Bombs / Objects — `src/objects/`

Bombes, explosions, chaînes d'explosions, blocs destructibles et bonus. Travaille avec le Game Core, pas avec Svelte ni Phaser.

| Nom — Prénom             | Identifications GitHub (pseudo + mails)                 |
| ------------------------ | ------------------------------------------------------- |
| Ruiz Maximiliano         | `Ruiz-Maximiliano`                                      |
| Romanet Clement          | `Clemroro` — 62404393+Clemroro@users.noreply.github.com |
| Randriamarotia Cédric    | `CedAndreww` — andrewcedric2@icloud.com                 |

### 6. Svelte / Application — `src/app/`

Accueil, lobby, choix de niveau, HUD, écran de victoire, scores, `GameController` et le contrat `<BomberGame/>` entre Svelte et le jeu.

| Nom — Prénom      | Identifications GitHub (pseudo + mails)   |
| ----------------- | ----------------------------------------- |
| VAUGOYEAU Louison | `louisonvgy` — vaugoyeaulouison@gmail.com |
| Mekki Ryan        | `RyanMekk` — ryanmekki11@gmail.com        |
| Martinelli Enzo   | `ZzzzooM1`                                |

### 7. Testing / Integration / CI — `tests/`, `.github/workflows/`

Tests unitaires / property / intégration de tous les modules, pipeline CI GitHub Actions et résolution des problèmes d'assemblage entre équipes.

| Nom — Prénom  | Identifications GitHub (pseudo + mails)                                                         |
| ------------- | ----------------------------------------------------------------------------------------------- |
| Chikhi Lounas | `LounasBdldso` — lounadh2.0@gmail.com ; `lounaschk` — lounas.chikhi@hotmail.com (même personne) |
| Ayoub Akkouh | `bouyaka34` — 131558411+bouyaka34@users.noreply.github.com                                      |

> **Note** : identifications issues de l'historique git du dépôt (nom + email des auteurs de commits), des profils GitHub et des déclarations dans les discussions — état au 21/09/2026. Les « ? » sont à confirmer.
>
> - Encadrement : Maximilien Servajean (`maximiliense`).

# Ennemis

Table de référence des 6 ennemis du projet, générée à partir de
[`enemyConfig.ts`](./enemyConfig.ts).

Noms alignés avec les bots déjà implémentés par l'équipe IA
(`src/bots/strategies/` sur la branche `IA_characters`) : `tracker` et
`gardien`, pas `titan`/`shielder` — cf. discussion #103.

Les dégâts de contact (`damage`) sont toujours à portée 0 — seuls les
poseurs de bombes ont une portée non nulle, et uniquement via l'explosion
de leur bombe (`bombRange`), avec des dégâts propres à cette explosion
(`bombDamage`), dissociés des dégâts de contact.

| Ennemi     | Difficulté      | Vitesse | PV | Dégâts de contact | Bombe (portée / dégâts) | Capacités |
|------------|-----------------|---------|----|--------------------|--------------------------|-----------|
| Slime      | Facile          | 0.5     | 1  | 0.5                | —                        | Aucune — se distingue uniquement par ses stats |
| Ghost      | Facile          | 0.5     | 1  | 1                  | —                        | Traverse les murs destructibles |
| Tracker    | Moyen           | 1       | 1  | 1                  | —                        | Traque en permanence le joueur vivant le plus proche |
| Bomber     | Moyen           | 1       | 1  | 0                  | 2 / 1                    | Pose des bombes, insensible à ses propres explosions — tous ses dégâts viennent de l'explosion |
| Sprinter   | Difficile       | 2       | 1  | 1                  | —                        | Fonce en ligne droite, détruit les blocs sur son passage |
| Gardien    | Moyen           | 0.5     | 3  | 1                  | —                        | Bouclier frontal (2 PV) cassé après 2 coups, régénéré après 5-8 s |

## Détails par ennemi

### Slime — Facile
- Aucune capacité particulière : sert de base de comparaison pour les autres ennemis.

### Ghost — Facile
- `canPassDestructible: true` — traverse les blocs destructibles, ignore les obstacles temporaires.
- `speed: 0.5`, aligné sur `GHOST_STATS` (`GhostBot.ts`, IA_characters) : la valeur était
  câblée dans leur création d'entité, pas seulement documentée — même situation que Tracker.

### Tracker — Moyen
- `canTrackPlayer: true` — traque en permanence le joueur vivant le plus proche.
- Pas de bombe, pas de taille spéciale : contrairement à l'ancien "Titan" (5 PV, 2x2, bombes,
  invocation de Slimes), le bot déjà implémenté (`trackerBot.ts`) est un simple chasseur
  rapide (1 PV, accélère à l'approche du joueur). On aligne la config sur le comportement
  réellement codé plutôt que l'inverse.

### Bomber — Moyen
- `canPlaceBomb: true`, `immuneToOwnExplosion: true`.
- **Aucun dégât de contact** (`damage: 0`) : tous les dégâts proviennent de l'explosion de sa bombe (`bombRange: 2`, `bombDamage: 1`).
- `bombCapacity: 1`.

### Sprinter — Difficile
- `canDestroyBlocks: true` — fonce en ligne droite et détruit les blocs sur son passage.

### Gardien — Moyen
- Bouclier frontal : `shield: { hp: 2, regenSeconds: [5, 8] }` — cassé après 2 coups, se régénère après 5 à 8 secondes.
- PV (3) et bouclier (2) confirmés cohérents avec `gardienBot.ts` (`PV : 3`, `INITIAL_SHIELD_HEALTH = 2`).

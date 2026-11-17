# Ennemis

Règles de modélisation des 6 ennemis du projet. Les valeurs (vitesse, PV,
dégâts...) vivent uniquement dans [`enemyConfig.ts`](./enemyConfig.ts) : ce
document n'en recopie aucune, pour ne pas dériver du code.

Les noms `tracker` et `gardien` sont ceux retenus par l'équipe Bots/IA
(discussion #103).

## Règles

- **Dégâts de contact (`damage`)** : toujours à portée 0. Aucun ennemi n'a de
  portée d'attaque au contact.
- **Bombes** : seuls les ennemis avec `abilities.canPlaceBomb` ont des stats de
  bombe, et ils les ont toutes les trois : `bombCapacity`, `bombRange` (portée
  de l'explosion) et `bombDamage` (dégâts de l'explosion).
- **`bombDamage` est distinct de `damage`** : un ennemi peut ne faire aucun
  dégât au contact et blesser uniquement par ses bombes (c'est le cas du
  Bomber).
- **Bouclier (`shield`)** : réservé au Gardien. Il a ses propres PV, séparés de
  la vie du personnage (`health`), et se régénère après un délai aléatoire
  compris dans `regenSeconds`.

## Rôle de chaque ennemi

| Ennemi   | Rôle |
|----------|------|
| Slime    | Aucune capacité : se distingue uniquement par ses stats |
| Ghost    | Traverse les murs destructibles (`canPassDestructible`) |
| Tracker  | Traque le joueur vivant le plus proche (`canTrackPlayer`) |
| Bomber   | Pose des bombes, insensible à ses propres explosions (`canPlaceBomb`, `immuneToOwnExplosion`) |
| Sprinter | Fonce en ligne droite et détruit les blocs sur son passage (`canDestroyBlocks`) |
| Gardien  | Bouclier frontal, cassé puis régénéré (`shield`) |

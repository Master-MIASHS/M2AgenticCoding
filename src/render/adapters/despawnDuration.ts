/**
 * TODO(Bombs/Objects) : adaptateur temporaire, à supprimer quand la configuration
 * centrale (#87) exposera le délai de disparition des bonus.
 *
 * Un bonus peut porter `despawnTimer`, le temps qu'il lui reste avant de disparaître,
 * mais pas sa durée de vie totale. Le rendu en a besoin pour savoir quand le faire
 * clignoter.
 *
 * En attendant, on retient pour chaque bonus la plus grande valeur de `despawnTimer`
 * observée, en pratique sa valeur à l'apparition. Seule l'animation en dépend : aucune
 * règle de jeu n'est calculée ici. Dès que la configuration exposera ce délai, le
 * passer à l'ItemRenderer (option `despawnDuration`) et supprimer ce fichier.
 */
export class ObservedDespawnDurations {
  private readonly durations = new Map<string, number>()

  /** Enregistre le `despawnTimer` courant d'un bonus et renvoie sa durée de vie estimée. */
  observe(itemId: string, despawnTimer: number): number {
    const duration = Math.max(this.durations.get(itemId) ?? despawnTimer, despawnTimer)
    this.durations.set(itemId, duration)
    return duration
  }

  forget(itemId: string): void {
    this.durations.delete(itemId)
  }

  clear(): void {
    this.durations.clear()
  }
}

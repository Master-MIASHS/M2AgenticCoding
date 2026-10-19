/**
 * TODO(Core/Rules) : adaptateur temporaire, à supprimer quand le Core exposera la
 * durée totale de la mèche.
 *
 * types/Bomb.ts donne le temps restant (`timer`, en ticks) mais pas la durée totale
 * de la mèche : BOMB_FUSION reste privée dans src/core/actions.ts. Le rendu en a
 * pourtant besoin pour savoir quelle part de la mèche est déjà consumée.
 *
 * En attendant, on retient pour chaque bombe la plus grande valeur de `timer`
 * observée, en pratique sa valeur à la pose. Seule l'animation en dépend : aucune
 * règle de jeu n'est calculée ici. Dès que le Core exposera cette durée, la passer
 * au BombRenderer (option `fuseDuration`) et supprimer ce fichier.
 */
export class ObservedFuseDurations {
  private readonly durations = new Map<string, number>()

  /** Enregistre le `timer` courant d'une bombe et renvoie la durée estimée de sa mèche. */
  observe(bombId: string, timer: number): number {
    const duration = Math.max(this.durations.get(bombId) ?? timer, timer)
    this.durations.set(bombId, duration)
    return duration
  }

  forget(bombId: string): void {
    this.durations.delete(bombId)
  }

  clear(): void {
    this.durations.clear()
  }
}

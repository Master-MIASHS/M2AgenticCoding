// Bilan de fin de partie, lu tel quel dans le GameState final : cause de la mort
// (posée par le Core) et statistiques (`GameState.stats`, clé absente = 0).
// Aucun calcul de règle ici : l'app ne fait que présenter ce que le Core a compté.
import type { GameState } from '../../types/GameState'
import type { DeathCause } from '../../types/Player'

export interface PlayerReport {
  playerId: string
  /** Absente si le joueur a survécu. */
  deathCause?: DeathCause
  deathSourceId?: string
  enemiesKilled: number
  cratesDestroyed: number
  itemsPicked: number
}

export function playerReports(state: GameState): PlayerReport[] {
  const stats = state.stats
  return state.players.map((player) => {
    const report: PlayerReport = {
      playerId: player.id,
      enemiesKilled: stats?.enemiesKilled[player.id] ?? 0,
      cratesDestroyed: stats?.cratesDestroyed[player.id] ?? 0,
      itemsPicked: stats?.itemsPicked[player.id] ?? 0,
    }
    if (player.deathCause) report.deathCause = player.deathCause
    if (player.deathSourceId) report.deathSourceId = player.deathSourceId
    return report
  })
}

const DEATH_CAUSE_LABELS: Record<DeathCause, string> = {
  explosion: 'Soufflé par une explosion',
  enemy: 'Touché par un ennemi',
  'sudden-death': 'Écrasé par la mort subite',
  trap: 'Victime d’une caisse piégée',
}

/** Cause de la mort en français ; `undefined` pour un survivant. */
export function deathCauseLabel(report: Pick<PlayerReport, 'playerId' | 'deathCause' | 'deathSourceId'>): string | undefined {
  if (!report.deathCause) return undefined
  if (report.deathCause === 'explosion' && report.deathSourceId === report.playerId) return 'Pris dans sa propre bombe'
  return DEATH_CAUSE_LABELS[report.deathCause]
}

// Historique des parties jouées, mémorisé dans le navigateur (aucun backend).
// Une partie est enregistrée par App.svelte quand <BomberGame> signale la fin.
const STORAGE_KEY = 'boom:history'
export const MAX_GAMES = 20

export interface GameRecord {
  /** Fin de la partie, au format ISO. */
  endedAt: string
  levelId: string
  playerCount: number
  /** Vainqueur transmis par onGameOver ; `null` en cas d'égalité ou de défaite en solo. */
  winnerId: string | null
  durationMs: number
}

export type GameOutcome = 'victory' | 'defeat' | 'draw'

export interface HistorySummary {
  games: number
  /** Victoires par id de joueur (Player n'a pas encore de `name`). */
  winsByPlayer: Record<string, number>
  defeats: number
  draws: number
}

function isRecord(value: unknown): value is GameRecord {
  const r = value as GameRecord
  return (
    typeof r === 'object' &&
    r !== null &&
    typeof r.endedAt === 'string' &&
    typeof r.levelId === 'string' &&
    Number.isFinite(r.playerCount) &&
    (r.winnerId === null || typeof r.winnerId === 'string') &&
    Number.isFinite(r.durationMs)
  )
}

function load(): GameRecord[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (Array.isArray(saved)) return saved.filter(isRecord).slice(0, MAX_GAMES)
  } catch {
    // Stockage indisponible ou contenu illisible : on repart d'un historique vide.
  }
  return []
}

/** Parties les plus récentes en premier. */
export const history: GameRecord[] = $state(load())

function save(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history))
  } catch {
    // Navigation privée ou quota plein : l'historique vaut pour la session seulement.
  }
}

export function recordGame(record: GameRecord): void {
  history.unshift(record)
  history.splice(MAX_GAMES)
  save()
}

export function clearHistory(): void {
  history.length = 0
  save()
}

/** En solo, le Core ne désigne jamais de vainqueur : une fin sans gagnant est une défaite. */
export function outcomeOf(record: GameRecord): GameOutcome {
  if (record.winnerId !== null) return 'victory'
  return record.playerCount === 1 ? 'defeat' : 'draw'
}

export function summarize(records: readonly GameRecord[]): HistorySummary {
  const summary: HistorySummary = { games: records.length, winsByPlayer: {}, defeats: 0, draws: 0 }
  for (const record of records) {
    const outcome = outcomeOf(record)
    if (outcome === 'victory') {
      const id = record.winnerId as string
      summary.winsByPlayer[id] = (summary.winsByPlayer[id] ?? 0) + 1
    } else if (outcome === 'defeat') {
      summary.defeats += 1
    } else {
      summary.draws += 1
    }
  }
  return summary
}

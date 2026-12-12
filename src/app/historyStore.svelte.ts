// Historique des parties jouées, mémorisé dans le navigateur (aucun backend).
// Une partie est enregistrée par App.svelte quand <BomberGame> signale la fin.
import type { DeathCause } from '../../types/Player'
import type { EnemyMode } from './levels'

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
  // Champs optionnels (bilan, lot 4) : absents des parties enregistrées avant eux.
  /** Cause de la mort du joueur 1 (absente s'il a survécu). */
  deathCause?: DeathCause
  /** Statistiques du joueur 1, lues dans `GameState.stats`. */
  enemiesKilled?: number
  cratesDestroyed?: number
  itemsPicked?: number
  /** Seed de la carte, pour rejouer la même partie. */
  seed?: number
  enemyMode?: EnemyMode
}

export type GameOutcome = 'victory' | 'defeat' | 'draw'

export interface HistorySummary {
  games: number
  /** Victoires par id de joueur (Player n'a pas encore de `name`). */
  winsByPlayer: Record<string, number>
  defeats: number
  draws: number
}

const DEATH_CAUSES: readonly DeathCause[] = ['explosion', 'enemy', 'sudden-death', 'trap']
const ENEMY_MODES: readonly EnemyMode[] = ['base', 'adaptive', 'rl']

/** Champ optionnel : absent, ou conforme. */
function optional(value: unknown, valid: (v: unknown) => boolean): boolean {
  return value === undefined || valid(value)
}

function isRecord(value: unknown): value is GameRecord {
  const r = value as GameRecord
  const isCount = (v: unknown) => Number.isFinite(v)
  return (
    typeof r === 'object' &&
    r !== null &&
    typeof r.endedAt === 'string' &&
    typeof r.levelId === 'string' &&
    Number.isFinite(r.playerCount) &&
    (r.winnerId === null || typeof r.winnerId === 'string') &&
    Number.isFinite(r.durationMs) &&
    optional(r.deathCause, (v) => DEATH_CAUSES.includes(v as DeathCause)) &&
    optional(r.enemiesKilled, isCount) &&
    optional(r.cratesDestroyed, isCount) &&
    optional(r.itemsPicked, isCount) &&
    optional(r.seed, (v) => Number.isSafeInteger(v)) &&
    optional(r.enemyMode, (v) => ENEMY_MODES.includes(v as EnemyMode))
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

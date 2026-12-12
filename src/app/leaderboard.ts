// Classement du plus rapide et seed du défi du jour. Fonctions pures, calculées
// sur l'historique existant (`history` de historyStore.svelte.ts) : aucun second stockage.
import { createRng } from '../generation/rng'
import { outcomeOf, type GameRecord } from './historyStore.svelte'

/** Nombre de temps affichés par niveau. */
export const BEST_TIMES_LIMIT = 5

export interface BestTimesFilter {
  /** Seulement les parties jouées sur cette seed (ex. défi du jour). */
  seed?: number
}

/**
 * Meilleurs temps d'un niveau : victoires solo uniquement (`outcomeOf`), de la
 * plus courte à la plus longue, au plus BEST_TIMES_LIMIT.
 */
export function bestTimes(records: readonly GameRecord[], levelId: string, filter: BestTimesFilter = {}): GameRecord[] {
  return records
    .filter(
      (r) =>
        r.levelId === levelId &&
        r.playerCount === 1 &&
        outcomeOf(r) === 'victory' &&
        (filter.seed === undefined || r.seed === filter.seed),
    )
    .sort((a, b) => a.durationMs - b.durationMs)
    .slice(0, BEST_TIMES_LIMIT)
}

/** Durée au format m:ss (historique, classement). */
export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** Seeds du défi du jour : entiers dans [0, DAILY_SEED_RANGE). */
const DAILY_SEED_RANGE = 1_000_000_000

/**
 * Seed du défi du jour, dérivée de la date LOCALE (AAAAMMJJ) passée à
 * `createRng`, le PRNG seedé du projet : même jour, même seed pour tous.
 */
export function dailySeed(date: Date): number {
  const day = date.getFullYear() * 10_000 + (date.getMonth() + 1) * 100 + date.getDate()
  return Math.floor(createRng(day)() * DAILY_SEED_RANGE)
}

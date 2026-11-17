// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'

await vi.hoisted(async () => {
  const { installMemoryStorage } = await import('./memoryStorage')
  installMemoryStorage()
})

const { default: GameHistory } = await import('../GameHistory.svelte')
const { clearHistory, recordGame } = await import('../historyStore.svelte')

beforeEach(() => clearHistory())
afterEach(cleanup)

function record(winnerId: string | null, playerCount: number, minute: number, levelId = 'training-ground') {
  recordGame({
    endedAt: new Date(Date.UTC(2026, 10, 17, 18, minute)).toISOString(),
    levelId,
    playerCount,
    winnerId,
    durationMs: 65_000,
  })
}

describe('GameHistory', () => {
  it('indique qu’aucune partie n’est enregistrée', () => {
    render(GameHistory)
    expect(screen.getByText("Aucune partie enregistrée pour l'instant.")).toBeTruthy()
    expect(screen.queryByRole('button', { name: "Effacer l'historique" })).toBeNull()
  })

  it('affiche le bilan et les dernières parties, avec le nom du niveau', () => {
    record('p1', 2, 0)
    record(null, 1, 1, 'volcanic-labyrinth')
    record('p1', 2, 2)
    render(GameHistory)

    expect(screen.getByText('p1 : 2 victoires')).toBeTruthy()
    expect(screen.getByText(/1 défaite/)).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByText('Labyrinthe volcanique')).toBeTruthy()
    expect(screen.getAllByText(/1:05/)).toHaveLength(3)
  })

  it('n’affiche que les 5 dernières parties', () => {
    for (let minute = 0; minute < 8; minute += 1) record('p1', 2, minute)
    render(GameHistory)

    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    expect(screen.getByText(/8 parties/)).toBeTruthy()
  })

  it('efface l’historique au clic', async () => {
    record('p2', 2, 0)
    render(GameHistory)

    await fireEvent.click(screen.getByRole('button', { name: "Effacer l'historique" }))

    expect(screen.getByText("Aucune partie enregistrée pour l'instant.")).toBeTruthy()
  })
})

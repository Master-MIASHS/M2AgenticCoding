// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import GameOver from '../GameOver.svelte'

afterEach(cleanup)

function renderGameOver(winnerId: string | null, solo = false) {
  const props = { winnerId, solo, onReplay: vi.fn(), onChangeLevel: vi.fn(), onHome: vi.fn() }
  render(GameOver, { props })
  return props
}

describe('GameOver', () => {
  it('affiche le gagnant', () => {
    renderGameOver('p2')
    expect(screen.getByRole('heading', { name: 'Victoire !' })).toBeTruthy()
    expect(screen.getByText('p2')).toBeTruthy()
  })

  it('affiche une égalité quand winnerId est null', () => {
    renderGameOver(null)
    expect(screen.getByRole('heading', { name: 'Égalité !' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Victoire !' })).toBeNull()
  })

  it('affiche une défaite en solo quand il n’y a pas de gagnant', () => {
    renderGameOver(null, true)
    expect(screen.getByRole('heading', { name: 'Défaite…' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Égalité !' })).toBeNull()
  })

  it('chaque bouton appelle son callback', async () => {
    const props = renderGameOver('p1')
    await fireEvent.click(screen.getByRole('button', { name: 'Rejouer' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Changer de niveau' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Accueil' }))
    expect(props.onReplay).toHaveBeenCalledTimes(1)
    expect(props.onChangeLevel).toHaveBeenCalledTimes(1)
    expect(props.onHome).toHaveBeenCalledTimes(1)
  })
})

describe('GameOver — bilan de la partie', () => {
  const base = { onReplay: vi.fn(), onChangeLevel: vi.fn(), onHome: vi.fn() }

  it('en solo, affiche la cause de la mort, les ennemis éliminés, les caisses détruites et les bonus ramassés', () => {
    render(GameOver, {
      props: {
        ...base,
        winnerId: null,
        solo: true,
        report: [{ playerId: 'p1', deathCause: 'sudden-death', enemiesKilled: 2, cratesDestroyed: 7, itemsPicked: 3 }],
      },
    })

    const bilan = within(screen.getByRole('region', { name: 'Bilan' }))
    expect(bilan.getByText('Écrasé par la mort subite')).toBeTruthy()
    expect(bilan.getByText('Ennemis éliminés').nextElementSibling?.textContent).toBe('2')
    expect(bilan.getByText('Caisses détruites').nextElementSibling?.textContent).toBe('7')
    expect(bilan.getByText('Bonus ramassés').nextElementSibling?.textContent).toBe('3')
  })

  it('à plusieurs, donne un bilan par joueur ; un survivant n’a pas de cause de mort', () => {
    render(GameOver, {
      props: {
        ...base,
        winnerId: 'p2',
        report: [
          { playerId: 'p1', deathCause: 'explosion', deathSourceId: 'p2', enemiesKilled: 0, cratesDestroyed: 1, itemsPicked: 0 },
          { playerId: 'p2', enemiesKilled: 0, cratesDestroyed: 4, itemsPicked: 2 },
        ],
      },
    })

    const bilan = within(screen.getByRole('region', { name: 'Bilan' }))
    expect(bilan.getByRole('heading', { name: 'p1' })).toBeTruthy()
    expect(bilan.getByRole('heading', { name: 'p2' })).toBeTruthy()
    expect(bilan.getAllByText(/Soufflé|Pris|Touché|Écrasé|Victime/)).toHaveLength(1)
  })

  it('sans bilan, n’affiche pas la section', () => {
    render(GameOver, { props: { ...base, winnerId: 'p1' } })
    expect(screen.queryByRole('region', { name: 'Bilan' })).toBeNull()
  })
})

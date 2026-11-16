// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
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

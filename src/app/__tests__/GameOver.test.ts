// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import GameOver from '../GameOver.svelte'

afterEach(cleanup)

function renderGameOver(winnerId: string | null) {
  const onReplay = vi.fn()
  const onMenu = vi.fn()
  render(GameOver, { props: { winnerId, onReplay, onMenu } })
  return { onReplay, onMenu }
}

describe('GameOver', () => {
  it('annonce le vainqueur', () => {
    renderGameOver('p1')
    expect(screen.getByRole('heading', { name: 'p1 a gagné !' })).toBeTruthy()
  })

  it('annonce une égalité quand il n’y a pas de vainqueur', () => {
    renderGameOver(null)
    expect(screen.getByRole('heading', { name: 'Égalité !' })).toBeTruthy()
    expect(screen.getByText("Personne n'a survécu aux explosions.")).toBeTruthy()
  })

  it('appelle onReplay au clic sur « Rejouer »', async () => {
    const { onReplay, onMenu } = renderGameOver('p2')

    await fireEvent.click(screen.getByRole('button', { name: 'Rejouer' }))

    expect(onReplay).toHaveBeenCalledTimes(1)
    expect(onMenu).not.toHaveBeenCalled()
  })

  it('appelle onMenu au clic sur « Retour au menu »', async () => {
    const { onReplay, onMenu } = renderGameOver('p2')

    await fireEvent.click(screen.getByRole('button', { name: 'Retour au menu' }))

    expect(onMenu).toHaveBeenCalledTimes(1)
    expect(onReplay).not.toHaveBeenCalled()
  })
})

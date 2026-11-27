// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import Lobby from '../Lobby.svelte'

afterEach(cleanup)

describe('Lobby', () => {
  it('affiche la sélection par défaut et transmet la configuration choisie', async () => {
    const onStart = vi.fn()
    render(Lobby, { onStart, onBack: vi.fn() })
    const summary = within(screen.getByRole('complementary'))
    expect(summary.getByText("Terrain d'entraînement")).toBeTruthy()
    expect(summary.getByText('1')).toBeTruthy()
    await fireEvent.click(screen.getByRole('radio', { name: /Usine abandonnée/ }))
    await fireEvent.click(screen.getByRole('radio', { name: '2 joueurs' }))
    expect(summary.getByText('Usine abandonnée')).toBeTruthy()
    expect(summary.getByText('2')).toBeTruthy()
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    expect(onStart).toHaveBeenCalledExactlyOnceWith({ levelId: 'abandoned-factory', playerCount: 2 })
    expect(screen.getByRole('status')).toBeTruthy()
    await fireEvent.click(screen.getByRole('radio', { name: /Labyrinthe volcanique/ }))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('revient à l’accueil sans lancer la partie', async () => {
    const onStart = vi.fn(), onBack = vi.fn()
    render(Lobby, { onStart, onBack })
    await fireEvent.click(screen.getByRole('button', { name: "Retour à l'accueil" }))
    expect(onBack).toHaveBeenCalledOnce()
    expect(onStart).not.toHaveBeenCalled()
  })
})

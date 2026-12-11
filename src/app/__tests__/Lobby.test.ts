// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import Lobby from '../Lobby.svelte'

afterEach(cleanup)

describe('Lobby', () => {
  it('affiche la sélection par défaut et transmet la configuration choisie', async () => {
    const onStart = vi.fn()
    render(Lobby, { onStart })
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

  it('restaure une configuration et transmet les modifications suivantes', async () => {
    const onStart = vi.fn()
    render(Lobby, { onStart, initialConfig: { levelId: 'volcanic-labyrinth', playerCount: 2 } })
    const summary = within(screen.getByRole('complementary'))
    expect(summary.getByText('Labyrinthe volcanique')).toBeTruthy()
    expect(summary.getByText('2')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    await fireEvent.click(screen.getByRole('radio', { name: /Usine abandonnée/ }))
    await fireEvent.click(screen.getByRole('radio', { name: '1 joueur' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    expect(onStart).toHaveBeenCalledExactlyOnceWith({ levelId: 'abandoned-factory', playerCount: 1 })
  })

  it('revient au premier niveau si la configuration référence un niveau inconnu', async () => {
    const onStart = vi.fn()
    render(Lobby, { onStart, initialConfig: { levelId: 'inconnu', playerCount: 2 } })
    expect((screen.getByRole('radio', { name: /Terrain d'entraînement/ }) as HTMLInputElement).checked).toBe(true)
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    expect(onStart).toHaveBeenCalledExactlyOnceWith({ levelId: 'training-ground', playerCount: 2 })
  })
})

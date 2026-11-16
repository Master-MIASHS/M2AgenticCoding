// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import App from '../App.svelte'

afterEach(cleanup)

describe('App — machine à états d’écran', () => {
  it('démarre sur l’accueil', () => {
    render(App)
    expect(screen.getByRole('heading', { name: 'BOOM!' })).toBeTruthy()
  })

  it('accueil → lobby au clic sur « Jouer »', async () => {
    render(App)

    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))

    expect(screen.getByRole('heading', { name: 'Lobby' })).toBeTruthy()
  })

  it('lobby → partie au clic sur « Démarrer la partie »', async () => {
    render(App)

    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))

    expect(screen.getByRole('heading', { name: 'Partie en cours' })).toBeTruthy()
  })

  async function playUntilGameOver(endButton: RegExp) {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    await fireEvent.click(screen.getByRole('button', { name: endButton }))
  }

  it('partie → écran de victoire avec le gagnant', async () => {
    await playUntilGameOver(/victoire de p1/)

    expect(screen.getByRole('heading', { name: 'Victoire !' })).toBeTruthy()
    expect(screen.getByText('p1')).toBeTruthy()
  })

  it('partie → écran d’égalité quand il n’y a pas de gagnant', async () => {
    await playUntilGameOver(/égalité/)

    expect(screen.getByRole('heading', { name: 'Égalité !' })).toBeTruthy()
  })

  it('« Rejouer » relance une partie avec la même configuration', async () => {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('radio', { name: /Usine abandonnée/ }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    await fireEvent.click(screen.getByRole('button', { name: /égalité/ }))
    await fireEvent.click(screen.getByRole('button', { name: 'Rejouer' }))

    expect(screen.getByRole('heading', { name: 'Partie en cours' })).toBeTruthy()
    expect(JSON.parse(screen.getByText(/levelId/).textContent ?? '').levelId).toBe('abandoned-factory')
  })

  it('« Changer de niveau » ramène au lobby, « Accueil » à l’accueil', async () => {
    await playUntilGameOver(/victoire de p1/)
    await fireEvent.click(screen.getByRole('button', { name: 'Changer de niveau' }))
    expect(screen.getByRole('heading', { name: 'Lobby' })).toBeTruthy()

    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    await fireEvent.click(screen.getByRole('button', { name: /victoire de p1/ }))
    await fireEvent.click(screen.getByRole('button', { name: 'Accueil' }))
    expect(screen.getByRole('heading', { name: 'BOOM!' })).toBeTruthy()
  })

  it('transmet à la partie la configuration choisie dans le Lobby', async () => {
    render(App)

    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('radio', { name: /Usine abandonnée/ }))
    await fireEvent.click(screen.getByRole('radio', { name: /^2/ }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))

    const config = JSON.parse(screen.getByText(/levelId/).textContent ?? '')
    expect(config).toEqual({ levelId: 'abandoned-factory', playerCount: 2 })
  })

  it('lobby → accueil au clic sur « Retour à l’accueil »', async () => {
    render(App)

    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('button', { name: "Retour à l'accueil" }))

    expect(screen.getByRole('heading', { name: 'BOOM!' })).toBeTruthy()
  })
})

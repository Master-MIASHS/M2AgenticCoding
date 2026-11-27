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

  it('partie → lobby au clic sur « Fin de partie »', async () => {
    render(App)

    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Fin de partie' }))

    expect(screen.getByRole('heading', { name: 'Lobby' })).toBeTruthy()
  })

  it('lobby → accueil au clic sur « Retour à l’accueil »', async () => {
    render(App)

    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('button', { name: "Retour à l'accueil" }))

    expect(screen.getByRole('heading', { name: 'BOOM!' })).toBeTruthy()
  })
})

 it('transmet le niveau et les joueurs choisis et les restaure au retour', async () => {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('radio', { name: /Labyrinthe volcanique/ }))
    await fireEvent.click(screen.getByRole('radio', { name: '2 joueurs' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    expect(screen.getByText('Carte : 17 × 13 cases')).toBeTruthy()
    expect(screen.getByText('Joueurs : 2')).toBeTruthy()
    await fireEvent.click(screen.getByRole('button', { name: 'Fin de partie' }))
    expect((screen.getByRole('radio', { name: /Labyrinthe volcanique/ }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('radio', { name: '2 joueurs' }) as HTMLInputElement).checked).toBe(true)
  })

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import Hud from '../Hud.svelte'

afterEach(cleanup)

const players = [
  { id: 'a', name: 'Alice', lives: 3, alive: true },
  { id: 'b', name: 'Bob', lives: 0, alive: false },
]

describe('Hud', () => {
  it('démarre le chrono à 0:00, sans compte à rebours', () => {
    render(Hud)
    expect(screen.getByRole('timer', { name: 'Temps écoulé' }).textContent?.trim()).toBe('0:00')
  })

  it('formate le temps écoulé en minutes et secondes sur deux chiffres', () => {
    render(Hud, { props: { players, elapsedSeconds: 65 } })
    expect(screen.getByText('1:05')).toBeTruthy()
  })

  it('arrondit à la seconde inférieure et ne descend jamais sous 0:00', () => {
    render(Hud, { props: { players, elapsedSeconds: 59.9 } })
    expect(screen.getByText('0:59')).toBeTruthy()
    cleanup()

    render(Hud, { props: { players, elapsedSeconds: -3 } })
    expect(screen.getByText('0:00')).toBeTruthy()
  })

  it('affiche un cœur par vie restante', () => {
    render(Hud, { props: { players, elapsedSeconds: 60 } })
    expect(screen.getByText('❤❤❤')).toBeTruthy()
  })

  it('marque un joueur mort avec la classe hud__player--dead', () => {
    render(Hud, { props: { players, elapsedSeconds: 60 } })

    const alice = screen.getByText('Alice').closest('li')
    const bob = screen.getByText('Bob').closest('li')

    expect(alice?.classList.contains('hud__player--dead')).toBe(false)
    expect(bob?.classList.contains('hud__player--dead')).toBe(true)
  })

  it('affiche les joueurs mockés quand aucune prop n’est fournie', () => {
    render(Hud)
    expect(screen.getByText('Joueur 1')).toBeTruthy()
    expect(screen.getByText('Bot Alpha').closest('li')?.classList.contains('hud__player--dead')).toBe(true)
  })
})

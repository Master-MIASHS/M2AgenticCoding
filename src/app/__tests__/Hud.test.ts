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
  it('affiche le timer par défaut à 2:00', () => {
    render(Hud)
    expect(screen.getByText('2:00')).toBeTruthy()
  })

  it('formate les secondes sur deux chiffres', () => {
    render(Hud, { props: { players, timeLeft: 65 } })
    expect(screen.getByText('1:05')).toBeTruthy()
  })

  it('affiche un cœur par vie restante', () => {
    render(Hud, { props: { players, timeLeft: 60 } })
    expect(screen.getByText('❤❤❤')).toBeTruthy()
  })

  it('marque un joueur mort avec la classe hud__player--dead', () => {
    render(Hud, { props: { players, timeLeft: 60 } })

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

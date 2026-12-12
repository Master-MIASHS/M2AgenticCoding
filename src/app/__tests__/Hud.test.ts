// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/svelte'
import type { Player } from '../../../types/Player'
import Hud, { toHudPlayers } from '../Hud.svelte'

afterEach(cleanup)

const TICK_MS = 100

/** Joueur tel que createPlayers le crée : 3 PV, portée 3, 1 bombe, vitesse 1. */
function makePlayer(overrides: Partial<Player> & Record<string, unknown> = {}): Player {
  return {
    id: 'p1',
    position: { x: 1, y: 1 },
    direction: 'down',
    speed: 1,
    alive: true,
    health: 3,
    maxHealth: 3,
    bombRange: 3,
    bombCapacity: 1,
    ...overrides,
  } as Player
}

function renderPlayers(players: Player[]) {
  return render(Hud, { props: { players: toHudPlayers(players, TICK_MS), elapsedSeconds: 0 } })
}

const hearts = (id = 'p1') => screen.getByText(id).closest('li')!.querySelector('.hud__player-lives')!

const bonuses = (id = 'p1') =>
  within(screen.getByRole('list', { name: `Bonus actifs de ${id}` }))
    .queryAllByRole('listitem')
    .map((li) => li.textContent?.trim())

describe('Hud', () => {
  it('démarre le chrono à 0:00, sans compte à rebours', () => {
    render(Hud)
    expect(screen.getByRole('timer', { name: 'Temps écoulé' }).textContent?.trim()).toBe('0:00')
  })

  it('formate le temps écoulé en minutes et secondes sur deux chiffres', () => {
    render(Hud, { props: { players: [], elapsedSeconds: 65 } })
    expect(screen.getByText('1:05')).toBeTruthy()
  })

  it('arrondit à la seconde inférieure et ne descend jamais sous 0:00', () => {
    render(Hud, { props: { players: [], elapsedSeconds: 59.9 } })
    expect(screen.getByText('0:59')).toBeTruthy()
    cleanup()

    render(Hud, { props: { players: [], elapsedSeconds: -3 } })
    expect(screen.getByText('0:00')).toBeTruthy()
  })

  it('marque un joueur mort avec la classe hud__player--dead', () => {
    renderPlayers([makePlayer(), makePlayer({ id: 'p2', alive: false, health: 0 })])

    expect(screen.getByText('p1').closest('li')?.classList.contains('hud__player--dead')).toBe(false)
    expect(screen.getByText('p2').closest('li')?.classList.contains('hud__player--dead')).toBe(true)
  })

  it('affiche les joueurs d’exemple quand aucune prop n’est fournie', () => {
    render(Hud)
    expect(screen.getByText('Joueur 1')).toBeTruthy()
    expect(screen.getByText('Bot Alpha').closest('li')?.classList.contains('hud__player--dead')).toBe(true)
  })
})

describe('Hud — points de vie', () => {
  it('3/3 : trois cœurs pleins', () => {
    renderPlayers([makePlayer()])
    expect(hearts().getAttribute('aria-label')).toBe('3 PV sur 3')
    expect(hearts().textContent?.trim()).toBe('❤❤❤')
  })

  it('2/3 : deux cœurs pleins et un vide', () => {
    renderPlayers([makePlayer({ health: 2 })])
    expect(hearts().getAttribute('aria-label')).toBe('2 PV sur 3')
    expect(hearts().textContent?.trim()).toBe('❤❤♡')
  })

  it('0/3 après la mort, même si health n’a pas été remis à 0', () => {
    renderPlayers([makePlayer({ alive: false, health: 1 })])
    expect(hearts().getAttribute('aria-label')).toBe('0 PV sur 3')
    expect(hearts().textContent?.trim()).toBe('♡♡♡')
  })

  it('sans modèle de vie : maxHealth par défaut, plein tant que le joueur vit', () => {
    renderPlayers([makePlayer({ health: undefined, maxHealth: undefined })])
    expect(hearts().getAttribute('aria-label')).toBe('3 PV sur 3')
  })
})

describe('Hud — bonus actifs', () => {
  it('aucun bonus avec les stats de départ', () => {
    renderPlayers([makePlayer()])
    expect(bonuses()).toEqual([])
  })

  it('vitesse au-delà de 1', () => {
    renderPlayers([makePlayer({ speed: 2 })])
    expect(bonuses()).toEqual(['vitesse'])
  })

  it('portée au-delà de la valeur de départ, avec sa valeur', () => {
    renderPlayers([makePlayer({ bombRange: 5 })])
    expect(bonuses()).toEqual(['portée 5'])
  })

  it('bombes au-delà d’une, avec leur nombre', () => {
    renderPlayers([makePlayer({ bombCapacity: 3 })])
    expect(bonuses()).toEqual(['bombes 3'])
  })

  it('traverse-murs, avec le temps restant s’il est connu', () => {
    renderPlayers([
      makePlayer({ abilities: { canPassDestructible: true }, abilityTimers: { canPassDestructible: 25 } }),
      makePlayer({ id: 'p2', abilities: { canPassDestructible: true } }),
    ])
    expect(bonuses('p1')).toEqual(['traverse-murs 3 s'])
    expect(bonuses('p2')).toEqual(['traverse-murs'])
  })

  it('bouclier s’il est présent', () => {
    renderPlayers([makePlayer({ shield: 2 })])
    expect(bonuses()).toEqual(['bouclier'])
  })

  it('les minuteries de boost (boostTimers) donnent le temps restant de la vitesse et du bouclier', () => {
    renderPlayers([makePlayer({ speed: 2, shield: 1, boostTimers: { speed: 10, shield: 1 } })])
    expect(bonuses()).toEqual(['vitesse 1 s', 'bouclier 1 s'])
  })

  it('un bonus disparaît quand la stat revient à sa valeur de départ', async () => {
    const view = renderPlayers([makePlayer({ speed: 2, bombRange: 4, bombCapacity: 2, shield: 1, abilities: { canPassDestructible: true } })])
    expect(bonuses()).toEqual(['vitesse', 'portée 4', 'bombes 2', 'traverse-murs', 'bouclier'])

    await view.rerender({
      players: toHudPlayers([makePlayer({ shield: 0, abilities: { canPassDestructible: false } })], TICK_MS),
    })
    expect(bonuses()).toEqual([])
  })
})

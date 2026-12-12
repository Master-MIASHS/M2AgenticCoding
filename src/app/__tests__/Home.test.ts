// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'

// Les préférences (apparence, vitesse) lisent localStorage au chargement : stockage en mémoire, installé avant.
await vi.hoisted(async () => {
  const { installMemoryStorage } = await import('./memoryStorage')
  installMemoryStorage()
})

const { default: Home } = await import('../Home.svelte')
const { preferences, setLook, setPlayerSpeed } = await import('../preferences.svelte')

beforeEach(() => {
  setLook('classic')
  setPlayerSpeed('normal')
})
afterEach(cleanup)

describe('Home', () => {
  it('affiche le titre du jeu', () => {
    render(Home, { props: { onPlay: vi.fn() } })
    expect(screen.getByRole('heading', { name: 'BOOM!' })).toBeTruthy()
  })

  it('appelle onPlay au clic sur « Jouer »', async () => {
    const onPlay = vi.fn()
    render(Home, { props: { onPlay } })

    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))

    expect(onPlay).toHaveBeenCalledTimes(1)
  })

  it('n’affiche le panneau règles/crédits qu’après activation', async () => {
    render(Home, { props: { onPlay: vi.fn() } })

    expect(screen.queryByRole('heading', { name: 'Règles' })).toBeNull()

    await fireEvent.click(screen.getByRole('button', { name: 'Règles & crédits' }))

    expect(screen.getByRole('heading', { name: 'Règles' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Crédits' })).toBeTruthy()
  })

  it('choisit l’apparence du personnage parmi deux, et la mémorise', async () => {
    render(Home, { props: { onPlay: vi.fn() } })
    const group = screen.getByRole('radiogroup', { name: 'Personnage' })
    expect(group).toBeTruthy()
    expect((screen.getByRole('radio', { name: 'Classique' }) as HTMLInputElement).checked).toBe(true)

    await fireEvent.click(screen.getByRole('radio', { name: 'Alternatif' }))

    expect(preferences.look).toBe('alt')
    expect(localStorage.getItem('boom:look')).toBe('alt')
  })

  it('règle la vitesse du joueur (normale / réduite), mémorisée', async () => {
    render(Home, { props: { onPlay: vi.fn() } })
    expect((screen.getByRole('radio', { name: 'Normale' }) as HTMLInputElement).checked).toBe(true)

    await fireEvent.click(screen.getByRole('radio', { name: 'Réduite' }))

    expect(preferences.playerSpeed).toBe('slow')
  })
})

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import Home from '../Home.svelte'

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
})

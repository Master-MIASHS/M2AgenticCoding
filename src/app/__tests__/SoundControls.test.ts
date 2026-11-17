// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import SoundControls from '../SoundControls.svelte'
import { sound } from '../soundSettings.svelte'

// Avant tout import du module testé, qui lit localStorage à son chargement.
await vi.hoisted(async () => {
  const { installMemoryStorage } = await import('./memoryStorage')
  installMemoryStorage()
})

beforeEach(() => {
  localStorage.clear()
  sound.volume = 0.8
  sound.muted = false
})
afterEach(cleanup)

describe('SoundControls', () => {
  it('affiche le volume courant', () => {
    render(SoundControls)
    expect((screen.getByRole('slider', { name: 'Volume' }) as HTMLInputElement).value).toBe('80')
    expect(screen.getByText('80 %')).toBeTruthy()
  })

  it('coupe et réactive le son', async () => {
    render(SoundControls)
    const mute = screen.getByRole('button', { name: 'Couper le son' })

    await fireEvent.click(mute)
    expect(mute.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('Muet')).toBeTruthy()

    await fireEvent.click(mute)
    expect(mute.getAttribute('aria-pressed')).toBe('false')
  })

  it('le curseur change le volume et l’enregistre', async () => {
    render(SoundControls)
    await fireEvent.input(screen.getByRole('slider', { name: 'Volume' }), { target: { value: '35' } })

    expect(screen.getByText('35 %')).toBeTruthy()
    expect(JSON.parse(localStorage.getItem('boom:sound')!).volume).toBe(0.35)
  })
})

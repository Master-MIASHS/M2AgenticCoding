// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'

// L'historique des parties lit localStorage au chargement : stockage en mémoire, installé avant.
await vi.hoisted(async () => {
  const { installMemoryStorage } = await import('./memoryStorage')
  installMemoryStorage()
})

const { default: App, GAME_OVER_DELAY_MS } = await import('../App.svelte')
const { clearHistory, history } = await import('../historyStore.svelte')

vi.mock('../BomberGame.svelte', async () => ({
  default: (await import('./stubs/BomberGameStub.svelte')).default,
}))

// setTimeout simulé : l'écran de fin n'arrive qu'après GAME_OVER_DELAY_MS.
beforeEach(() => {
  clearHistory()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** Termine la partie (doublure de BomberGame) puis laisse passer le délai avant l'écran de fin. */
async function endGameWith(name: RegExp) {
  await fireEvent.click(screen.getByRole('button', { name }))
  await vi.advanceTimersByTimeAsync(GAME_OVER_DELAY_MS)
}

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

  async function playUntilGameOver(endButton: RegExp, { twoPlayers = false } = {}) {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    if (twoPlayers) await fireEvent.click(screen.getByRole('radio', { name: /^2/ }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    await endGameWith(endButton)
  }

  it('partie → écran de victoire avec le gagnant', async () => {
    await playUntilGameOver(/victoire de p1/)

    expect(screen.getByRole('heading', { name: 'Victoire !' })).toBeTruthy()
    expect(screen.getByText('p1')).toBeTruthy()
  })

  it('à deux, partie sans gagnant → écran d’égalité', async () => {
    await playUntilGameOver(/égalité/, { twoPlayers: true })

    expect(screen.getByRole('heading', { name: 'Égalité !' })).toBeTruthy()
  })

  it('seul, partie sans gagnant → écran de défaite', async () => {
    await playUntilGameOver(/égalité/)

    expect(screen.getByRole('heading', { name: 'Défaite…' })).toBeTruthy()
  })

  it('enregistre chaque partie terminée et l’affiche dans l’historique de l’écran de fin', async () => {
    await playUntilGameOver(/victoire de p1/, { twoPlayers: true })
    await fireEvent.click(screen.getByRole('button', { name: 'Rejouer' }))
    await endGameWith(/égalité/)

    expect(screen.getByRole('heading', { name: 'Historique' })).toBeTruthy()
    expect(screen.getByText(/2 parties/)).toBeTruthy()
    expect(screen.getByText('p1 : 1 victoire')).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('enregistre la durée réelle de la partie, chronomètre relancé par « Rejouer »', async () => {
    {
      vi.setSystemTime(new Date('2026-11-23T18:00:00Z'))
      render(App)
      await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
      await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))

      vi.setSystemTime(new Date('2026-11-23T18:01:30Z'))
      await endGameWith(/victoire de p1/)
      expect(history[0].durationMs).toBe(90_000)
      expect(history[0].endedAt).toBe('2026-11-23T18:01:30.000Z')

      await fireEvent.click(screen.getByRole('button', { name: 'Rejouer' }))
      vi.setSystemTime(Date.now() + 20_000)
      await endGameWith(/victoire de p1/)
      expect(history[0].durationMs).toBe(20_000)
    }
  })

  it('laisse voir la fin de la partie un instant avant l’écran de fin', async () => {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    await fireEvent.click(screen.getByRole('button', { name: /victoire de p1/ }))

    await vi.advanceTimersByTimeAsync(GAME_OVER_DELAY_MS - 1)
    expect(screen.getByRole('heading', { name: 'Partie en cours' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Victoire !' })).toBeNull()

    await vi.advanceTimersByTimeAsync(1)
    expect(screen.getByRole('heading', { name: 'Victoire !' })).toBeTruthy()
  })

  it('« Quitter la partie » pendant ce délai annule l’écran de fin', async () => {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    await fireEvent.click(screen.getByRole('button', { name: /victoire de p1/ }))
    await fireEvent.click(screen.getByRole('button', { name: 'Quitter la partie' }))
    await vi.advanceTimersByTimeAsync(GAME_OVER_DELAY_MS * 2)

    expect(screen.getByRole('heading', { name: 'Lobby' })).toBeTruthy()
  })

  it('« Rejouer » relance une partie avec la même configuration', async () => {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('radio', { name: /Usine abandonnée/ }))
    await fireEvent.click(screen.getByRole('radio', { name: /^2/ }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    await endGameWith(/égalité/)
    await fireEvent.click(screen.getByRole('button', { name: 'Rejouer' }))

    expect(screen.getByRole('heading', { name: 'Partie en cours' })).toBeTruthy()
    // Même niveau (taille de carte) et même nombre de joueurs, sur une carte neuve.
    expect(screen.getByTestId('map-size').textContent).toBe('13x11')
    expect(screen.getByTestId('players').textContent).toBe('p1@1,1 p2@11,1')
  })

  it('« Changer de niveau » ramène au lobby, « Accueil » à l’accueil', async () => {
    await playUntilGameOver(/victoire de p1/)
    await fireEvent.click(screen.getByRole('button', { name: 'Changer de niveau' }))
    expect(screen.getByRole('heading', { name: 'Lobby' })).toBeTruthy()

    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    await endGameWith(/victoire de p1/)
    await fireEvent.click(screen.getByRole('button', { name: 'Accueil' }))
    expect(screen.getByRole('heading', { name: 'BOOM!' })).toBeTruthy()
  })

  it('construit la carte et les joueurs à partir du choix du Lobby', async () => {
    render(App)

    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('radio', { name: /Usine abandonnée/ }))
    await fireEvent.click(screen.getByRole('radio', { name: /^2/ }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))

    expect(screen.getByTestId('map-size').textContent).toBe('13x11')
    expect(screen.getByTestId('players').textContent).toBe('p1@1,1 p2@11,1')
  })

  it('en solo, la partie démarre avec les six ennemis ; à deux, sans ennemis', async () => {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    // Les positions dépendent de la carte générée (automate cellulaire au niveau Facile) :
    // on vérifie que les six types d'ennemis sont créés, dans l'ordre.
    const enemies = screen.getByTestId('enemies').textContent ?? ''
    expect(enemies.split(' ').map((e) => e.split('@')[0])).toEqual([
      'ghost',
      'tracker',
      'slime',
      'bomber',
      'sprinter',
      'gardien',
    ])

    await fireEvent.click(screen.getByRole('button', { name: 'Quitter la partie' }))
    await fireEvent.click(screen.getByRole('radio', { name: /^2/ }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    expect(screen.getByTestId('enemies').textContent).toBe('')
  })

  it('« Quitter la partie » ramène au lobby', async () => {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Quitter la partie' }))

    expect(screen.getByRole('heading', { name: 'Lobby' })).toBeTruthy()
  })

  it('lobby → accueil au clic sur « Retour à l’accueil »', async () => {
    render(App)

    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('button', { name: "Retour à l'accueil" }))

    expect(screen.getByRole('heading', { name: 'BOOM!' })).toBeTruthy()
  })
  it.each(['quitter', 'fin de partie'])('restaure les choix du Lobby après %s', async (retour) => {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('radio', { name: /Labyrinthe volcanique/ }))
    await fireEvent.click(screen.getByRole('radio', { name: '2 joueurs' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    expect(screen.getByTestId('map-size').textContent).toBe('15x13')
    expect(screen.getByTestId('players').textContent).toBe('p1@1,1 p2@13,1')

    if (retour === 'quitter') {
      await fireEvent.click(screen.getByRole('button', { name: 'Quitter la partie' }))
    } else {
      await endGameWith(/égalité/)
      await fireEvent.click(screen.getByRole('button', { name: 'Changer de niveau' }))
    }

    expect((screen.getByRole('radio', { name: /Labyrinthe volcanique/ }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('radio', { name: '2 joueurs' }) as HTMLInputElement).checked).toBe(true)
    // Une sélection restaurée doit rester modifiable et être transmise au prochain départ.
    await fireEvent.click(screen.getByRole('radio', { name: /Usine abandonnée/ }))
    await fireEvent.click(screen.getByRole('radio', { name: '1 joueur' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    expect(screen.getByTestId('map-size').textContent).toBe('13x11')
    expect(screen.getByTestId('players').textContent).toBe('p1@1,1')
  })

})

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'

// L'historique des parties lit localStorage au chargement : stockage en mémoire, installé avant.
await vi.hoisted(async () => {
  const { installMemoryStorage } = await import('./memoryStorage')
  installMemoryStorage()
})

const { default: App, GAME_OVER_DELAY_MS } = await import('../App.svelte')
const { clearHistory, history } = await import('../historyStore.svelte')
const { createGame } = await import('../gameSetup')
const { setLook, setPlayerSpeed } = await import('../preferences.svelte')
const { DEFAULT_SUDDEN_DEATH } = await import('../../objects/config')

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

  it('en solo, la partie démarre avec les ennemis du niveau ; à deux, sans ennemis', async () => {
    // La carte est générée avec la seed Date.now() : on la fige sur une seed qui
    // laisse assez de positions admissibles, sinon le test dépendrait de l'heure.
    vi.setSystemTime(42)
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    // Niveau par défaut du Lobby : Facile, ses trois ennemis dans l'ordre.
    const enemies = screen.getByTestId('enemies').textContent ?? ''
    expect(enemies.split(' ').map((e) => e.split('@')[0])).toEqual(['ghost', 'slime', 'tracker'])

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

  describe('réglages du son', () => {
    function soundGroup() {
      return screen.getByRole('group', { name: 'Réglages du son' })
    }

    it('hors partie, restent dans le coin fixe de l’écran', async () => {
      render(App)
      expect(soundGroup().closest('.sound-corner')).toBeTruthy()

      await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
      expect(soundGroup().closest('.sound-corner')).toBeTruthy()
    })

    it('en partie, quittent le coin fixe pour la barre au-dessus du jeu, sans recouvrir le HUD', async () => {
      render(App)
      await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
      await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))

      // Un seul réglage du son, dans le flux de la page : à côté de « Quitter la partie ».
      expect(screen.getAllByRole('group', { name: 'Réglages du son' })).toHaveLength(1)
      expect(soundGroup().closest('.sound-corner')).toBeNull()
      const toolbar = soundGroup().closest('.game-toolbar')
      expect(toolbar).toBeTruthy()
      expect(toolbar!.contains(screen.getByRole('button', { name: 'Quitter la partie' }))).toBe(true)
    })

    it('reviennent dans le coin fixe à l’écran de fin', async () => {
      render(App)
      await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
      await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
      await endGameWith(/victoire de p1/)

      expect(soundGroup().closest('.sound-corner')).toBeTruthy()
    })
  })
})

describe('App — ennemis et seed choisis au Lobby', () => {
  async function startWith({ seed, mode }: { seed?: string; mode?: RegExp } = {}) {
    if (mode) await fireEvent.click(screen.getByRole('radio', { name: mode }))
    if (seed !== undefined) await fireEvent.input(screen.getByRole('textbox', { name: /Seed/ }), { target: { value: seed } })
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
  }

  it('crée la partie avec la seed saisie : même carte que createGame, et la même au « Rejouer »', async () => {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await startWith({ seed: '1234' })

    const expected = JSON.stringify(createGame({ levelId: 'training-ground', playerCount: 1, seed: 1234 }).map.tiles)
    expect(screen.getByTestId('map-tiles').textContent).toBe(expected)
    expect(screen.getByText(/Seed de la partie/).textContent).toMatch(/1234/)

    await endGameWith(/victoire de p1/)
    vi.setSystemTime(Date.now() + 60_000)
    await fireEvent.click(screen.getByRole('button', { name: 'Rejouer' }))
    expect(screen.getByTestId('map-tiles').textContent).toBe(expected)
  })

  it('sans seed saisie, affiche la seed tirée pour pouvoir la partager', async () => {
    vi.setSystemTime(987654)
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await startWith()

    expect(screen.getByText(/Seed de la partie/).textContent).toMatch(/987654/)
  })

  it('crée les ennemis dans le mode choisi', async () => {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await startWith({ seed: '42', mode: /Adaptatifs/ })

    const types = (screen.getByTestId('enemies').textContent ?? '').split(' ').map((e) => e.split('@')[0])
    expect(types).toEqual(['adaptive-ghost', 'adaptive-slime', 'adaptive-tracker'])
  })

  it('une seed invalide ne lance pas la partie', async () => {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await startWith({ seed: 'abc' })

    expect(screen.getByRole('heading', { name: 'Lobby' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Partie en cours' })).toBeNull()
  })
})

describe('App — règles, bilan et préférences', () => {
  async function start({ seed, twoPlayers = false }: { seed?: string; twoPlayers?: boolean } = {}) {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    if (twoPlayers) await fireEvent.click(screen.getByRole('radio', { name: /^2/ }))
    if (seed) await fireEvent.input(screen.getByRole('textbox', { name: /Seed/ }), { target: { value: seed } })
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
  }

  beforeEach(() => {
    setLook('classic')
    setPlayerSpeed('normal')
  })

  it.each([false, true])('active mort subite, caisses spéciales et statistiques (à deux : %s)', async (twoPlayers) => {
    await start({ seed: '42', twoPlayers })

    const rules = JSON.parse(screen.getByTestId('rules').textContent ?? '{}')
    expect(rules.suddenDeath).toEqual(DEFAULT_SUDDEN_DEATH)
    expect(rules.trackStats).toBe(true)
    // Les caisses planifiées par createGame pour cette partie (la carte Facile en a peu).
    const expected = createGame({ levelId: 'training-ground', playerCount: twoPlayers ? 2 : 1, seed: 42 })
    expect(rules.crates).toBe(Object.keys(expected.rules.crateContents ?? {}).length)
  })

  it('enregistre le bilan, la seed et le mode des ennemis, et affiche le bilan à l’écran de fin', async () => {
    await start({ seed: '1234' })
    await endGameWith(/défaite avec bilan/)

    expect(history[0]).toMatchObject({
      deathCause: 'trap',
      enemiesKilled: 2,
      cratesDestroyed: 7,
      itemsPicked: 3,
      seed: 1234,
      enemyMode: 'base',
    })
    const bilan = within(screen.getByRole('region', { name: 'Bilan' }))
    expect(bilan.getByText('Victime d’une caisse piégée')).toBeTruthy()
    expect(bilan.getByText('Ennemis éliminés').nextElementSibling?.textContent).toBe('2')
  })

  it('sans état final transmis, enregistre quand même la partie (seed comprise)', async () => {
    await start({ seed: '77' })
    await endGameWith(/victoire de p1/)

    expect(history[0]).toMatchObject({ winnerId: 'p1', seed: 77 })
    expect(history[0].deathCause).toBeUndefined()
  })

  it('transmet l’apparence choisie : p1 la sienne, p2 l’autre', async () => {
    setLook('alt')
    await start()
    expect(JSON.parse(screen.getByTestId('player-looks').textContent ?? '')).toEqual({ p1: 'alt' })

    await fireEvent.click(screen.getByRole('button', { name: 'Quitter la partie' }))
    await fireEvent.click(screen.getByRole('radio', { name: /^2/ }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))
    expect(JSON.parse(screen.getByTestId('player-looks').textContent ?? '')).toEqual({ p1: 'alt', p2: 'classic' })
  })

  it('transmet la vitesse du joueur choisie', async () => {
    setPlayerSpeed('slow')
    await start()
    expect(screen.getByTestId('player-speed').textContent).toBe('slow')
  })
})

describe('App — aide du mode Facile', () => {
  it.each([
    [/Terrain d'entraînement/, 'true'],
    [/Usine abandonnée/, 'false'],
    [/Labyrinthe volcanique/, 'false'],
  ])('zones menacées affichées seulement au niveau Facile (%s → %s)', async (level, expected) => {
    render(App)
    await fireEvent.click(screen.getByRole('button', { name: 'Jouer' }))
    await fireEvent.click(screen.getByRole('radio', { name: level }))
    await fireEvent.click(screen.getByRole('button', { name: 'Démarrer la partie' }))

    expect(screen.getByTestId('danger-zones').textContent).toBe(expected)
  })
})

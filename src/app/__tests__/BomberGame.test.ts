// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import BomberGame from '../BomberGame.svelte'
import { TileType, type GameMap } from '../../../types/Map'
import type { Player } from '../../../types/Player'

afterEach(cleanup)

const map: GameMap = {
  width: 2,
  height: 1,
  tiles: [[TileType.FLOOR, TileType.FLOOR]],
  spawnPoints: [],
}

const players: Player[] = [
  { id: 'p1', position: { x: 0, y: 0 }, direction: 'down', speed: 1, alive: true },
  { id: 'p2', position: { x: 1, y: 0 }, direction: 'up', speed: 1, alive: false },
]

describe('BomberGame', () => {
  it('affiche la taille de la carte et le nombre de joueurs', () => {
    render(BomberGame, { props: { map, players } })
    expect(screen.getByText('Carte 2×1 — 2 joueur(s)')).toBeTruthy()
  })

  it('affiche les joueurs dans le HUD, morts barrés', () => {
    render(BomberGame, { props: { map, players } })
    expect(screen.getByText('p1').closest('li')?.classList.contains('hud__player--dead')).toBe(false)
    expect(screen.getByText('p2').closest('li')?.classList.contains('hud__player--dead')).toBe(true)
  })

  it('appelle onGameOver au clic sur « Fin de partie »', async () => {
    const onGameOver = vi.fn()
    render(BomberGame, { props: { map, players, onGameOver } })

    await fireEvent.click(screen.getByRole('button', { name: 'Fin de partie' }))

    expect(onGameOver).toHaveBeenCalledWith(null)
  })

  it("n'affiche pas le bouton de fin sans onGameOver", () => {
    render(BomberGame, { props: { map, players } })
    expect(screen.queryByRole('button', { name: 'Fin de partie' })).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { layoutExplosion } from './explosionLayout'

const CENTER = { x: 2, y: 2 }

describe('layoutExplosion', () => {
  it('draws a lone centre when only the bomb tile is hit', () => {
    expect(layoutExplosion(CENTER, [CENTER])).toEqual([
      { position: CENTER, kind: 'center', angle: 0, distance: 0 },
    ])
  })

  it('orients arms and ends in the four directions, with their distance to the centre', () => {
    const cells = [
      CENTER,
      { x: 3, y: 2 },
      { x: 4, y: 2 },
      { x: 2, y: 3 },
      { x: 2, y: 4 },
      { x: 1, y: 2 },
      { x: 0, y: 2 },
      { x: 2, y: 1 },
      { x: 2, y: 0 },
    ]

    expect(layoutExplosion(CENTER, cells)).toEqual([
      { position: CENTER, kind: 'center', angle: 0, distance: 0 },
      { position: { x: 3, y: 2 }, kind: 'arm', angle: 0, distance: 1 },
      { position: { x: 4, y: 2 }, kind: 'end', angle: 0, distance: 2 },
      { position: { x: 2, y: 3 }, kind: 'arm', angle: 90, distance: 1 },
      { position: { x: 2, y: 4 }, kind: 'end', angle: 90, distance: 2 },
      { position: { x: 1, y: 2 }, kind: 'arm', angle: 180, distance: 1 },
      { position: { x: 0, y: 2 }, kind: 'end', angle: 180, distance: 2 },
      { position: { x: 2, y: 1 }, kind: 'arm', angle: 270, distance: 1 },
      { position: { x: 2, y: 0 }, kind: 'end', angle: 270, distance: 2 },
    ])
  })

  it('ends a branch where the flame stops, for instance before a wall', () => {
    const segments = layoutExplosion(CENTER, [CENTER, { x: 3, y: 2 }, { x: 2, y: 1 }])

    expect(segments.map(({ kind }) => kind)).toEqual(['center', 'end', 'end'])
  })

  it('draws each tile once, even when the Core lists it twice', () => {
    const segments = layoutExplosion(CENTER, [CENTER, { x: 3, y: 2 }, { x: 3, y: 2 }])

    expect(segments).toHaveLength(2)
  })

  it('falls back to a centre flame for a tile outside the cross', () => {
    expect(layoutExplosion(CENTER, [{ x: 3, y: 3 }])).toEqual([
      { position: { x: 3, y: 3 }, kind: 'center', angle: 0, distance: 2 },
    ])
  })
})

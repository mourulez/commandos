import { describe, it, expect } from 'vitest'

import { parseAnm } from '@/formats/anm'
import type { MissionEntity } from '@/formats/entities'
import { entityAnchor, entityPoses, entitySortable, isDrawable } from '../entityPose'
import { worldToScreen } from '../projection'

// 8 directions; 0 and 4 share a sprite, mirrored in 4.
const ANM = parseAnm(
  [
    '{',
    'NLSEQUENCE "REPOSO",1,0,2',
    'FRAME 8',
    'SPRITE "A.RLE",-12,-41,0',
    'SPRITE "B.RLE",-10,-36,0',
    'SPRITE "C.RLE",-10,-36,0',
    'SPRITE "B.RLE",-16,-36,1',
    'SPRITE "A.RLE",-11,-41,1',
    'SPRITE "D.RLE",-10,-40,1',
    'SPRITE "E.RLE",-13,-38,0',
    'SPRITE "D.RLE",-9,-41,0',
    '}',
  ].join('\n'),
)
const SIZES: Record<string, { width: number; height: number }> = {
  'SOLD/A.RLE': { width: 25, height: 48 },
  'SOLD/B.RLE': { width: 27, height: 43 },
  'SOLD/C.RLE': { width: 24, height: 43 },
  'SOLD/D.RLE': { width: 26, height: 45 },
  'SOLD/E.RLE': { width: 24, height: 44 },
}
const frameSize = (frame: string) => SIZES[frame]

function entity(overrides: Partial<MissionEntity> = {}): MissionEntity {
  return {
    token: 'T',
    name: 'T',
    class: 'BICHO',
    macro: null,
    side: 'ALEMAN',
    position: [100, 200, 0],
    angle: 0,
    angleSource: 'data',
    graphics: [{ anim: 'SOLD', pose: ['REPOSO'], sequence: 'REPOSO' }],
    collision: { kind: 'cylinder', r: 10, h: 29 },
    collisionRadius: 10,
    actions: [],
    routes: [],
    formation: null,
    organs: null,
    parent: null,
    carried: false,
    origin: 'element',
    positionAssumed: false,
    unresolved: [],
    tree: [],
    ...overrides,
  }
}

describe('entityPoses', () => {
  it('puts the sprite at the projected point plus the ANM offset', () => {
    const [ax, ay] = entityAnchor(entity())!
    const [sx, sy] = worldToScreen(100, 200)
    expect([ax, ay]).toEqual([Math.round(sx), Math.round(sy)])

    const [pose] = entityPoses(entity(), { SOLD: ANM }, frameSize)
    expect(pose).toMatchObject({ dir: 0, directions: 8, sequence: 'REPOSO' })
    expect(pose!.placement).toEqual({
      frame: 'SOLD/A.RLE',
      x: ax - 12,
      y: ay - 41,
      width: 25,
      height: 48,
      mirror: false,
    })
  })

  it('picks the direction from the angle, or the forced one', () => {
    const at = (angle: number, forced: number | null = null) =>
      entityPoses(entity({ angle }), { SOLD: ANM }, frameSize, forced)[0]!
    expect(at(135).dir).toBe(3)
    expect(at(135).placement).toMatchObject({ frame: 'SOLD/B.RLE', mirror: true })
    expect(at(135, 6).dir).toBe(6)
  })

  it('skips carried entities and missing graphics', () => {
    expect(isDrawable(entity({ carried: true, position: null }))).toBe(false)
    expect(entityPoses(entity(), {}, frameSize)).toEqual([])
    expect(entityPoses(entity(), { SOLD: ANM }, () => undefined)).toEqual([])
  })
})

describe('entitySortable', () => {
  it('is a circle of the collision radius with the sprites as screen rectangles', () => {
    const e = entity()
    const poses = entityPoses(e, { SOLD: ANM }, frameSize)
    const s = entitySortable(e, poses)
    expect(s).toMatchObject({ name: 'T', cx: 100, cy: 200, height: 29, radius: 10, points: [] })
    expect(s.tiles).toEqual([
      { x: poses[0]!.placement.x, y: poses[0]!.placement.y, width: 25, height: 48 },
    ])
  })

  it('turns a polygon collision by the angle (clockwise, +y south)', () => {
    const e = entity({
      angle: 90,
      collision: {
        kind: 'poly',
        h: 41,
        vertices: [
          [70, 30],
          [-90, 30],
          [-90, -30],
          [70, -30],
        ],
      },
    })
    const points = entitySortable(e, []).points.map(([x, y]) => [Math.round(x), Math.round(y)])
    // Facing south: the front (+70 along the facing) ends up at +y.
    expect(points).toEqual([
      [-30, 70],
      [-30, -90],
      [30, -90],
      [30, 70],
    ])
  })
})

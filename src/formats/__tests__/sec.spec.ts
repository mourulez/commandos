import { describe, it, expect } from 'vitest'

import { parseSec } from '../sec'

// Hand-written navmesh: two triangles sharing an edge, one of them not walkable.
const SAMPLE = [
  '4',
  '0 0',
  '10.5 0',
  '10.5 20.25',
  '0 20.25',
  '2',
  '3 0 0 0 0 0 0 384',
  '0',
  '1',
  '2',
  '',
  '3 0.5 -0.25 7 3 12 0 276',
  '0',
  '2',
  '3',
  '',
  '1',
  '3 0 0 0 1 0 0 385',
  '1',
  '2',
  '3',
  '',
  '2',
  '0 CAMP',
  '2 DOCK',
  '0 0',
  '0 1',
  '',
  '1',
  '0 1',
  '',
].join('\r\n')

describe('parseSec', () => {
  it('reads vertices, sectors, bridges, areas and connections', () => {
    const sec = parseSec(SAMPLE)
    expect(sec.vertices).toEqual([
      [0, 0],
      [10.5, 0],
      [10.5, 20.25],
      [0, 20.25],
    ])
    expect(sec.sectors).toHaveLength(2)
    expect(sec.bridgeSectors).toHaveLength(1)
    expect(sec.areas).toEqual([
      { name: 'CAMP', sectors: [] },
      {
        name: 'DOCK',
        sectors: [
          [0, 0],
          [0, 1],
        ],
      },
    ])
    expect(sec.connections).toEqual([[0, 1]])
  })

  it('decodes the plane, type and flag bits', () => {
    const [walkable, blocked] = parseSec(SAMPLE).sectors
    expect(walkable).toMatchObject({
      points: [0, 1, 2],
      type: 'ground',
      flags: 384,
      notWalkable: false,
    })
    expect(blocked).toMatchObject({
      points: [0, 2, 3],
      kx: 0.5,
      ky: -0.25,
      bz: 7,
      type: 'deepWater',
      height: 12,
      flags: 276,
      notWalkable: true,
      occluder: true,
      rampOrStairs: false,
      bridge: false,
      climbableWall: false,
    })
    expect(parseSec(SAMPLE).bridgeSectors[0]).toMatchObject({
      type: 'shallowWater',
      rampOrStairs: true,
    })
  })

  it('fails on truncated files, trailing data and bad indices', () => {
    expect(() => parseSec('2\n0 0\n1')).toThrow(/ends while reading/)
    expect(() => parseSec('0\n0\n0\n0\n0\n99')).toThrow(/unexpected tokens/)
    expect(() => parseSec('1\n0 0\n1\n3 0 0 0 0 0 0 384\n0 0 5\n0\n0\n0')).toThrow(
      /index 5 out of range/,
    )
  })
})

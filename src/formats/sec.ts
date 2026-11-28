// SEC: navigation mesh. Whitespace-separated numbers, world coordinates.

import { FormatError, toNumber } from './text.ts'

export const SECTOR_TYPES = [
  'ground',
  'shallowWater',
  'snowOrSand',
  'deepWater',
  'conveyor',
] as const
export type SectorType = (typeof SECTOR_TYPES)[number] | 'unknown'

/** Known flag bits. 384 (128 + 256) is the usual value; 128 and 256 are not understood yet. */
export const SECTOR_FLAGS = {
  rampOrStairs: 1,
  bridge: 2,
  notWalkable: 4,
  occluder: 16,
  climbableWall: 64,
} as const

export interface SecSector {
  /** Indices into `vertices`. */
  points: number[]
  /** Plane of the sector: z = kx·x + ky·y + bz. */
  kx: number
  ky: number
  bz: number
  typeId: number
  type: SectorType
  height: number
  offset: number
  flags: number
  rampOrStairs: boolean
  bridge: boolean
  notWalkable: boolean
  occluder: boolean
  climbableWall: boolean
}

export interface SecArea {
  name: string
  /**
   * Each sector reference is a pair `[kind, index]`. Every map seen has kind 0 (likely "normal
   * sector, not bridge", so `index` points into `sectors`); the meaning of other values is open.
   */
  sectors: [number, number][]
}

export interface SecFile {
  vertices: [number, number][]
  sectors: SecSector[]
  bridgeSectors: SecSector[]
  areas: SecArea[]
  connections: [number, number][]
}

export function parseSec(text: string): SecFile {
  const tokens = text.split(/\s+/).filter((t) => t !== '')
  let pos = 0

  const word = (what: string) => {
    const token = tokens[pos++]
    if (token === undefined) throw new FormatError('SEC', `file ends while reading ${what}`)
    return token
  }
  const num = (what: string) => toNumber(word(what), 'SEC')
  const count = (what: string) => {
    const n = num(what)
    if (!Number.isInteger(n) || n < 0) throw new FormatError('SEC', `bad ${what} count ${n}`)
    return n
  }
  const repeat = <T>(n: number, read: () => T) => Array.from({ length: n }, read)

  const vertices = repeat(count('vertex'), (): [number, number] => [num('x'), num('y')])

  const readSector = (): SecSector => {
    const nPoints = count('sector point')
    const kx = num('kx')
    const ky = num('ky')
    const bz = num('bz')
    const typeId = num('type')
    const height = num('height')
    const offset = num('offset')
    const flags = num('flags')
    const points = repeat(nPoints, () => {
      const index = num('vertex index')
      if (!Number.isInteger(index) || index < 0 || index >= vertices.length) {
        throw new FormatError('SEC', `vertex index ${index} out of range`)
      }
      return index
    })
    return {
      points,
      kx,
      ky,
      bz,
      typeId,
      type: SECTOR_TYPES[typeId] ?? 'unknown',
      height,
      offset,
      flags,
      rampOrStairs: (flags & SECTOR_FLAGS.rampOrStairs) !== 0,
      bridge: (flags & SECTOR_FLAGS.bridge) !== 0,
      notWalkable: (flags & SECTOR_FLAGS.notWalkable) !== 0,
      occluder: (flags & SECTOR_FLAGS.occluder) !== 0,
      climbableWall: (flags & SECTOR_FLAGS.climbableWall) !== 0,
    }
  }

  const sectors = repeat(count('sector'), readSector)
  const bridgeSectors = repeat(count('bridge sector'), readSector)
  const areas = repeat(count('area'), (): SecArea => {
    const n = count('area sector')
    const name = word('area name')
    return {
      name,
      sectors: repeat(n, (): [number, number] => [
        num('area sector kind'),
        num('area sector index'),
      ]),
    }
  })
  const connections = repeat(count('connection'), (): [number, number] => [
    num('sector'),
    num('sector'),
  ])

  if (pos !== tokens.length) {
    throw new FormatError('SEC', `${tokens.length - pos} unexpected tokens at the end`)
  }
  return { vertices, sectors, bridgeSectors, areas, connections }
}

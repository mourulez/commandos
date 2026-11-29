import type { SecFile, SecSector } from '@/formats/sec'

export interface CellSpec {
  c: number
  r: number
  typeId?: number
  flags?: number
  bz?: number
}

/**
 * A hand-made SEC: square sectors of `size` units on a grid of `cols × rows` cells, with the same
 * winding as the game's files. Only the listed cells exist.
 */
export function gridSec(cells: CellSpec[], cols = 3, rows = 3, size = 100): SecFile {
  const vertices: [number, number][] = []
  for (let r = 0; r <= rows; r++)
    for (let c = 0; c <= cols; c++) vertices.push([c * size, r * size])
  const v = (c: number, r: number) => r * (cols + 1) + c
  const sectors: SecSector[] = cells.map(({ c, r, typeId = 0, flags = 384, bz = 0 }) => ({
    points: [v(c, r), v(c + 1, r), v(c + 1, r + 1), v(c, r + 1)],
    kx: 0,
    ky: 0,
    bz,
    typeId,
    type: 'ground',
    height: 0,
    offset: 0,
    flags,
    rampOrStairs: false,
    bridge: false,
    notWalkable: (flags & 4) !== 0,
    occluder: false,
    climbableWall: false,
  }))
  return { vertices, sectors, bridgeSectors: [], areas: [], connections: [] }
}

/** 3 × 3 cells of ground with a rock (flag 4) in the middle. */
export function ringSec(): SecFile {
  const cells: CellSpec[] = []
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) cells.push(c === 1 && r === 1 ? { c, r, flags: 388 } : { c, r })
  }
  return gridSec(cells)
}

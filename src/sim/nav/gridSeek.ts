// The route follower's local search on a grid, the game's GridSeek / GridSeekAroundObstacles with
// SeekToPoint and SeekBackToPath: how it gets round the obstacles the A* on sectors does not see.
// A breadth-first wave over 25-unit cells. See docs/motor/obstaculos-choq.md.

import { containsPoint, cross, locate, segmentWalkable, type NavMesh, type Point } from './navMesh'
import type { ObstacleField } from './obstacles'

/** Cell side (0x6e263c). */
export const GRID_CELL = 25
/** A cell is free if a circle this big at its centre touches none of the obstacles (FUN_00489f40). */
const FREE_RADIUS = GRID_CELL * 0.5 * 1.1 + 1
/** Obstacles a search takes into account (FUN_0048a4d0). */
const MAX_OBSTACLES = 16
/** The wave numbers fit in a byte; 255 marks a blocked cell. */
const BLOCKED = 255
/** Past this many new cells in a wave, the next one scans the whole grid (FUN_00489430). */
const FRONTIER = 64
/** An edge is tested 8 % longer than the step between cell centres (FUN_004880d0). */
const OVERSHOOT = 0.08
/** A cell centre counts as inside a route sector at least this far from its edges (FUN_00489e50). */
const SECTOR_MARGIN = 5

interface Grid {
  ox: number
  oy: number
  maxX: number
  maxY: number
  wave: Uint8Array
  obstacles: number[]
}

/** FUN_00489b60: the origin one cell below the box, cells up to one past its far side. */
function makeGrid(x0: number, y0: number, x1: number, y1: number, obstacles: number[]): Grid {
  const ox = x0 - GRID_CELL
  const oy = y0 - GRID_CELL
  const maxX = Math.trunc((x1 + GRID_CELL - ox) / GRID_CELL)
  const maxY = Math.trunc((y1 + GRID_CELL - oy) / GRID_CELL)
  return { ox, oy, maxX, maxY, wave: new Uint8Array((maxX + 1) * (maxY + 1)), obstacles }
}

/** World → cell, truncating as the game's float-to-int (FUN_00489ae0). */
function cellOf(g: Grid, x: number, y: number): [number, number] {
  return [Math.trunc((x - g.ox) / GRID_CELL + 1e-9), Math.trunc((y - g.oy) / GRID_CELL + 1e-9)]
}

/** Cell → world, its centre (FUN_00489b20). */
function centre(g: Grid, i: number, j: number): Point {
  return [g.ox + GRID_CELL * (i + 0.5), g.oy + GRID_CELL * (j + 0.5)]
}

function inside(g: Grid, i: number, j: number): boolean {
  return i >= 0 && j >= 0 && i <= g.maxX && j <= g.maxY
}

function cellFree(g: Grid, field: ObstacleField, i: number, j: number): boolean {
  const [x, y] = centre(g, i, j)
  return !g.obstacles.some((o) => field.overlapsCircle(o, x, y, FREE_RADIUS))
}

/**
 * The edge test of SeekToPoint and SeekBackToPath (FUN_004880d0, FUN_00488c70): the new cell
 * must be free (else it is marked blocked), the cell left must be in a sector (else the same),
 * and the straight line between their centres, 8 % longer, must pass the straight-line test.
 */
function edgeOk(
  g: Grid,
  mesh: NavMesh,
  field: ObstacleField,
  ai: number,
  aj: number,
  bi: number,
  bj: number,
): boolean {
  const width = g.maxX + 1
  if (!cellFree(g, field, bi, bj)) {
    g.wave[bj * width + bi] = BLOCKED
    return false
  }
  const a = centre(g, ai, aj)
  if (locate(mesh, a[0], a[1]) < 0) {
    g.wave[bj * width + bi] = BLOCKED
    return false
  }
  const b = centre(g, bi, bj)
  const far: Point = [
    b[0] * (1 + OVERSHOOT) - a[0] * OVERSHOOT,
    b[1] * (1 + OVERSHOOT) - a[1] * OVERSHOOT,
  ]
  return segmentWalkable(mesh, a, far) && !field.segmentHits(a, far)
}

/**
 * FUN_00489430 + FUN_0048a0c0: a wave from the start cell (1), each front numbering its new
 * cells with the next number, straight neighbours first and then the diagonals that do not cut
 * a blocked corner. It stops at the first cell of a front that is a goal. The path is the cell
 * centres from the goal back down the numbers, without the start; null if there is none (or the
 * start is the goal).
 */
function search(
  g: Grid,
  start: [number, number],
  isGoal: (i: number, j: number) => boolean,
  canEnter: (ai: number, aj: number, bi: number, bj: number) => boolean,
): Point[] | null {
  const [si, sj] = start
  if (!inside(g, si, sj)) return null
  const width = g.maxX + 1
  const at = (i: number, j: number) => g.wave[j * width + i]!
  const set = (i: number, j: number, v: number) => {
    g.wave[j * width + i] = v
  }
  set(si, sj, 1)
  let front: [number, number][] = [[si, sj]]
  let scanAll = false
  for (let wave = 1; wave < BLOCKED; wave++) {
    const next = wave + 1
    const items: [number, number][] = []
    if (scanAll) {
      for (let j = 0; j <= g.maxY; j++)
        for (let i = 0; i <= g.maxX; i++) if (at(i, j) === wave) items.push([i, j])
    } else {
      items.push(...front)
    }
    const added: [number, number][] = []
    let count = 0
    const take = (i: number, j: number) => {
      set(i, j, next)
      if (count < FRONTIER) {
        added.push([i, j])
        count++
      }
    }
    for (const [i, j] of items) {
      if (isGoal(i, j)) return trail(g, i, j, wave - 1)
      if (j > 0 && at(i, j - 1) === 0 && canEnter(i, j, i, j - 1)) take(i, j - 1)
      if (j < g.maxY && at(i, j + 1) === 0 && canEnter(i, j, i, j + 1)) take(i, j + 1)
      if (i > 0 && at(i - 1, j) === 0 && canEnter(i, j, i - 1, j)) take(i - 1, j)
      if (i < g.maxX && at(i + 1, j) === 0 && canEnter(i, j, i + 1, j)) take(i + 1, j)
      // A diagonal only if neither straight cell beside it is blocked.
      const diagonal = (di: number, dj: number) => {
        const ni = i + di
        const nj = j + dj
        if (at(ni, nj) !== 0 || at(i, nj) > next || at(ni, j) > next) return
        if (canEnter(i, j, ni, nj)) take(ni, nj)
      }
      if (i > 0) {
        if (j > 0) diagonal(-1, -1)
        if (j < g.maxY) diagonal(-1, 1)
      }
      if (i < g.maxX) {
        if (j > 0) diagonal(1, -1)
        if (j < g.maxY) diagonal(1, 1)
      }
    }
    scanAll = count >= FRONTIER
    if (count < 1) break
    front = added
  }
  return null
}

/** FUN_0048a0c0: back from the goal through cells numbered one less each time. */
function trail(g: Grid, gi: number, gj: number, length: number): Point[] | null {
  if (length <= 0) return null
  const width = g.maxX + 1
  const at = (i: number, j: number) => g.wave[j * width + i]!
  const path: Point[] = Array.from({ length }, (): Point => [0, 0])
  let i = gi
  let j = gj
  for (let n = length; n > 0; n--) {
    path[n - 1] = centre(g, i, j)
    // Up, left, down, right, then left-up, left-down, right-up, right-down.
    const step = (
      [
        [0, -1],
        [-1, 0],
        [0, 1],
        [1, 0],
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ] as const
    ).find(([di, dj]) => inside(g, i + di, j + dj) && at(i + di, j + dj) === n)
    if (!step) return null
    i += step[0]
    j += step[1]
  }
  return path
}

/**
 * SeekToPoint (FUN_004882c0 → FUN_00487dc0): cell centres from `from` to the cell of `to`. The
 * zone is a square around the middle point, half side 200, or the distance + 100 when they are
 * more than √200 apart; the grid is laid so that `to` falls on a cell corner. With `dropOnTarget`
 * the obstacles that contain `to` are left out (FUN_00487ff0, the final destination).
 */
export function seekToPoint(
  mesh: NavMesh,
  field: ObstacleField,
  from: Point,
  to: Point,
  dropOnTarget = false,
): Point[] | null {
  const mx = (from[0] + to[0]) / 2
  const my = (from[1] + to[1]) / 2
  const d2 = (to[0] - from[0]) ** 2 + (to[1] - from[1]) ** 2
  const extent = d2 > 200 ? Math.sqrt(d2) + 100 : 200
  let obstacles = field.inSquare(mx, my, extent, MAX_OBSTACLES)
  if (dropOnTarget) obstacles = obstacles.filter((o) => !field.containsPoint(o, to[0], to[1]))
  const cx = to[0] - GRID_CELL * Math.floor((to[0] - mx) / GRID_CELL + 0.5)
  const cy = to[1] - GRID_CELL * Math.floor((to[1] - my) / GRID_CELL + 0.5)
  const half = GRID_CELL * Math.ceil(extent / GRID_CELL)
  const g = makeGrid(
    cx - half - GRID_CELL,
    cy - half - GRID_CELL,
    cx + half + GRID_CELL,
    cy + half + GRID_CELL,
    obstacles,
  )
  const [gi, gj] = cellOf(g, to[0], to[1])
  if (!inside(g, gi, gj) || !cellFree(g, field, gi, gj)) return null
  return search(
    g,
    cellOf(g, from[0], from[1]),
    (i, j) => i === gi && j === gj,
    (ai, aj, bi, bj) => (bi === gi && bj === gj) || edgeOk(g, mesh, field, ai, aj, bi, bj),
  )
}

/**
 * SeekBackToPath (FUN_00488870 → FUN_00488720): cell centres from `from` to any cell well inside
 * one of `sectors` (at least 5 from its edges). The grid is centred on the obstacle bumped into,
 * half side twice its radius plus a cell.
 */
export function seekBackToPath(
  mesh: NavMesh,
  field: ObstacleField,
  from: Point,
  obstacle: number,
  sectors: readonly number[],
): Point[] | null {
  if (sectors.length === 0) return null
  const o = field.obstacles[obstacle]!
  const half = 2 * o.radius
  const g = makeGrid(
    o.x - half - GRID_CELL,
    o.y - half - GRID_CELL,
    o.x + half + GRID_CELL,
    o.y + half + GRID_CELL,
    field.inSquare(o.x, o.y, half, MAX_OBSTACLES),
  )
  return search(
    g,
    cellOf(g, from[0], from[1]),
    (i, j) => {
      const [x, y] = centre(g, i, j)
      return sectors.some((s) => wellInside(mesh.sectors[s]!.points, x, y))
    },
    (ai, aj, bi, bj) => edgeOk(g, mesh, field, ai, aj, bi, bj),
  )
}

/**
 * The route sectors SeekBackToPath may aim for (FUN_00488870): from `from` on, at most 16, those
 * whose centre (`sector+8`, `+0xc`, the mean of its vertices) is farther than half the
 * obstacle's radius from it, and always the last.
 */
export function backToPathSectors(
  mesh: NavMesh,
  route: readonly number[],
  from: number,
  obstacle: { x: number; y: number; radius: number },
): number[] {
  const out: number[] = []
  for (let k = Math.max(0, from); k < route.length && out.length < MAX_OBSTACLES; k++) {
    const [cx, cy] = mesh.sectors[route[k]!]!.centroid
    const d2 = (cx - obstacle.x) ** 2 + (cy - obstacle.y) ** 2
    if (k === route.length - 1 || d2 > 0.25 * obstacle.radius * obstacle.radius) out.push(route[k]!)
  }
  return out
}

/** Inside the convex polygon and at least SECTOR_MARGIN from each of its edge lines. */
function wellInside(points: readonly Point[], x: number, y: number): boolean {
  if (!containsPoint(points, x, y)) return false
  const n = points.length
  const cx = points.reduce((s, p) => s + p[0], 0) / n
  const cy = points.reduce((s, p) => s + p[1], 0) / n
  for (let k = 0; k < n; k++) {
    const p = points[k]!
    const q = points[(k + 1) % n]!
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
    const side = Math.sign(cross(p, q, [cx, cy]))
    if ((cross(p, q, [x, y]) * side) / len < SECTOR_MARGIN) return false
  }
  return true
}

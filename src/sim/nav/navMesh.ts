// Walkable graph over the SEC sectors: which sectors a walking character can step on, which
// ones touch, where a point is, and its height. See docs/motor/navegacion.md.

import type { SecFile, SecSector } from '@/formats/sec'

export type Point = [number, number]

/** Sector types (SEC): 1 shallow water, 3 deep water. */
const SHALLOW_WATER = 1
const DEEP_WATER = 3
/** SEC flag 4: not walkable (`NOTRANSITABLE`). */
const NOT_WALKABLE = 4

/**
 * Highest step between two walkable sectors, in world units, measured on the edge they share.
 * SIMPLIFIED: the game rejects a step that rises more than 15 or drops more than 20 (SimPeaton
 * +0xd0 / +0xcc, set by MotorAliado, FUN_00461de0). In MAPA0000 every shared edge joins at the
 * same height except the walls of two raised platforms (70 units), which stay out either way.
 */
export const MAX_STEP = 10

/** A shared edge from one sector into a neighbour, oriented as seen from inside the first. */
export interface Portal {
  /** Neighbour sector index. */
  to: number
  /** Endpoints: `left` and `right` looking from this sector across the edge. */
  left: Point
  right: Point
  /** The endpoint is also on a wall (an edge with no walkable neighbour): keep clear of it. */
  leftWall: boolean
  rightWall: boolean
}

export interface NavSector {
  /** Index in `NavMesh.sectors`: the SEC sectors first, then the bridge sectors. */
  index: number
  points: Point[]
  kx: number
  ky: number
  bz: number
  typeId: number
  flags: number
  walkable: boolean
  /** Water slows a character down (sector types 1 and 3). */
  water: boolean
  centroid: Point
  bounds: { x0: number; y0: number; x1: number; y1: number }
  /** Walkable neighbours reachable without a step higher than MAX_STEP. */
  portals: Portal[]
  /** Connected component among walkable sectors (-1 if not walkable). */
  component: number
}

export interface NavMesh {
  sectors: NavSector[]
  /** Uniform grid over the map for `locate`: sector indices per cell. */
  grid: { x0: number; y0: number; size: number; cols: number; rows: number; cells: number[][] }
}

/**
 * Whether a character that is not diving can step on a sector: not flagged 4 and not deep water
 * (FUN_00460d30). Land, shallow water, snow or sand and conveyor belts are walkable.
 */
export function isWalkableSector(sector: Pick<SecSector, 'flags' | 'typeId'>): boolean {
  return (sector.flags & NOT_WALKABLE) === 0 && sector.typeId !== DEEP_WATER
}

/** Height of a sector's plane at a point: `z = kx·x + ky·y + bz` (docs/formatos/sec.md). */
export function sectorZ(sector: Pick<NavSector, 'kx' | 'ky' | 'bz'>, x: number, y: number): number {
  return sector.kx * x + sector.ky * y + sector.bz
}

/** Cross product of (b − a) and (c − a). Positive: c to the left of a→b (y-up convention). */
export function cross(a: Point, b: Point, c: Point): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
}

const GRID_SIZE = 64

export function buildNavMesh(
  sec: Pick<SecFile, 'vertices' | 'sectors' | 'bridgeSectors'>,
): NavMesh {
  const source = [...sec.sectors, ...sec.bridgeSectors]
  const sectors: NavSector[] = source.map((s, index) => {
    const points = s.points.map((i) => [...sec.vertices[i]!] as Point)
    const xs = points.map((p) => p[0])
    const ys = points.map((p) => p[1])
    return {
      index,
      points,
      kx: s.kx,
      ky: s.ky,
      bz: s.bz,
      typeId: s.typeId,
      flags: s.flags,
      walkable: isWalkableSector(s),
      water: s.typeId === SHALLOW_WATER || s.typeId === DEEP_WATER,
      centroid: [
        xs.reduce((a, b) => a + b, 0) / xs.length,
        ys.reduce((a, b) => a + b, 0) / ys.length,
      ],
      bounds: {
        x0: Math.min(...xs),
        y0: Math.min(...ys),
        x1: Math.max(...xs),
        y1: Math.max(...ys),
      },
      portals: [],
      component: -1,
    }
  })

  // Neighbours share an edge: the same two vertex indices (the SEC files have no T-junctions).
  const edges = new Map<string, { sector: number; a: number; b: number }[]>()
  source.forEach((s, index) => {
    const n = s.points.length
    for (let i = 0; i < n; i++) {
      const a = s.points[i]!
      const b = s.points[(i + 1) % n]!
      const key = a < b ? `${a}-${b}` : `${b}-${a}`
      const list = edges.get(key) ?? []
      list.push({ sector: index, a, b })
      edges.set(key, list)
    }
  })
  for (const list of edges.values()) {
    for (const from of list) {
      for (const to of list) {
        if (from === to) continue
        const A = sectors[from.sector]!
        const B = sectors[to.sector]!
        if (!A.walkable || !B.walkable) continue
        const p = sec.vertices[from.a]!
        const q = sec.vertices[from.b]!
        const mx = (p[0] + q[0]) / 2
        const my = (p[1] + q[1]) / 2
        if (Math.abs(sectorZ(A, mx, my) - sectorZ(B, mx, my)) > MAX_STEP) continue
        const { left, right } = orientPortal(A.centroid, [...p], [...q])
        A.portals.push({ to: to.sector, left, right, leftWall: false, rightWall: false })
      }
    }
  }

  // Wall vertices: on an edge of a walkable sector that leads nowhere walkable.
  const wallVertices = new Set<string>()
  const key = (p: Point) => `${p[0]},${p[1]}`
  for (const s of sectors) {
    if (!s.walkable) continue
    const n = s.points.length
    for (let i = 0; i < n; i++) {
      const a = s.points[i]!
      const b = s.points[(i + 1) % n]!
      const open = s.portals.some(
        (p) => (sameP(p.left, a) && sameP(p.right, b)) || (sameP(p.left, b) && sameP(p.right, a)),
      )
      if (!open) {
        wallVertices.add(key(a))
        wallVertices.add(key(b))
      }
    }
  }
  for (const s of sectors) {
    for (const p of s.portals) {
      p.leftWall = wallVertices.has(key(p.left))
      p.rightWall = wallVertices.has(key(p.right))
    }
  }

  // Connected components, to send an unreachable order to the nearest reachable point.
  let component = 0
  for (const start of sectors) {
    if (!start.walkable || start.component >= 0) continue
    const stack = [start.index]
    start.component = component
    while (stack.length > 0) {
      for (const { to } of sectors[stack.pop()!]!.portals) {
        if (sectors[to]!.component < 0) {
          sectors[to]!.component = component
          stack.push(to)
        }
      }
    }
    component++
  }

  return { sectors, grid: buildGrid(sectors) }
}

function sameP(a: Point, b: Point): boolean {
  return a[0] === b[0] && a[1] === b[1]
}

/** Orders a shared edge's endpoints as left / right, looking from `from` across the edge. */
function orientPortal(from: Point, p: Point, q: Point): { left: Point; right: Point } {
  return cross(from, p, q) > 0 ? { left: q, right: p } : { left: p, right: q }
}

function buildGrid(sectors: NavSector[]): NavMesh['grid'] {
  const x0 = Math.min(...sectors.map((s) => s.bounds.x0))
  const y0 = Math.min(...sectors.map((s) => s.bounds.y0))
  const x1 = Math.max(...sectors.map((s) => s.bounds.x1))
  const y1 = Math.max(...sectors.map((s) => s.bounds.y1))
  const cols = Math.max(1, Math.ceil((x1 - x0) / GRID_SIZE))
  const rows = Math.max(1, Math.ceil((y1 - y0) / GRID_SIZE))
  const cells: number[][] = Array.from({ length: cols * rows }, () => [])
  for (const s of sectors) {
    const c0 = Math.max(0, Math.floor((s.bounds.x0 - x0) / GRID_SIZE))
    const c1 = Math.min(cols - 1, Math.floor((s.bounds.x1 - x0) / GRID_SIZE))
    const r0 = Math.max(0, Math.floor((s.bounds.y0 - y0) / GRID_SIZE))
    const r1 = Math.min(rows - 1, Math.floor((s.bounds.y1 - y0) / GRID_SIZE))
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells[r * cols + c]!.push(s.index)
  }
  return { x0, y0, size: GRID_SIZE, cols, rows, cells }
}

/** Point in a convex polygon, edges included. */
export function containsPoint(points: readonly Point[], x: number, y: number): boolean {
  let sign = 0
  for (let i = 0; i < points.length; i++) {
    const c = cross(points[i]!, points[(i + 1) % points.length]!, [x, y])
    if (Math.abs(c) < 1e-9) continue
    if (sign === 0) sign = Math.sign(c)
    else if (Math.sign(c) !== sign) return false
  }
  return true
}

/**
 * The sector under a point, or -1. Where sectors overlap (bridges), the walkable one whose plane
 * is closest to `zHint` wins.
 */
export function locate(mesh: NavMesh, x: number, y: number, zHint = 0): number {
  const { grid } = mesh
  const c = Math.floor((x - grid.x0) / grid.size)
  const r = Math.floor((y - grid.y0) / grid.size)
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return -1
  let best = -1
  let bestScore = Infinity
  for (const index of grid.cells[r * grid.cols + c]!) {
    const s = mesh.sectors[index]!
    const { bounds: b } = s
    if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1 || !containsPoint(s.points, x, y)) continue
    const score = (s.walkable ? 0 : 1e6) + Math.abs(sectorZ(s, x, y) - zHint)
    if (score < bestScore) {
      best = index
      bestScore = score
    }
  }
  return best
}

/**
 * Whether a character can walk in a straight line from `a` to `b` without leaving the walkable
 * sectors: the segment goes from sector to sector only through shared edges (portals). The
 * first half of the game's straight-line test (FUN_005b2f30, which walks the sectors along the
 * segment with FUN_005b2d50); the obstacles are the other half (obstacles.ts).
 */
export function segmentWalkable(mesh: NavMesh, a: Point, b: Point, zHint = 0): boolean {
  let index = locate(mesh, a[0], a[1], zHint)
  if (index < 0 || !mesh.sectors[index]!.walkable) return false
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = Math.hypot(dx, dy)
  if (len < 1e-9) return true
  // Probe a hundredth of a unit past each exit to find the sector on the other side.
  const nudge = 0.01 / len
  let t = 0
  for (let guard = 0; guard <= mesh.sectors.length; guard++) {
    const sector = mesh.sectors[index]!
    if (containsPoint(sector.points, b[0], b[1])) return true
    t = Math.max(t, exitParam(sector, a, dx, dy)) + nudge
    if (t >= 1) return true
    const probe: Point = [a[0] + dx * t, a[1] + dy * t]
    const portal = sector.portals.find((p) =>
      containsPoint(mesh.sectors[p.to]!.points, probe[0], probe[1]),
    )
    if (portal) {
      index = portal.to
      continue
    }
    // Exactly through a corner, into a sector that only shares that vertex: accept it if it
    // could be stepped on from here.
    const z = sectorZ(sector, probe[0], probe[1])
    const next = locate(mesh, probe[0], probe[1], z)
    const target = mesh.sectors[next]
    if (
      !target?.walkable ||
      target.component !== sector.component ||
      Math.abs(sectorZ(target, probe[0], probe[1]) - z) > MAX_STEP
    ) {
      return false
    }
    index = next
  }
  return false
}

/** Largest `t` for which `a + t·(dx, dy)` is still inside the convex sector. */
function exitParam(sector: NavSector, a: Point, dx: number, dy: number): number {
  let exit = Infinity
  const n = sector.points.length
  for (let i = 0; i < n; i++) {
    const p = sector.points[i]!
    const q = sector.points[(i + 1) % n]!
    const inside = Math.sign(cross(p, q, sector.centroid))
    const f0 = cross(p, q, a) * inside
    const fd = ((q[0] - p[0]) * dy - (q[1] - p[1]) * dx) * inside
    // f(t) = f0 + t·fd must stay ≥ 0: it is left where it drops to 0.
    if (fd < 0) exit = Math.min(exit, -f0 / fd)
  }
  return exit
}

/** Closest point to `p` on the segment a–b. */
export function closestOnSegment(p: Point, a: Point, b: Point): Point {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const t =
    len2 === 0 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2))
  return [a[0] + t * dx, a[1] + t * dy]
}

/**
 * The walkable point nearest to (x, y), optionally only in one connected component, nudged
 * half a unit into its sector so `locate` finds it. Null if there is none.
 */
export function nearestWalkablePoint(
  mesh: NavMesh,
  x: number,
  y: number,
  component?: number,
): { point: Point; sector: number } | null {
  let best: { point: Point; sector: number } | null = null
  let bestD = Infinity
  for (const s of mesh.sectors) {
    if (!s.walkable || (component !== undefined && s.component !== component)) continue
    if (containsPoint(s.points, x, y)) return { point: [x, y], sector: s.index }
    for (let i = 0; i < s.points.length; i++) {
      const q = closestOnSegment([x, y], s.points[i]!, s.points[(i + 1) % s.points.length]!)
      const d = Math.hypot(q[0] - x, q[1] - y)
      if (d < bestD) {
        bestD = d
        best = { point: q, sector: s.index }
      }
    }
  }
  if (!best) return null
  const [cx, cy] = mesh.sectors[best.sector]!.centroid
  const [px, py] = best.point
  const len = Math.hypot(cx - px, cy - py)
  const nudge = Math.min(0.5, len / 2)
  return {
    point: len > 0 ? [px + ((cx - px) / len) * nudge, py + ((cy - py) / len) * nudge] : best.point,
    sector: best.sector,
  }
}

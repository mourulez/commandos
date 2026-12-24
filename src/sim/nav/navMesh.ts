// Walkable graph over the SEC sectors: which sectors a walking character can step on, which
// ones touch and how, where a point is, and its height. See docs/motor/navegacion.md.

import type { SecFile, SecSector } from '@/formats/sec'
import { hullEdgeContact, type HullContact } from './hull'

export type Point = [number, number]

/** Sector types (SEC): 0 land, 1 shallow water, 3 deep water. */
export const LAND = 0
const SHALLOW_WATER = 1
export const DEEP_WATER = 3
/** SEC flags: 1 ramp or stairs (`INCLINADO`), 4 not walkable (`NOTRANSITABLE`), 8 (unnamed). */
const RAMP = 1
const NOT_WALKABLE = 4
const FLAG_8 = 8

/**
 * Highest step up and down between sectors (FUN_005b3250 called with 15 and 20 by the walker's
 * route checker FUN_005b3610; the same limits as SimPeaton +0xd0 / +0xcc).
 */
export const STEP_UP = 15
export const STEP_DOWN = 20

/**
 * Clearance the route keeps at a portal end (FUN_005b3680): 11 when an edge that cannot be
 * crossed lies within 11 of that end, 4 otherwise.
 */
export const WALL_CLEARANCE = 11
export const OPEN_CLEARANCE = 4

/** A shared edge from one sector into a neighbour, as the edge of the first sector. */
export interface Portal {
  /** Neighbour sector index. */
  to: number
  /** Index of the edge in this sector (from `points[edge]` to the next point). */
  edge: number
  /**
   * Endpoints in this sector's order (counter-clockwise in map coordinates, as every sector of
   * the SEC files): looking across from inside, `q` is counter-clockwise from `p`.
   */
  p: Point
  q: Point
  /** Clearance of the route at each end (OPEN_CLEARANCE or WALL_CLEARANCE). */
  pClearance: number
  qClearance: number
  /** Wide enough for a route: longer than both clearances together (FUN_0048a860). */
  route: boolean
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
  /** It can be stepped on (`isWalkableSector`, for the mesh's walker). */
  walkable: boolean
  /** An order may end in it (`isTargetSector`, for the mesh's walker). */
  target: boolean
  /** Water slows a character down (sector types 1 and 3), unless it is diving. */
  water: boolean
  /** Mean of the vertices (the game's `sector+8`, `+0xc`, FUN_006143c0). */
  centroid: Point
  /** Height of the plane at the centroid (`sector+0x10`). */
  centreZ: number
  bounds: { x0: number; y0: number; x1: number; y1: number }
  /** Neighbour across each edge (`edge[6]` in the game), -1 for none: `neighbours[edge]`. */
  neighbours: number[]
  /** Neighbours a walking character can step into (`canCross`), in this sector's edge order. */
  portals: Portal[]
}

export interface NavMesh {
  /** Whose rules the sectors and portals follow: a diver's, or (false) a walker's. */
  diving: boolean
  sectors: NavSector[]
  /** Uniform grid over the map for `locate`: sector indices per cell. */
  grid: { x0: number; y0: number; size: number; cols: number; rows: number; cells: number[][] }
}

/** Water a diver moves in: shallow and deep (sector types 1 and 3). */
export const isWaterType = (typeId: number) => typeId === SHALLOW_WATER || typeId === DEEP_WATER

/**
 * Whether a character can step on a sector (FUN_00460d30, `diving` its first argument): never one
 * flagged 4; not diving, anything but deep water (land, shallow water, snow or sand and conveyor
 * belts); diving, only water, shallow or deep.
 */
export function isWalkableSector(
  sector: Pick<SecSector, 'flags' | 'typeId'>,
  diving = false,
): boolean {
  if ((sector.flags & NOT_WALKABLE) !== 0) return false
  return diving ? isWaterType(sector.typeId) : sector.typeId !== DEEP_WATER
}

/**
 * Whether an order may end in a sector (FUN_00570d60): neither flag 4 nor flag 8, and walkable.
 * The game's check is a walker's (not deep water); for a diver it is ASSUMED to be its own rule
 * (only water).
 */
export function isTargetSector(
  sector: Pick<SecSector, 'flags' | 'typeId'>,
  diving = false,
): boolean {
  return (sector.flags & FLAG_8) === 0 && isWalkableSector(sector, diving)
}

/** Height of a sector's plane at a point: `z = kx·x + ky·y + bz` (docs/formatos/sec.md). */
export function sectorZ(sector: Pick<NavSector, 'kx' | 'ky' | 'bz'>, x: number, y: number): number {
  return sector.kx * x + sector.ky * y + sector.bz
}

/** Cross product of (b − a) and (c − a). Positive: c to the left of a→b (y-up convention). */
export function cross(a: Point, b: Point, c: Point): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
}

/**
 * Whether a walker can cross the edge p–q from sector `from` into `to` (FUN_005b3610): `to` is
 * not deep water and has neither flag 4 nor flag 8, and the step is within STEP_UP / STEP_DOWN
 * (FUN_005b3250): between the centres for flat sectors, at both edge ends if one is a ramp. For a
 * diver (ASSUMPTION: the route checker has no diving case of its own), `to` has to be water.
 */
export function canCross(
  from: NavSector,
  to: NavSector,
  p: Point,
  q: Point,
  diving = false,
): boolean {
  if (!isTargetSector(to, diving)) return false
  const within = (a: number, b: number) => b <= a + STEP_UP && b >= a - STEP_DOWN
  if ((from.flags & RAMP) === 0 && (to.flags & RAMP) === 0) return within(from.centreZ, to.centreZ)
  return (
    within(sectorZ(from, p[0], p[1]), sectorZ(to, p[0], p[1])) &&
    within(sectorZ(from, q[0], q[1]), sectorZ(to, q[0], q[1]))
  )
}

const GRID_SIZE = 64

/**
 * The graph of the SEC for a walker, or for a diver (`diving`): the same sectors, neighbours and
 * grid, with what each one can step on and cross.
 */
export function buildNavMesh(
  sec: Pick<SecFile, 'vertices' | 'sectors' | 'bridgeSectors'>,
  diving = false,
): NavMesh {
  const source = [...sec.sectors, ...sec.bridgeSectors]
  const sectors: NavSector[] = source.map((s, index) => {
    const points = s.points.map((i) => [...sec.vertices[i]!] as Point)
    const xs = points.map((p) => p[0])
    const ys = points.map((p) => p[1])
    const centroid: Point = [
      xs.reduce((a, b) => a + b, 0) / xs.length,
      ys.reduce((a, b) => a + b, 0) / ys.length,
    ]
    return {
      index,
      points,
      kx: s.kx,
      ky: s.ky,
      bz: s.bz,
      typeId: s.typeId,
      flags: s.flags,
      walkable: isWalkableSector(s, diving),
      target: isTargetSector(s, diving),
      water: isWaterType(s.typeId),
      centroid,
      centreZ: s.kx * centroid[0] + s.ky * centroid[1] + s.bz,
      bounds: {
        x0: Math.min(...xs),
        y0: Math.min(...ys),
        x1: Math.max(...xs),
        y1: Math.max(...ys),
      },
      neighbours: points.map(() => -1),
      portals: [],
    }
  })

  // Neighbours share an edge: the same two vertex indices (the SEC files have no T-junctions).
  const edges = new Map<string, { sector: number; edge: number }[]>()
  source.forEach((s, index) => {
    const n = s.points.length
    for (let i = 0; i < n; i++) {
      const a = s.points[i]!
      const b = s.points[(i + 1) % n]!
      const key = a < b ? `${a}-${b}` : `${b}-${a}`
      const list = edges.get(key) ?? []
      list.push({ sector: index, edge: i })
      edges.set(key, list)
    }
  })
  /** Neighbour of each sector edge: `neighbour[sector][edge]`, -1 for none. */
  const neighbour = sectors.map((s) => s.neighbours)
  for (const list of edges.values()) {
    for (const from of list) {
      for (const to of list) if (from !== to) neighbour[from.sector]![from.edge] = to.sector
    }
  }
  linkPortals(sectors, diving)
  return { diving, sectors, grid: buildGrid(sectors) }
}

/**
 * The same map for the other walker: a diver's graph from a walker's, or the other way round.
 * The sectors are copies with their own portals; the grid is shared.
 */
export function navMeshFor(mesh: NavMesh, diving: boolean): NavMesh {
  if (mesh.diving === diving) return mesh
  const sectors = mesh.sectors.map((s) => ({
    ...s,
    walkable: isWalkableSector(s, diving),
    target: isTargetSector(s, diving),
    portals: [],
  }))
  linkPortals(sectors, diving)
  return { diving, sectors, grid: mesh.grid }
}

/** Each walkable sector's portals: its edges into a neighbour it can cross into (`canCross`). */
function linkPortals(sectors: NavSector[], diving: boolean): void {
  const neighbour = sectors.map((s) => s.neighbours)
  const crossable = (s: number, e: number) => {
    const to = neighbour[s]![e]!
    if (to < 0) return false
    const A = sectors[s]!
    return canCross(A, sectors[to]!, A.points[e]!, A.points[(e + 1) % A.points.length]!, diving)
  }

  for (const A of sectors) {
    if (!A.walkable) continue
    const n = A.points.length
    for (let e = 0; e < n; e++) {
      if (!crossable(A.index, e)) continue
      const p = A.points[e]!
      const q = A.points[(e + 1) % n]!
      const clearP = wallWithin(sectors, neighbour, crossable, A.index, p)
        ? WALL_CLEARANCE
        : OPEN_CLEARANCE
      const clearQ = wallWithin(sectors, neighbour, crossable, A.index, q)
        ? WALL_CLEARANCE
        : OPEN_CLEARANCE
      const route = Math.hypot(q[0] - p[0], q[1] - p[1]) > clearP + clearQ
      A.portals.push({
        to: neighbour[A.index]![e]!,
        edge: e,
        p,
        q,
        pClearance: clearP,
        qClearance: clearQ,
        route,
      })
    }
  }
}

/**
 * Whether an edge that cannot be crossed lies within WALL_CLEARANCE of `point` (FUN_00439510
 * with FUN_005b2c50): a breadth-first walk over the sectors reached through crossable edges,
 * from `start`, looking at the edges near the point (on their inner side, closer than the
 * radius to the segment).
 */
function wallWithin(
  sectors: readonly NavSector[],
  neighbour: readonly (readonly number[])[],
  crossable: (sector: number, edge: number) => boolean,
  start: number,
  point: Point,
): boolean {
  const r = WALL_CLEARANCE
  const seen = new Set<number>([start])
  const queue = [start]
  for (let k = 0; k < queue.length; k++) {
    const s = sectors[queue[k]!]!
    const n = s.points.length
    for (let e = 0; e < n; e++) {
      const p = s.points[e]!
      const q = s.points[(e + 1) % n]!
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
      // Signed distance to the edge line, positive inside the sector.
      const inside = Math.sign(cross(p, q, s.centroid))
      const d = (cross(p, q, point) * inside) / len
      if (d < -0.01 || d >= r) continue
      if (distanceToSegment(point, p, q) >= r) continue
      if (!crossable(s.index, e)) return true
      const to = neighbour[s.index]![e]!
      if (!seen.has(to)) {
        seen.add(to)
        queue.push(to)
      }
    }
  }
  return false
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const q = closestOnSegment(p, a, b)
  return Math.hypot(p[0] - q[0], p[1] - q[1])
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
 * The sectors the circle of radius `r` at (x, y) overlaps, in index order. Not the motor's answer
 * to MSGO_MOTOR_GETSECTORESPISADOS, which leaves out the ones behind a wall (`steppedSectors`).
 */
export function sectorsUnder(mesh: NavMesh, x: number, y: number, r: number): number[] {
  const { grid } = mesh
  const c0 = Math.max(0, Math.floor((x - r - grid.x0) / grid.size))
  const c1 = Math.min(grid.cols - 1, Math.floor((x + r - grid.x0) / grid.size))
  const r0 = Math.max(0, Math.floor((y - r - grid.y0) / grid.size))
  const r1 = Math.min(grid.rows - 1, Math.floor((y + r - grid.y0) / grid.size))
  const found = new Set<number>()
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      for (const index of grid.cells[row * grid.cols + col]!) {
        if (found.has(index)) continue
        const s = mesh.sectors[index]!
        const b = s.bounds
        if (x + r < b.x0 || x - r > b.x1 || y + r < b.y0 || y - r > b.y1) continue
        const n = s.points.length
        const touches =
          containsPoint(s.points, x, y) ||
          s.points.some((p, i) => distanceToSegment([x, y], p, s.points[(i + 1) % n]!) < r)
        if (touches) found.add(index)
      }
    }
  }
  return [...found].sort((a, b) => a - b)
}

/**
 * Whether a body of radius `r` at (x, y) overlaps a sector of type `typeId`, as FUN_00437f20 asks
 * for the pedestrian's simulator: the centre is on the inner side of every edge's line, or less
 * than `r` outside it (so, past a corner, a little more than the circle).
 */
export function overlapsType(
  mesh: NavMesh,
  typeId: number,
  x: number,
  y: number,
  r: number,
): boolean {
  const { grid } = mesh
  const c0 = Math.max(0, Math.floor((x - r - grid.x0) / grid.size))
  const c1 = Math.min(grid.cols - 1, Math.floor((x + r - grid.x0) / grid.size))
  const r0 = Math.max(0, Math.floor((y - r - grid.y0) / grid.size))
  const r1 = Math.min(grid.rows - 1, Math.floor((y + r - grid.y0) / grid.size))
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      for (const index of grid.cells[row * grid.cols + col]!) {
        const s = mesh.sectors[index]!
        const b = s.bounds
        if (s.typeId !== typeId) continue
        if (x + r < b.x0 || x - r > b.x1 || y + r < b.y0 || y - r > b.y1) continue
        const near = s.points.every(([px, py], e) => {
          const [nx, ny] = inwardNormal(s, e)
          return (x - px) * nx + (y - py) * ny >= -r
        })
        if (near) return true
      }
    }
  }
  return false
}

/** Where a straight segment leaves the walkable sectors: through a wall. */
export interface WallHit {
  /** Fraction of the segment walked before the wall. */
  t: number
  /** Unit normal of the wall, pointing back into the sector the segment was in. */
  nx: number
  ny: number
}

/**
 * Follows the segment a → b from sector to sector through the shared edges (portals). Returns
 * null if it stays on walkable ground, or the wall it runs into. Undefined if `a` is not on
 * walkable ground. It walks the sectors along the segment like the game (FUN_005b2d50 in the
 * straight-line test FUN_005b2f30, FUN_00437450 in the step check FUN_00439030).
 */
export function traceSegment(
  mesh: NavMesh,
  a: Point,
  b: Point,
  zHint = 0,
  routeOnly = false,
): WallHit | null | undefined {
  let index = locate(mesh, a[0], a[1], zHint)
  if (index < 0 || !mesh.sectors[index]!.walkable) return undefined
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = Math.hypot(dx, dy)
  if (len < 1e-9) return null
  // Probe a hundredth of a unit past each exit to find the sector on the other side.
  const nudge = 0.01 / len
  let t = 0
  for (let guard = 0; guard <= mesh.sectors.length; guard++) {
    const sector = mesh.sectors[index]!
    if (containsPoint(sector.points, b[0], b[1])) return null
    const exit = exitEdge(sector, a, dx, dy)
    const tExit = Math.max(t, exit.t)
    if (tExit >= 1) return null
    t = tExit + nudge
    const probe: Point = [a[0] + dx * t, a[1] + dy * t]
    const portal = sector.portals.find(
      (p) =>
        (!routeOnly || p.route) && containsPoint(mesh.sectors[p.to]!.points, probe[0], probe[1]),
    )
    if (portal) {
      index = portal.to
      continue
    }
    // Exactly through a corner, into a sector that only shares that vertex: accept it if it
    // could be stepped into from here.
    const next = locate(mesh, probe[0], probe[1], sectorZ(sector, probe[0], probe[1]))
    const target = mesh.sectors[next]
    if (!target?.walkable || !canCross(sector, target, probe, probe)) {
      return { t: tExit, nx: exit.nx, ny: exit.ny }
    }
    index = next
  }
  return { t, nx: 0, ny: 0 }
}

/**
 * Whether a character can walk in a straight line from `a` to `b` through route portals: the
 * sector half of the game's straight-line test (FUN_005b2f30), which asks the route checker
 * about each edge and rejects one narrower than its clearances. The obstacles are the other
 * half (obstacles.ts).
 */
export function segmentWalkable(mesh: NavMesh, a: Point, b: Point, zHint = 0): boolean {
  return traceSegment(mesh, a, b, zHint, true) === null
}

/**
 * Phase 1 of the step check (FUN_00439030) for a body whose simulator has its own rule for
 * crossing into a sector (its method 17, `enters`): from `start`, the sector the centre is in, the
 * step a → b goes from edge to edge (FUN_00437450) into the sector behind each one it leaves
 * through. The first one it may not enter, or an edge with nothing behind it, is the wall it runs
 * into. Null if it ends inside; undefined if it does not start in a sector.
 */
export function traceCentre(
  mesh: NavMesh,
  a: Point,
  b: Point,
  start: number,
  enters: (sector: NavSector) => boolean,
): WallHit | null | undefined {
  if (start < 0) return undefined
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  if (Math.hypot(dx, dy) < 1e-9) return null
  let index = start
  let t = 0
  for (let guard = 0; guard <= mesh.sectors.length; guard++) {
    const sector = mesh.sectors[index]!
    if (containsPoint(sector.points, b[0], b[1])) return null
    const exit = exitEdge(sector, a, dx, dy)
    t = Math.max(t, exit.t)
    if (t >= 1 || exit.edge < 0) return null
    const next = sector.neighbours[exit.edge]!
    if (next < 0 || !enters(mesh.sectors[next]!)) return { t, nx: exit.nx, ny: exit.ny }
    index = next
  }
  return { t, nx: 0, ny: 0 }
}

/**
 * Largest `t` for which `a + t·(dx, dy)` is still inside the convex sector, the inward unit
 * normal of the edge it leaves through and that edge's index (-1: it never leaves).
 */
export function exitEdge(
  sector: NavSector,
  a: Point,
  dx: number,
  dy: number,
): { t: number; nx: number; ny: number; edge: number } {
  let exit = { t: Infinity, nx: 0, ny: 0, edge: -1 }
  const n = sector.points.length
  for (let i = 0; i < n; i++) {
    const p = sector.points[i]!
    const q = sector.points[(i + 1) % n]!
    const inside = Math.sign(cross(p, q, sector.centroid))
    const f0 = cross(p, q, a) * inside
    const fd = ((q[0] - p[0]) * dy - (q[1] - p[1]) * dx) * inside
    // f(t) = f0 + t·fd must stay ≥ 0: it is left where it drops to 0.
    if (fd < 0 && -f0 / fd < exit.t) {
      const ex = q[0] - p[0]
      const ey = q[1] - p[1]
      const el = Math.hypot(ex, ey) || 1
      // The normal (−ey, ex) points left of p→q; flip it to the centroid's side.
      exit = { t: -f0 / fd, nx: (-ey / el) * inside, ny: (ex / el) * inside, edge: i }
    }
  }
  return exit
}

/**
 * Unit normal of a sector's edge pointing into the sector (the game keeps it in `edge[2]`,
 * `edge[3]`).
 */
export function inwardNormal(sector: NavSector, edge: number): Point {
  const [px, py] = sector.points[edge]!
  const [qx, qy] = sector.points[(edge + 1) % sector.points.length]!
  const len = Math.hypot(qx - px, qy - py) || 1
  let nx = -(qy - py) / len
  let ny = (qx - px) / len
  if (nx * (sector.centroid[0] - px) + ny * (sector.centroid[1] - py) < 0) {
    nx = -nx
    ny = -ny
  }
  return [nx, ny]
}

/**
 * Where a round body touches a wall, as the game's contact record of a sector edge
 * (FUN_0043a460): on the edge (its first vertex and its normal pointing into the body's sector)
 * or on one of its two vertices.
 */
export type WallContact =
  | { kind: 'edge'; x: number; y: number; nx: number; ny: number }
  | { kind: 'vertex'; x: number; y: number }

/**
 * A body's shape in plan (`bicho+0x50`, `.VOLCOLISION`): a circle (a cylinder's `.R`) or a convex
 * polygon, its vertices relative to the body's point before turning it by the body's angle.
 * `radius` is the game's `forma+4`: the polygon's farthest vertex.
 */
export type BodyShape =
  | { kind: 'circle'; radius: number }
  | { kind: 'polygon'; radius: number; vertices: readonly Point[] }

/**
 * An edge of the SEC a body touches (phase 4): the sector it was found from, the edge's index in
 * it and the sector behind it (-1: none), its ends and its unit normal into `sector`, and the
 * body's half of the contact (FUN_0043a460): a round body's (`WallContact`) or a hull's.
 */
export interface WallTouch {
  sector: number
  edge: number
  neighbour: number
  p: Point
  q: Point
  nx: number
  ny: number
  contact: WallContact | HullContact
}

/**
 * Phase 4 of the game's step check (FUN_0043d3d0) for a body of any shape at (x, y) turned by
 * `angle`: the first edge it touches that its bumper stops at (`stops`, the bumper's method 3),
 * or null. `touched` hears of every edge touched until then, whether it stops or not (the
 * bumper's notice to its simulator, method 19).
 *
 * From `start` (the sector of the position) it goes breadth-first through the sectors behind
 * the edges the body touches. It looks at an edge when the centre is on its inner side, at most
 * the shape's radius + 0.01 from its line. A round body touches the edge if the centre is
 * strictly between its ends and closer than the radius + 0.01, and otherwise an end closer than
 * the radius; a hull, as `hullEdgeContact` says.
 */
export function bodyWallContact(
  mesh: NavMesh,
  x: number,
  y: number,
  angle: number,
  shape: BodyShape,
  start: number,
  stops: (touch: WallTouch) => boolean,
  touched?: (touch: WallTouch, stopped: boolean) => void,
): WallTouch | null {
  if (start < 0) return null
  const visited = new Set([start])
  const queue = [start]
  for (let i = 0; i < queue.length; i++) {
    const index = queue[i]!
    const sector = mesh.sectors[index]!
    const n = sector.points.length
    for (let e = 0; e < n; e++) {
      const p = sector.points[e]!
      const q = sector.points[(e + 1) % n]!
      const [nx, ny] = inwardNormal(sector, e)
      const d = (x - p[0]) * nx + (y - p[1]) * ny
      if (!(d >= 0 && d <= shape.radius + 0.01)) continue
      const contact =
        shape.kind === 'circle'
          ? touch(x, y, shape.radius, p, q, nx, ny, d)
          : hullEdgeContact(x, y, angle, shape.vertices, p, q)
      if (!contact) continue
      const to = sector.neighbours[e]!
      if (to >= 0 && !visited.has(to)) {
        visited.add(to)
        queue.push(to)
      }
      const found: WallTouch = { sector: index, edge: e, neighbour: to, p, q, nx, ny, contact }
      const stopped = stops(found)
      touched?.(found, stopped)
      if (stopped) return found
    }
  }
  return null
}

/**
 * Phase 4 for a walker (`bodyWallContact` with a round body of `radius` at (x, y, z)): the first
 * wall it touches, or null.
 *
 * The walker's bumper (ParachoquesPeaton, FUN_00460de0) decides whether the edge stops it: when
 * there is nothing behind it, or a sector it cannot step on (unless the body already stands in
 * it, `current`), or one more than STEP_UP above or STEP_DOWN below where the centre meets the
 * edge's line. A drop is let through when the body is over 1 + STEP_DOWN above both sides. The
 * bumper's exceptions for conveyor belts (sector type 4) are left out.
 */
export function walkerWall(
  mesh: NavMesh,
  x: number,
  y: number,
  z: number,
  radius: number,
  start: number,
  current: number,
): WallTouch | null {
  return bodyWallContact(mesh, x, y, 0, { kind: 'circle', radius }, start, (t) =>
    stops(mesh, mesh.sectors[t.sector]!, t.neighbour, current, x, y, z, t.p, t.nx, t.ny),
  )
}

/** `walkerWall`, only the body's half of the contact. */
export function wallContact(
  mesh: NavMesh,
  x: number,
  y: number,
  z: number,
  radius: number,
  start: number,
  current: number,
): WallContact | null {
  const found = walkerWall(mesh, x, y, z, radius, start, current)
  return found ? (found.contact as WallContact) : null
}

/** Room for sectors in the motor's list (FUN_00440ff0). */
const MAX_STEPPED = 8

/**
 * The sectors a body of `radius` at (x, y, z) stands on: the commando's motor's answer to
 * MSGO_MOTOR_GETSECTORESPISADOS (FUN_00446650), its list at `motor+0x6c` (how many) and `+0x70`.
 * MotorAliado empties it at the start of the simulator's tick (method 28, `0x441390`) and adds
 *   - during phase 4 (method 32, FUN_00445f20, from the bumper, FUN_00460de0), the sector behind
 *     every edge the body touches that is NOT a wall to it, answered or not: one it can step on,
 *     within the step up or down. For a diver the land is a wall, and so is the deep water for a
 *     walker: neither is ever in the list, however much the body overlaps it;
 *   - at the end (method 29, FUN_00441b50), the one its centre is in (`bicho+0xe4`; `current`).
 * Whether it walks or not: phase 4 goes on every tick.
 */
export function steppedSectors(
  mesh: NavMesh,
  x: number,
  y: number,
  z: number,
  radius: number,
  current: number,
): number[] {
  const found: number[] = []
  const add = (index: number) => {
    if (index >= 0 && found.length < MAX_STEPPED && !found.includes(index)) found.push(index)
  }
  bodyWallContact(mesh, x, y, 0, { kind: 'circle', radius }, current, (t) => {
    const wall = stops(
      mesh,
      mesh.sectors[t.sector]!,
      t.neighbour,
      current,
      x,
      y,
      z,
      t.p,
      t.nx,
      t.ny,
    )
    if (!wall) add(t.neighbour)
    return false
  })
  add(current)
  return found
}

/** FUN_0043a460 for a circle against the edge p–q (tangent (ny, −nx), from p to q). */
function touch(
  x: number,
  y: number,
  r: number,
  p: Point,
  q: Point,
  nx: number,
  ny: number,
  d: number,
): WallContact | null {
  const between = (p[0] - x) * ny - (p[1] - y) * nx < 0 && (q[0] - x) * ny - (q[1] - y) * nx > 0
  if (Math.abs(d) < r + 0.01 && between) return { kind: 'edge', x: p[0], y: p[1], nx, ny }
  if ((p[0] - x) ** 2 + (p[1] - y) ** 2 < r * r) return { kind: 'vertex', x: p[0], y: p[1] }
  if ((q[0] - x) ** 2 + (q[1] - y) ** 2 < r * r) return { kind: 'vertex', x: q[0], y: q[1] }
  return null
}

/** FUN_00460de0 without the conveyor belts: whether the edge into `to` stops the walker. */
function stops(
  mesh: NavMesh,
  sector: NavSector,
  to: number,
  current: number,
  x: number,
  y: number,
  z: number,
  p: Point,
  nx: number,
  ny: number,
): boolean {
  const beyond = to >= 0 ? mesh.sectors[to]! : null
  if (!beyond?.walkable) return to !== current
  // Heights of both sides where the centre meets the edge's line.
  const along = (x - p[0]) * ny - (y - p[1]) * nx
  const px = p[0] + along * ny
  const py = p[1] - along * nx
  const here = sectorZ(sector, px, py)
  const there = sectorZ(beyond, px, py)
  const dz = there - here
  if (dz > 0.1) return dz > STEP_UP
  if (dz < 0.1) {
    return dz < -STEP_DOWN && !(z > here + STEP_DOWN + 1 && z > there + STEP_DOWN + 1)
  }
  return false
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
 * The walkable point nearest to (x, y), nudged half a unit into its sector so `locate` finds it.
 * Null if there is none. Ours: only to place a character whose MIS position is off walkable
 * ground.
 */
export function nearestWalkablePoint(
  mesh: NavMesh,
  x: number,
  y: number,
): { point: Point; sector: number } | null {
  let best: { point: Point; sector: number } | null = null
  let bestD = Infinity
  for (const s of mesh.sectors) {
    if (!s.walkable) continue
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

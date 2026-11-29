// Small solid obstacles of CHOQxxxx.VOL (tree trunks…), which are not in the SEC. The game keeps
// them out of the A* on sectors and deals with them afterwards: a straight-line test (sectors +
// obstacles) when following the route, a local search around them, and a collision that slides
// the character every tick. See docs/motor/obstaculos-choq.md.

import type { VolPoly } from '@/formats/vol'
import {
  closestOnSegment,
  containsPoint,
  cross,
  locate,
  sectorZ,
  segmentWalkable,
  type NavMesh,
  type Point,
} from './navMesh'

export interface Obstacle {
  /** Centre, world coordinates. */
  x: number
  y: number
  /** Base and height of the volume: it only blocks a character whose height range meets it. */
  z: number
  height: number
  /** Convex polygon in world coordinates, or null for a circle. */
  polygon: Point[] | null
  /** Circle radius; for a polygon, the farthest vertex from the centre. */
  radius: number
}

/** What collides: a character's cylinder (`.VOLCOLISION`). */
export interface Body {
  radius: number
  height: number
}

/**
 * The CHOQ volumes as obstacles: a `POLY` with points is a polygon, one without is a circle of
 * `RADIO` (shape 4 or 2 of the game's element, FUN_0061a970).
 */
export function obstaclesFromVol(
  polys: readonly Pick<VolPoly, 'cx' | 'cy' | 'cz' | 'height' | 'points' | 'radius'>[],
): Obstacle[] {
  const out: Obstacle[] = []
  for (const p of polys) {
    if (p.points.length >= 3) {
      const polygon = p.points.map(([x, y]) => [p.cx + x, p.cy + y] as Point)
      const radius = Math.max(...p.points.map(([x, y]) => Math.hypot(x, y)))
      out.push({ x: p.cx, y: p.cy, z: p.cz, height: p.height, polygon, radius })
    } else if ((p.radius ?? 0) > 0) {
      out.push({ x: p.cx, y: p.cy, z: p.cz, height: p.height, polygon: null, radius: p.radius! })
    }
  }
  return out
}

/** Grid cell size of the obstacle index, as the nav mesh's. */
const CELL = 64
/** Sides of the polygon around an obstacle whose corners a detour may go through. */
const DETOUR_SIDES = 8
/** Extra distance a detour keeps from an obstacle, so the collision does not graze it. */
const DETOUR_MARGIN = 1
/** Obstacles this far beyond a blocked segment's ends can also give detour corners. */
const DETOUR_REACH = 64
const EPS = 1e-6

/** Signed distance from a point to the obstacle's outline (negative inside) and the way out. */
interface Separation {
  distance: number
  nx: number
  ny: number
}

export class ObstacleField {
  readonly obstacles: readonly Obstacle[]
  /** Height of the ground under each obstacle, to know whether a walking character meets it. */
  private readonly groundZ: number[]
  private readonly cells = new Map<number, number[]>()

  constructor(
    private readonly mesh: NavMesh,
    obstacles: readonly Obstacle[],
  ) {
    this.obstacles = obstacles
    this.groundZ = obstacles.map((o) => {
      const s = locate(mesh, o.x, o.y, o.z)
      return s >= 0 ? sectorZ(mesh.sectors[s]!, o.x, o.y) : o.z
    })
    obstacles.forEach((o, i) => {
      this.forCells(o.x - o.radius, o.y - o.radius, o.x + o.radius, o.y + o.radius, (key) => {
        const list = this.cells.get(key) ?? []
        list.push(i)
        this.cells.set(key, list)
      })
    })
  }

  /** Obstacles whose bounding box meets the box (x0, y0)–(x1, y1). */
  near(x0: number, y0: number, x1: number, y1: number): number[] {
    const found = new Set<number>()
    this.forCells(x0, y0, x1, y1, (key) => {
      for (const i of this.cells.get(key) ?? []) found.add(i)
    })
    return [...found].sort((a, b) => a - b)
  }

  /**
   * Moves a character's centre out of every obstacle it overlaps, along the shortest way out,
   * which slides it along the obstacle (the peaton's answer 3 to a contact, FUN_0043ec10 →
   * FUN_0043e9d0). Only obstacles whose height range meets [z, z + height] count.
   */
  pushOut(x: number, y: number, z: number, body: Body): Point {
    for (let pass = 0; pass < 3; pass++) {
      let moved = false
      for (const i of this.near(
        x - body.radius,
        y - body.radius,
        x + body.radius,
        y + body.radius,
      )) {
        const o = this.obstacles[i]!
        if (!overlapsHeight(o, z, body.height)) continue
        const s = separation(o, x, y)
        if (s.distance >= body.radius - EPS) continue
        x += s.nx * (body.radius - s.distance)
        y += s.ny * (body.radius - s.distance)
        moved = true
      }
      if (!moved) break
    }
    return [x, y]
  }

  /**
   * A point inside an obstacle (grown by the character's radius) moved just outside it, if that
   * spot is walkable; otherwise the point as it was.
   */
  clearPoint(p: Point, body: Body, zHint: number): Point {
    let [x, y] = p
    for (const i of this.near(x - body.radius, y - body.radius, x + body.radius, y + body.radius)) {
      const o = this.obstacles[i]!
      if (!this.meets(i, body)) continue
      const s = separation(o, x, y)
      const keep = body.radius + DETOUR_MARGIN
      if (s.distance >= body.radius - EPS) continue
      x += s.nx * (keep - s.distance)
      y += s.ny * (keep - s.distance)
    }
    if (x === p[0] && y === p[1]) return p
    const sector = this.mesh.sectors[locate(this.mesh, x, y, zHint)]
    return sector?.walkable && this.inside([x, y], body) < 0 ? [x, y] : p
  }

  /**
   * The first obstacle that a character walking straight from `a` to `b` would bump into, or -1:
   * the obstacle half of the game's straight-line test (FUN_005b2f30 → FUN_006206b0). Leaving an
   * obstacle one starts inside of is allowed; walking deeper into it is not.
   */
  blocking(a: Point, b: Point, body: Body): number {
    const r = body.radius
    const x0 = Math.min(a[0], b[0]) - r
    const y0 = Math.min(a[1], b[1]) - r
    const x1 = Math.max(a[0], b[0]) + r
    const y1 = Math.max(a[1], b[1]) + r
    for (const i of this.near(x0, y0, x1, y1)) {
      if (!this.meets(i, body)) continue
      const o = this.obstacles[i]!
      if (segmentDistance(o, a, b) >= r - EPS) continue
      // An end already inside: blocked only if the segment heads further in.
      const sa = separation(o, a[0], a[1])
      if (sa.distance < r - EPS) {
        if ((b[0] - a[0]) * sa.nx + (b[1] - a[1]) * sa.ny < 0) return i
        continue
      }
      const sb = separation(o, b[0], b[1])
      if (sb.distance < r - EPS) {
        if ((a[0] - b[0]) * sb.nx + (a[1] - b[1]) * sb.ny < 0) return i
        continue
      }
      return i
    }
    return -1
  }

  /**
   * The route's corners with detours around the obstacles in the way. Each blocked stretch is
   * replaced by the shortest way through the corners of polygons drawn around the nearby
   * obstacles, every leg checked with the straight-line test (sectors and obstacles). INFERRED
   * equivalent of the game's local search (GridSeek, with SeekToPoint's straight-line test).
   * A stretch with no way around is left as it is: the collision then slides along.
   */
  avoid(start: Point, points: readonly Point[], body: Body, zHint: number): Point[] {
    const out: Point[] = []
    let a = start
    points.forEach((corner, i) => {
      // Corners and the destination are moved out of obstacles first.
      const b = i < points.length - 1 ? this.clearPoint(corner, body, zHint) : corner
      if (this.blocking(a, b, body) >= 0) {
        const detour = this.detour(a, b, body, zHint)
        if (detour) out.push(...detour.slice(0, -1))
      }
      out.push(b)
      a = b
    })
    return out
  }

  /** Shortest way from `a` to `b` through detour corners, without `a` and ending at `b`. */
  private detour(a: Point, b: Point, body: Body, zHint: number): Point[] | null {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    const nodes: Point[] = [a, b]
    const reach = length + 2 * DETOUR_REACH
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i]!
      if (!this.meets(i, body)) continue
      if (Math.hypot(o.x - a[0], o.y - a[1]) + Math.hypot(o.x - b[0], o.y - b[1]) > reach) continue
      // A polygon around the obstacle's circle grown by the body: its sides stay clear of it.
      const ring = (o.radius + body.radius + DETOUR_MARGIN) / Math.cos(Math.PI / DETOUR_SIDES)
      for (let k = 0; k < DETOUR_SIDES; k++) {
        const angle = (2 * Math.PI * k) / DETOUR_SIDES
        const p: Point = [o.x + ring * Math.cos(angle), o.y + ring * Math.sin(angle)]
        const sector = this.mesh.sectors[locate(this.mesh, p[0], p[1], zHint)]
        if (sector?.walkable && this.inside(p, body) < 0) nodes.push(p)
      }
    }

    // A* over the nodes; legs are checked only when reached.
    const n = nodes.length
    const g = new Float64Array(n).fill(Infinity)
    const parent = new Int32Array(n).fill(-1)
    const closed = new Uint8Array(n)
    const open = new Set<number>([0])
    g[0] = 0
    const h = (i: number) => Math.hypot(b[0] - nodes[i]![0], b[1] - nodes[i]![1])
    while (open.size > 0) {
      let current = -1
      for (const i of open) if (current < 0 || g[i]! + h(i) < g[current]! + h(current)) current = i
      if (current === 1) break
      open.delete(current)
      closed[current] = 1
      const from = nodes[current]!
      for (let next = 1; next < n; next++) {
        if (closed[next]) continue
        const to = nodes[next]!
        const cost = g[current]! + Math.hypot(to[0] - from[0], to[1] - from[1])
        if (cost >= g[next]!) continue
        if (this.blocking(from, to, body) >= 0) continue
        if (!segmentWalkable(this.mesh, from, to, zHint)) continue
        g[next] = cost
        parent[next] = current
        open.add(next)
      }
    }
    if (parent[1]! < 0) return null
    const path: Point[] = []
    for (let i = 1; i > 0; i = parent[i]!) path.push(nodes[i]!)
    return path.reverse()
  }

  /** Index of an obstacle whose grown outline contains the point, or -1. */
  private inside(p: Point, body: Body): number {
    for (const i of this.near(
      p[0] - body.radius,
      p[1] - body.radius,
      p[0] + body.radius,
      p[1] + body.radius,
    )) {
      if (
        this.meets(i, body) &&
        separation(this.obstacles[i]!, p[0], p[1]).distance < body.radius - EPS
      ) {
        return i
      }
    }
    return -1
  }

  /** Whether a character standing on the ground under the obstacle meets its height range. */
  private meets(index: number, body: Body): boolean {
    return overlapsHeight(this.obstacles[index]!, this.groundZ[index]!, body.height)
  }

  private forCells(x0: number, y0: number, x1: number, y1: number, fn: (key: number) => void) {
    const c0 = Math.floor(x0 / CELL)
    const c1 = Math.floor(x1 / CELL)
    const r0 = Math.floor(y0 / CELL)
    const r1 = Math.floor(y1 / CELL)
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) fn(r * 100_003 + c)
  }
}

/** The two height ranges overlap (the game's check in FUN_0043e170). */
function overlapsHeight(o: Obstacle, z: number, height: number): boolean {
  return z < o.z + o.height && o.z < z + height
}

function separation(o: Obstacle, x: number, y: number): Separation {
  if (!o.polygon) {
    const dx = x - o.x
    const dy = y - o.y
    const d = Math.hypot(dx, dy)
    return d < EPS
      ? { distance: -o.radius, nx: 1, ny: 0 }
      : { distance: d - o.radius, nx: dx / d, ny: dy / d }
  }
  const poly = o.polygon
  let best: Point = poly[0]!
  let bestD = Infinity
  for (let i = 0; i < poly.length; i++) {
    const q = closestOnSegment([x, y], poly[i]!, poly[(i + 1) % poly.length]!)
    const d = Math.hypot(x - q[0], y - q[1])
    if (d < bestD) {
      bestD = d
      best = q
    }
  }
  const inside = containsPoint(poly, x, y)
  if (bestD < EPS) {
    // On the outline: out is away from the centre.
    const dx = x - o.x
    const dy = y - o.y
    const d = Math.hypot(dx, dy) || 1
    return { distance: 0, nx: dx / d, ny: dy / d }
  }
  const nx = (x - best[0]) / bestD
  const ny = (y - best[1]) / bestD
  return inside ? { distance: -bestD, nx: -nx, ny: -ny } : { distance: bestD, nx, ny }
}

/** Distance from the segment a–b to the obstacle's outline, 0 if they touch or cross. */
function segmentDistance(o: Obstacle, a: Point, b: Point): number {
  if (!o.polygon) {
    const q = closestOnSegment([o.x, o.y], a, b)
    return Math.max(0, Math.hypot(q[0] - o.x, q[1] - o.y) - o.radius)
  }
  const poly = o.polygon
  if (containsPoint(poly, a[0], a[1]) || containsPoint(poly, b[0], b[1])) return 0
  let best = Infinity
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!
    const q = poly[(i + 1) % poly.length]!
    if (segmentsCross(a, b, p, q)) return 0
    best = Math.min(
      best,
      pointSegment(a, p, q),
      pointSegment(b, p, q),
      pointSegment(p, a, b),
      pointSegment(q, a, b),
    )
  }
  return best
}

function pointSegment(p: Point, a: Point, b: Point): number {
  const q = closestOnSegment(p, a, b)
  return Math.hypot(p[0] - q[0], p[1] - q[1])
}

/** Proper crossing of two segments (touching counts; collinear ones are left to the distance). */
function segmentsCross(a: Point, b: Point, p: Point, q: Point): boolean {
  const d1 = cross(p, q, a)
  const d2 = cross(p, q, b)
  const d3 = cross(a, b, p)
  const d4 = cross(a, b, q)
  if (d1 === 0 && d2 === 0) return false
  return d1 * d2 <= 0 && d3 * d4 <= 0
}

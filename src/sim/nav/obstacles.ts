// Small solid obstacles of CHOQxxxx.VOL (tree trunks…), which are not in the SEC. The A* on
// sectors does not see them, as in the game: they are dealt with while walking. Here are the
// shapes, the contact of a character's step with them and how the step is corrected; the route
// follower's local search is in gridSeek.ts. See docs/motor/obstaculos-choq.md.

import type { VolPoly } from '@/formats/vol'
import { closestOnSegment, containsPoint, type Point } from './navMesh'

export interface Obstacle {
  /**
   * Stable identity, for the route follower's memory of a failed search: `choq:<index>` for a
   * CHOQ volume, `unit:<token>` for a character.
   */
  id?: string
  /**
   * A character (another bicho), not a CHOQ volume: it counts for a local search's free cells
   * but not for the straight-line test, which only sees the SEC and the CHOQ (FUN_005b2f30).
   */
  dynamic?: boolean
  /** Centre, world coordinates. */
  x: number
  y: number
  /** Base and height of the volume. */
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
 * Where a round body touches another shape, as the game's contact record of that shape
 * (FUN_0043e170): a circle (its centre and radius: type 5), a polygon's vertex (type 3), a
 * polygon's edge (type 4: a point on it, its unit normal pointing out, towards the body, and its
 * ends as FUN_0043db30 writes them, `a` the later vertex in the polygon's order and `b` the
 * earlier one, so that the normal is `a − b` turned a quarter clockwise, `(e.y, −e.x)/|e|`), or
 * the body's centre inside a polygon and away from its vertices (type 1).
 */
export type ShapeContact = { kind: 'circle'; x: number; y: number; radius: number } | PolygonContact

export type PolygonContact =
  | { kind: 'vertex'; x: number; y: number }
  | {
      kind: 'edge'
      x: number
      y: number
      nx: number
      ny: number
      ax: number
      ay: number
      bx: number
      by: number
    }
  | { kind: 'inside' }

/** Where a step touches an obstacle, and which one. */
export type Contact = { obstacle: number } & ShapeContact

/**
 * The CHOQ volumes as obstacles: a `POLY` with points is a polygon, one without is a circle of
 * `RADIO` (shape 4 or 2 of the game's element, FUN_0061a970).
 */
export function obstaclesFromVol(
  polys: readonly Pick<VolPoly, 'cx' | 'cy' | 'cz' | 'height' | 'points' | 'radius'>[],
): Obstacle[] {
  const out: Obstacle[] = []
  for (const p of polys) {
    const id = `choq:${out.length}`
    if (p.points.length >= 3) {
      const polygon = p.points.map(([x, y]) => [p.cx + x, p.cy + y] as Point)
      const radius = Math.max(...p.points.map(([x, y]) => Math.hypot(x, y)))
      out.push({ id, x: p.cx, y: p.cy, z: p.cz, height: p.height, polygon, radius })
    } else if ((p.radius ?? 0) > 0) {
      const radius = p.radius!
      out.push({ id, x: p.cx, y: p.cy, z: p.cz, height: p.height, polygon: null, radius })
    }
  }
  return out
}

/** Grid cell size of the obstacle index, as the nav mesh's. */
const CELL = 64
const EPS = 1e-9

export class ObstacleField {
  readonly obstacles: readonly Obstacle[]
  private readonly cells = new Map<number, number[]>()

  constructor(obstacles: readonly Obstacle[]) {
    this.obstacles = obstacles
    obstacles.forEach((o, i) => {
      this.forCells(o.x - o.radius, o.y - o.radius, o.x + o.radius, o.y + o.radius, (key) => {
        const list = this.cells.get(key) ?? []
        list.push(i)
        this.cells.set(key, list)
      })
    })
  }

  /** Obstacles whose bounding box meets the box (x0, y0)–(x1, y1), in index order. */
  near(x0: number, y0: number, x1: number, y1: number): number[] {
    const found = new Set<number>()
    this.forCells(x0, y0, x1, y1, (key) => {
      for (const i of this.cells.get(key) ?? []) found.add(i)
    })
    return [...found].sort((a, b) => a - b)
  }

  /**
   * The first obstacle a character at (x, y, z) overlaps, and where (the CHOQ phase of the step
   * check, FUN_0043ec10). An obstacle counts if its centre is within the two radii + 0.01 (the
   * quick filter), the height ranges meet and the shapes overlap. The game walks its quadtree;
   * here they go in index order.
   */
  contact(x: number, y: number, z: number, body: Body): Contact | null {
    const r = body.radius
    for (const i of this.near(x - r, y - r, x + r, y + r)) {
      const o = this.obstacles[i]!
      const reach = o.radius + r + 0.01
      if ((x - o.x) ** 2 + (y - o.y) ** 2 > reach * reach) continue
      if (!(o.z <= z + body.height && z < o.z + o.height)) continue
      if (!o.polygon) {
        const sum = r + o.radius
        if ((x - o.x) ** 2 + (y - o.y) ** 2 < sum * sum) {
          return { obstacle: i, kind: 'circle', x: o.x, y: o.y, radius: o.radius }
        }
        continue
      }
      const hit = polygonContact(o.polygon, x, y, r)
      if (hit) return { obstacle: i, ...hit }
    }
    return null
  }

  /** The circle (x, y, r) and the obstacle overlap in plan. */
  overlapsCircle(index: number, x: number, y: number, r: number): boolean {
    const o = this.obstacles[index]!
    if (!o.polygon) return (x - o.x) ** 2 + (y - o.y) ** 2 < (r + o.radius) ** 2
    return containsPoint(o.polygon, x, y) || outlineDistance(o.polygon, x, y) < r
  }

  /** Index of the obstacle with this `id`, or -1. */
  indexOf(id: string | null): number {
    return id === null ? -1 : this.obstacles.findIndex((o) => o.id === id)
  }

  /** The point is inside the obstacle, in plan. */
  containsPoint(index: number, x: number, y: number): boolean {
    const o = this.obstacles[index]!
    if (!o.polygon) return (x - o.x) ** 2 + (y - o.y) ** 2 < o.radius * o.radius
    return containsPoint(o.polygon, x, y)
  }

  /**
   * Whether a vehicle's hull (a convex polygon in world coordinates, from `z` up `height`)
   * overlaps a CHOQ obstacle (not a `dynamic` one) in plan and in height. OURS: the game's
   * contact of a polygonal body with a CHOQ volume (FUN_0043db30, FUN_0043ac60) has not been
   * read; this is the plain overlap of the two shapes (separating axes).
   */
  hullOverlaps(hull: readonly Point[], z: number, height: number): boolean {
    const xs = hull.map((p) => p[0])
    const ys = hull.map((p) => p[1])
    for (const i of this.near(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))) {
      const o = this.obstacles[i]!
      if (o.dynamic || !(o.z <= z + height && z < o.z + o.height)) continue
      if (o.polygon ? polygonsOverlap(hull, o.polygon) : circleInPolygon(hull, o.x, o.y, o.radius))
        return true
    }
    return false
  }

  /**
   * Obstacles that meet the axis-aligned square of half side `half` around (cx, cy), at most
   * `max`, in index order: the ones a local search takes into account (FUN_0048a4d0 →
   * FUN_0043f410).
   */
  inSquare(cx: number, cy: number, half: number, max: number): number[] {
    const out: number[] = []
    for (const i of this.near(cx - half, cy - half, cx + half, cy + half)) {
      const o = this.obstacles[i]!
      const meets = o.polygon
        ? o.polygon.some(([px, py]) => Math.abs(px - cx) <= half && Math.abs(py - cy) <= half) ||
          containsPoint(o.polygon, cx, cy) ||
          o.polygon.some((p, k) =>
            squareMeetsSegment(cx, cy, half, p, o.polygon![(k + 1) % o.polygon!.length]!),
          )
        : Math.max(0, Math.abs(o.x - cx) - half) ** 2 +
            Math.max(0, Math.abs(o.y - cy) - half) ** 2 <
          o.radius * o.radius
      if (!meets) continue
      out.push(i)
      if (out.length === max) break
    }
    return out
  }

  /**
   * Whether the segment a–b runs into an obstacle standing at height 0: the obstacle half of the
   * game's straight-line test (FUN_005b2f30 → FUN_006206b0, a segment at z = 0, blocked by the
   * first hit before its end).
   */
  segmentHits(a: Point, b: Point): boolean {
    const x0 = Math.min(a[0], b[0])
    const y0 = Math.min(a[1], b[1])
    const x1 = Math.max(a[0], b[0])
    const y1 = Math.max(a[1], b[1])
    for (const i of this.near(x0, y0, x1, y1)) {
      const o = this.obstacles[i]!
      if (o.dynamic || !(o.z <= 0 && 0 < o.z + o.height)) continue
      if (!o.polygon) {
        const q = closestOnSegment([o.x, o.y], a, b)
        if ((q[0] - o.x) ** 2 + (q[1] - o.y) ** 2 < o.radius * o.radius) return true
        continue
      }
      const poly = o.polygon
      if (containsPoint(poly, a[0], a[1]) || containsPoint(poly, b[0], b[1])) return true
      for (let k = 0; k < poly.length; k++) {
        if (segmentsCross(a, b, poly[k]!, poly[(k + 1) % poly.length]!)) return true
      }
    }
    return false
  }

  /**
   * Where the 3D segment a–b first meets a CHOQ volume (the characters are left out): the
   * fraction of the segment, or null if it meets none. A volume is met where the segment is over
   * its shape in plan and between its base and its top (FUN_0061f140, FUN_006206b0: the shot's
   * line, docs/motor/disparo.md).
   */
  segmentFirstHit(
    a: readonly [number, number, number],
    b: readonly [number, number, number],
  ): number | null {
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const dz = b[2] - a[2]
    let first: number | null = null
    const near = this.near(
      Math.min(a[0], b[0]),
      Math.min(a[1], b[1]),
      Math.max(a[0], b[0]),
      Math.max(a[1], b[1]),
    )
    for (const i of near) {
      const o = this.obstacles[i]!
      if (o.dynamic) continue
      // The part of the segment over the shape, in plan.
      const over = o.polygon
        ? clipToPolygon(o.polygon, a, dx, dy)
        : clipToCircle(o.x, o.y, o.radius, a, dx, dy)
      if (!over) continue
      let [t0, t1] = over
      // And between its base and its top.
      if (Math.abs(dz) < EPS) {
        if (!(o.z <= a[2] && a[2] <= o.z + o.height)) continue
      } else {
        const ta = (o.z - a[2]) / dz
        const tb = (o.z + o.height - a[2]) / dz
        t0 = Math.max(t0, Math.min(ta, tb))
        t1 = Math.min(t1, Math.max(ta, tb))
      }
      if (t0 > t1) continue
      if (first === null || t0 < first) first = t0
    }
    return first
  }

  private forCells(x0: number, y0: number, x1: number, y1: number, fn: (key: number) => void) {
    const c0 = Math.floor(x0 / CELL)
    const c1 = Math.floor(x1 / CELL)
    const r0 = Math.floor(y0 / CELL)
    const r1 = Math.floor(y1 / CELL)
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) fn(r * 100_003 + c)
  }
}

/**
 * The step `(vx, vy)` from `p` corrected after touching an obstacle, as the peaton's answer 3
 * (FUN_0043e9d0): an orbit around a circle (radius of both + 0.01, FUN_0043cd70) or a polygon
 * vertex (the body's radius + 0.01), or a slide along a polygon edge (FUN_0043c720); inside a
 * polygon, no step at all (FUN_004356b0). `random` is the physics' generator, for a body right on
 * the centre (`orbit`).
 */
export function deflect(
  contact: ShapeContact,
  p: Point,
  vx: number,
  vy: number,
  body: Pick<Body, 'radius'>,
  random?: () => number,
): Point {
  if (contact.kind === 'inside') return [0, 0]
  if (contact.kind === 'circle')
    return orbit(p, vx, vy, contact.x, contact.y, body.radius + contact.radius + 0.01, random)
  if (contact.kind === 'vertex')
    return orbit(p, vx, vy, contact.x, contact.y, body.radius + 0.01, random)
  return slide(p, vx, vy, contact, body.radius)
}

/**
 * FUN_0043cd70: the new point is on the circle of radius `rho` around (cx, cy), as far from `p`
 * as the step was long (where that circle meets the circle of the step's length around `p`),
 * on the side the step was heading. A step too short to reach the circle goes straight out to it;
 * one too long ends a quarter turn round, on a circle of radius step + distance.
 *
 * Right on the centre (`d² < 0.0001`) the game breaks the tie with three numbers of the physics'
 * generator (`0x7772c8`, FUN_005c0930, each 0…32767): the step, at least 1, gets
 * `r·0.5/32767 − 0.25`, and each component of the direction (the tiny `(p − c)/0.01`, not made
 * unit again) `r·0.2/32767 − 0.1`. `random` gives those numbers; without it (OURS, for callers with
 * no generator) the direction is east.
 */
export function orbit(
  p: Point,
  vx: number,
  vy: number,
  cx: number,
  cy: number,
  rho: number,
  random?: () => number,
): Point {
  const rx = p[0] - cx
  const ry = p[1] - cy
  let d2 = rx * rx + ry * ry
  const onCentre = d2 < 0.0001
  if (onCentre) d2 = 0.0001
  const d = Math.sqrt(d2)
  let ux = rx / d
  let uy = ry / d
  let radius = Math.max(rho, 1)
  let step = Math.hypot(vx, vy)
  if (onCentre) {
    step = Math.max(step, 1)
    if (random) {
      step += (random() * 0.5) / 32767 - 0.25
      ux += (random() * 0.2) / 32767 - 0.1
      uy += (random() * 0.2) / 32767 - 0.1
    } else {
      ux = 1
      uy = 0
    }
  }
  let c = (step * step - d2 - radius * radius) / (0.0001 - 2 * d * radius)
  if (c > 1) c = 1
  else if (c < 0) {
    radius = step + d
    c = 0
  }
  let s = Math.sqrt(1 - c * c)
  if (ux * vy - uy * vx < 0) s = -s
  const nx = cx + radius * (c * ux - s * uy)
  const ny = cy + radius * (c * uy + s * ux)
  return [nx - p[0], ny - p[1]]
}

/**
 * FUN_0043c720 for a round body: the new point is on the line parallel to the edge at the
 * body's radius + 0.1, keeping the step's progress along the edge but no more than its length.
 * Less than 0.1 of progress along the edge stops the step.
 */
export function slide(
  p: Point,
  vx: number,
  vy: number,
  edge: { x: number; y: number; nx: number; ny: number },
  radius: number,
): Point {
  const { x: ex, y: ey, nx, ny } = edge
  const length = Math.hypot(vx, vy)
  // Coordinate along the edge, on the tangent (ny, −nx).
  const along = (x: number, y: number) => ny * (x - ex) - nx * (y - ey)
  const from = along(p[0], p[1])
  let to = along(p[0] + vx, p[1] + vy)
  if (Math.abs(to - from) < 0.1) return [0, 0]
  to = Math.min(Math.max(to, from - length), from + length)
  const off = radius + 0.1
  return [ex + to * ny + off * nx - p[0], ey - to * nx + off * ny - p[1]]
}

/**
 * FUN_0043db30: a circle of radius `r` at (x, y) against a convex polygon whose vertices go round
 * the way the game's do (`(e.y, −e.x)` of an edge, from a vertex to the next one, points out: every
 * CHOQ volume and hull of the missions). From the edge that ends on the first vertex on, the
 * first one with the centre out in front of it, no farther than `r` and strictly between its ends
 * is the contact. Otherwise it is the nearest vertex, if it is nearer than `r`; and otherwise,
 * with the centre inside, 'inside'.
 */
export function polygonContact(
  poly: readonly Point[],
  x: number,
  y: number,
  r: number,
): PolygonContact | null {
  let inside = true
  let nearest: Point | null = null
  let nearest2 = r * r
  let b = poly[poly.length - 1]!
  for (const a of poly) {
    const ex = a[0] - b[0]
    const ey = a[1] - b[1]
    const length = Math.hypot(ex, ey) || 1
    const nx = ey / length
    const ny = -ex / length
    const out = (x - b[0]) * nx + (y - b[1]) * ny
    if (out > 0) inside = false
    const along = (x - b[0]) * ex + (y - b[1]) * ey
    if (out >= 0 && out <= r && along > 0 && (x - a[0]) * ex + (y - a[1]) * ey < 0) {
      const t = along / (length * length)
      return {
        kind: 'edge',
        x: b[0] + t * ex,
        y: b[1] + t * ey,
        nx,
        ny,
        ax: a[0],
        ay: a[1],
        bx: b[0],
        by: b[1],
      }
    }
    const d2 = (x - a[0]) ** 2 + (y - a[1]) ** 2
    if (d2 < nearest2) {
      nearest2 = d2
      nearest = a
    }
    b = a
  }
  if (nearest) return { kind: 'vertex', x: nearest[0], y: nearest[1] }
  return inside ? { kind: 'inside' } : null
}

/** Distance from a point outside a polygon to its outline. */
function outlineDistance(poly: readonly Point[], x: number, y: number): number {
  let best = Infinity
  for (let k = 0; k < poly.length; k++) {
    const q = closestOnSegment([x, y], poly[k]!, poly[(k + 1) % poly.length]!)
    best = Math.min(best, Math.hypot(x - q[0], y - q[1]))
  }
  return best
}

function squareMeetsSegment(cx: number, cy: number, half: number, a: Point, b: Point): boolean {
  const corners: Point[] = [
    [cx - half, cy - half],
    [cx + half, cy - half],
    [cx + half, cy + half],
    [cx - half, cy + half],
  ]
  return corners.some((p, k) => segmentsCross(a, b, p, corners[(k + 1) % 4]!))
}

/** The two segments touch or cross (collinear ones only if an end lies on the other). */
function segmentsCross(a: Point, b: Point, p: Point, q: Point): boolean {
  const c = (o: Point, s: Point, t: Point) =>
    (s[0] - o[0]) * (t[1] - o[1]) - (s[1] - o[1]) * (t[0] - o[0])
  const d1 = c(p, q, a)
  const d2 = c(p, q, b)
  const d3 = c(a, b, p)
  const d4 = c(a, b, q)
  if (d1 === 0 && d2 === 0) return false
  return d1 * d2 <= 0 && d3 * d4 <= 0
}

/**
 * The part of the segment `a + t·(dx, dy)`, t in [0, 1], inside the circle: [t0, t1], or null if
 * it does not meet it.
 */
function clipToCircle(
  cx: number,
  cy: number,
  r: number,
  a: readonly number[],
  dx: number,
  dy: number,
): [number, number] | null {
  const fx = a[0]! - cx
  const fy = a[1]! - cy
  const qa = dx * dx + dy * dy
  const qc = fx * fx + fy * fy - r * r
  if (qa < EPS) return qc < 0 ? [0, 1] : null
  const qb = 2 * (fx * dx + fy * dy)
  const disc = qb * qb - 4 * qa * qc
  if (disc <= 0) return null
  const root = Math.sqrt(disc)
  const t0 = Math.max(0, (-qb - root) / (2 * qa))
  const t1 = Math.min(1, (-qb + root) / (2 * qa))
  return t0 <= t1 ? [t0, t1] : null
}

/**
 * The part of the segment `a + t·(dx, dy)`, t in [0, 1], inside the convex polygon, whichever
 * way it turns (Cyrus–Beck): [t0, t1], or null if it does not meet it.
 */
function clipToPolygon(
  poly: readonly Point[],
  a: readonly number[],
  dx: number,
  dy: number,
): [number, number] | null {
  let cx = 0
  let cy = 0
  for (const [x, y] of poly) {
    cx += x / poly.length
    cy += y / poly.length
  }
  let t0 = 0
  let t1 = 1
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k]!
    const q = poly[(k + 1) % poly.length]!
    // Inside where f(x) = cross(q − p, x − p) has the centre's sign.
    const side = Math.sign((q[0] - p[0]) * (cy - p[1]) - (q[1] - p[1]) * (cx - p[0])) || 1
    const f0 = ((q[0] - p[0]) * (a[1]! - p[1]) - (q[1] - p[1]) * (a[0]! - p[0])) * side
    const fd = ((q[0] - p[0]) * dy - (q[1] - p[1]) * dx) * side
    if (Math.abs(fd) < EPS) {
      if (f0 < 0) return null
      continue
    }
    const t = -f0 / fd
    if (fd > 0) t0 = Math.max(t0, t)
    else t1 = Math.min(t1, t)
    if (t0 > t1) return null
  }
  return [t0, t1]
}

/** Two convex polygons overlap: no edge of either separates them. */
function polygonsOverlap(a: readonly Point[], b: readonly Point[]): boolean {
  for (const poly of [a, b]) {
    for (let k = 0; k < poly.length; k++) {
      const [px, py] = poly[k]!
      const [qx, qy] = poly[(k + 1) % poly.length]!
      const nx = qy - py
      const ny = px - qx
      const range = (pts: readonly Point[]) => {
        let lo = Infinity
        let hi = -Infinity
        for (const [x, y] of pts) {
          const d = x * nx + y * ny
          lo = Math.min(lo, d)
          hi = Math.max(hi, d)
        }
        return [lo, hi] as const
      }
      const [alo, ahi] = range(a)
      const [blo, bhi] = range(b)
      if (ahi <= blo || bhi <= alo) return false
    }
  }
  return true
}

/** A circle and a convex polygon overlap. */
function circleInPolygon(poly: readonly Point[], x: number, y: number, r: number): boolean {
  return containsPoint(poly, x, y) || outlineDistance(poly, x, y) < r
}

// A polygonal body against the walls of the SEC: where its hull touches an edge, and how the
// step of the tick is corrected after it. The game's vehicles (the patrol boat's `.VOLCOLISION
// POLY`) go through the same phase 4 as a walker (FUN_0043d3d0), with these two pieces for a
// polygon. Pure. See docs/motor/vehiculos.md.

import type { Point } from './navMesh'

/** A body's step of the tick: its displacement and its turn (degrees, clockwise). */
export interface BodyStep {
  dx: number
  dy: number
  turn: number
}

/**
 * Where a hull touches an edge of the SEC, the body's half of the game's contact record
 * (FUN_0043a460 for shape 4): the whole edge inside the hull (type 1), a vertex of the hull
 * across it (type 3) or a side of the hull across it, away from its ends (type 4: the side's two
 * vertices, `a` the later one in the hull's order). In world coordinates.
 */
export type HullContact =
  | { kind: 'inside' }
  | { kind: 'hullVertex'; x: number; y: number }
  | { kind: 'hullSide'; a: Point; b: Point }

/** FUN_0043a460 turns the edge by the body's angle with this factor (the float 0.017453292). */
const DEG_TO_RAD = 0.017453292
/** The float of FUN_0043c720 that takes the turn back to degrees. */
const RAD_TO_DEG = 57.29578

/**
 * FUN_00437540: whether the segments a + t·e and p + s·side cross strictly inside both
 * (0 < t < 1, 0 < s < 1), and where along each. Below a determinant of 0.0001 the fractions
 * are 0.
 */
export function segmentsCross(
  a: Point,
  e: Point,
  p: Point,
  side: Point,
): { crosses: boolean; t: number; s: number } {
  let det = side[0] * e[1] - side[1] * e[0]
  let nt = side[0] * (p[1] - a[1]) - side[1] * (p[0] - a[0])
  let ns = e[0] * (p[1] - a[1]) - (p[0] - a[0]) * e[1]
  if (det < 0) {
    det = -det
    nt = -nt
    ns = -ns
  }
  const crosses = nt > 0 && ns > 0 && det > nt && det > ns
  return { crosses, t: det >= 0.0001 ? nt / det : 0, s: det >= 0.0001 ? ns / det : 0 }
}

/**
 * FUN_0043a460 for a polygonal body at (x, y) turned by `angle` (degrees), against the edge
 * p–q. The edge goes into the hull's frame (turned by −angle) and is cut with each side of the
 * hull in turn, from the last vertex to the first and on. The first side it crosses is the
 * contact: within its middle (from 0.2 to 0.8 of the way) a side, nearer an end that vertex. If
 * it crosses none, it touches only if both ends of the edge are strictly inside every side
 * (positive cross product: the hull's vertices go round the way `.VOLCOLISION` gives them).
 */
export function hullEdgeContact(
  x: number,
  y: number,
  angle: number,
  vertices: readonly Point[],
  p: Point,
  q: Point,
): HullContact | null {
  const n = vertices.length
  if (n < 3) return null
  const rad = -angle * DEG_TO_RAD
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  const local = (wx: number, wy: number): Point => [wx * c - wy * s, c * wy + s * wx]
  const world = (v: Point): Point => [x + c * v[0] + s * v[1], y - s * v[0] + c * v[1]]
  const a = local(p[0] - x, p[1] - y)
  const b = local(q[0] - x, q[1] - y)
  const e: Point = [b[0] - a[0], b[1] - a[1]]
  let inside = true
  let prev = vertices[n - 1]!
  for (let i = 0; i < n; i++) {
    const cur = vertices[i]!
    const side: Point = [cur[0] - prev[0], cur[1] - prev[1]]
    const cut = segmentsCross(a, e, prev, side)
    if (cut.crosses) {
      if (cut.s >= 0.2) {
        if (1 - cut.s >= 0.2) return { kind: 'hullSide', a: world(cur), b: world(prev) }
        const [vx, vy] = world(cur)
        return { kind: 'hullVertex', x: vx, y: vy }
      }
      const [vx, vy] = world(prev)
      return { kind: 'hullVertex', x: vx, y: vy }
    }
    if (
      side[0] * (a[1] - prev[1]) - side[1] * (a[0] - prev[0]) <= 0 ||
      side[0] * (b[1] - prev[1]) - side[1] * (b[0] - prev[0]) <= 0
    )
      inside = false
    prev = cur
  }
  return inside ? { kind: 'inside' } : null
}

/**
 * FUN_0043c720 for a hull's contact with the edge whose first vertex is `p` and whose unit
 * normal `n` points into the sector the hull is tested from, with the hull's centre at `centre`
 * (where it was tested). Returns the corrected step:
 *
 * - the edge inside the hull (1): no step at all (FUN_004356b0);
 * - a vertex of the hull (3): it pushes the body 0.25 out along `n`. If the vertex is off the
 *   line of `n` through the centre (lever over 0.01) and the step goes into the wall, the hit
 *   turns the hull by (step·n) / lever radians, if that is under 15°; a body that was not
 *   turning first loses half of the step into the wall;
 * - a side of the hull (4): if its nearer vertex is less than 0.25 in front of the wall, the
 *   step goes that much back into it; then the step's part along `n` becomes at least 1, the turn
 *   0, and a step nearly along the wall (|step·n| under 0.15) gets half of its part along the
 *   wall again.
 */
export function hullWallStep(
  contact: HullContact,
  centre: Point,
  step: BodyStep,
  p: Point,
  n: Point,
): BodyStep {
  const [nx, ny] = n
  let { dx, dy, turn } = step
  if (contact.kind === 'inside') return { dx: 0, dy: 0, turn: 0 }
  if (contact.kind === 'hullVertex') {
    const lever = nx * (contact.y - centre[1]) - ny * (contact.x - centre[0])
    if (Math.abs(lever) > 0.01) {
      let into = nx * dx + ny * dy
      // A body that was not turning loses half of its step into the wall first.
      if (Math.abs(turn) < 0.01 && into < 0) {
        into *= 0.5
        dx -= into * nx
        dy -= into * ny
      }
      if (into < 0) {
        const hit = (into / lever) * RAD_TO_DEG
        if (Math.abs(hit) < 15) turn = hit
      }
    }
    return { dx: dx + nx * 0.25, dy: dy + ny * 0.25, turn }
  }
  const da = nx * (contact.a[0] - p[0]) + ny * (contact.a[1] - p[1])
  const db = nx * (contact.b[0] - p[0]) + ny * (contact.b[1] - p[1])
  const back = 0.25 - Math.max(da, db)
  if (back > 0) {
    dx -= back * nx
    dy -= back * ny
  }
  const along = dx * nx + dy * ny
  const out = 1 - along
  if (out > 0) {
    dx += out * nx
    dy += out * ny
  }
  if (Math.abs(along) < 0.15) {
    const t = (dx * ny - dy * nx) * 0.5
    dx += t * ny
    dy -= t * nx
  }
  return { dx, dy, turn: 0 }
}

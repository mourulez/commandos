import type { VolPoly, VolTile } from '@/formats/vol'

import { tileScreenY } from './projection'

/**
 * Draw order of the map polygons.
 *
 * Every POLY is a volume: a footprint on the ground (its POINTs, or a circle of RADIO around the
 * centre) extruded by its height (see docs/formatos/vol.md). The camera looks north from the south
 * and screen x = world x, so where two volumes share an x the one whose footprint lies further
 * south (larger world y) is in front. Rules, for every pair whose sprites overlap on screen:
 *
 * 1. Footprints separated along y over the x-range they share → the southern one goes in front.
 * 2. A flat volume (height 0: shadows, decals) never covers one with height.
 * 3. Otherwise (footprints overlapping on the plan, no shared x-range, no footprint): no
 *    constraint, and the order falls back to the centre Y (`cy`), the v1 criterion.
 *
 * The constraints are applied with a topological sort that picks the smallest `cy` whenever it is
 * free to choose. `BASE` (the ground) always goes first.
 */
export function sortPolys<T extends SortablePoly>(polys: readonly T[]): T[] {
  return sortPolysWithStats(polys).order
}

/** Screen rectangle of something drawn (a TILE, or an entity's sprite). */
export type SortRect = Pick<VolTile, 'x' | 'y' | 'width' | 'height'>

/**
 * A VOL polygon, or anything shaped like one: entities sort as a footprint (circle or polygon)
 * around their point, with the screen rectangles of their sprites as `tiles`.
 */
export type SortablePoly = Pick<VolPoly, 'name' | 'cx' | 'cy' | 'height' | 'points' | 'radius'> & {
  tiles: readonly SortRect[]
}

export interface SortStats {
  /** Pairs ordered by rule 1 or 2. */
  constrainedPairs: number
  /** Times a cycle had to be broken by picking the smallest `cy`. */
  brokenCycles: number
}

/** The ground polygon, drawn before everything else. */
export function isGroundPoly(poly: { name: string }): boolean {
  return poly.name === 'BASE'
}

export function sortPolysWithStats<T extends SortablePoly>(
  polys: readonly T[],
): { order: T[]; stats: SortStats } {
  const base = polys.filter(isGroundPoly)
  const rest = polys.filter((p) => !isGroundPoly(p))
  const n = rest.length
  const bounds = rest.map(screenBounds)
  const footprints = rest.map(footprintOf)

  // edges[i] = polys that must be drawn after i.
  const edges: number[][] = rest.map(() => [])
  const inDegree = Array.from({ length: n }, () => 0)
  let constrainedPairs = 0
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (!rectsOverlap(bounds[i], bounds[j])) continue
      const order = compareVolumes(rest[i]!, footprints[i]!, rest[j]!, footprints[j]!)
      if (order === 0) continue
      const [back, front] = order < 0 ? [i, j] : [j, i]
      edges[back]!.push(front)
      inDegree[front]!++
      constrainedPairs++
    }
  }

  // Kahn's algorithm; among the free polys always take the smallest cy (then file order).
  const byCy = (a: number, b: number) => rest[a]!.cy - rest[b]!.cy || a - b
  const done = Array.from({ length: n }, () => false)
  const order: T[] = []
  let brokenCycles = 0
  while (order.length < n) {
    let next = -1
    for (let i = 0; i < n; i++) {
      if (done[i] || inDegree[i]! > 0) continue
      if (next < 0 || byCy(i, next) < 0) next = i
    }
    if (next < 0) {
      // A cycle (only possible with non-convex footprints): break it at the smallest cy.
      brokenCycles++
      for (let i = 0; i < n; i++) if (!done[i] && (next < 0 || byCy(i, next) < 0)) next = i
    }
    done[next] = true
    order.push(rest[next]!)
    for (const front of edges[next]!) inDegree[front]!--
  }
  return { order: [...base, ...order], stats: { constrainedPairs, brokenCycles } }
}

/** Footprint in world coordinates: a polygon, a circle (RADIO only) or nothing. */
export type Footprint =
  | { kind: 'polygon'; points: [number, number][] }
  | { kind: 'circle'; x: number; y: number; r: number }
  | null

export function footprintOf(poly: SortablePoly): Footprint {
  if (poly.points.length >= 3) {
    return { kind: 'polygon', points: poly.points.map(([x, y]) => [poly.cx + x, poly.cy + y]) }
  }
  if (poly.radius && poly.radius > 0)
    return { kind: 'circle', x: poly.cx, y: poly.cy, r: poly.radius }
  return null
}

function xRange(fp: NonNullable<Footprint>): [number, number] {
  if (fp.kind === 'circle') return [fp.x - fp.r, fp.x + fp.r]
  const xs = fp.points.map(([x]) => x)
  return [Math.min(...xs), Math.max(...xs)]
}

/** The y-interval of the footprint on the vertical line at `x`, or null if it misses it. */
export function section(fp: NonNullable<Footprint>, x: number): [number, number] | null {
  if (fp.kind === 'circle') {
    const d = fp.r * fp.r - (x - fp.x) ** 2
    if (d < 0) return null
    const h = Math.sqrt(d)
    return [fp.y - h, fp.y + h]
  }
  let lo = Infinity
  let hi = -Infinity
  const pts = fp.points
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i]!
    const [bx, by] = pts[(i + 1) % pts.length]!
    if (ax === bx) {
      if (x === ax) {
        lo = Math.min(lo, ay, by)
        hi = Math.max(hi, ay, by)
      }
    } else if ((x - ax) * (x - bx) <= 0) {
      const y = ay + ((by - ay) * (x - ax)) / (bx - ax)
      lo = Math.min(lo, y)
      hi = Math.max(hi, y)
    }
  }
  return lo <= hi ? [lo, hi] : null
}

/** Tolerance in world units: footprints that touch still count as separated. */
const EPS = 0.5

/**
 * Compares two footprints over the x-range they share: -1 if `a` lies north of `b` (a behind),
 * 1 if south (a in front), 0 if they do not share an x-range or are not separated along y.
 */
export function compareFootprints(
  a: NonNullable<Footprint>,
  b: NonNullable<Footprint>,
): -1 | 0 | 1 {
  const [a0, a1] = xRange(a)
  const [b0, b1] = xRange(b)
  const lo = Math.max(a0, b0)
  const hi = Math.min(a1, b1)
  if (hi - lo <= EPS) return 0

  // Sections are linear between vertices, so the vertex x's (plus a fine grid for circles and
  // the interval ends) are enough to see the whole shared range.
  const xs = new Set<number>()
  const steps = 16
  for (let k = 0; k <= steps; k++) xs.add(lo + ((hi - lo) * k) / steps)
  for (const fp of [a, b]) {
    if (fp.kind === 'polygon') for (const [x] of fp.points) if (x > lo && x < hi) xs.add(x)
  }
  let aSouth = true
  let aNorth = true
  for (const x of xs) {
    const sa = section(a, x)
    const sb = section(b, x)
    if (!sa || !sb) continue
    if (sa[0] < sb[1] - EPS) aSouth = false
    if (sa[1] > sb[0] + EPS) aNorth = false
    if (!aSouth && !aNorth) return 0
  }
  if (aSouth && !aNorth) return 1
  if (aNorth && !aSouth) return -1
  return 0
}

/** -1: a is drawn before b; 1: after; 0: no geometric constraint. */
export function compareVolumes(
  a: SortablePoly,
  fa: Footprint,
  b: SortablePoly,
  fb: Footprint,
): -1 | 0 | 1 {
  // Rule 2: something on the ground never covers something standing up.
  if (a.height === 0 && b.height > 0) return -1
  if (b.height === 0 && a.height > 0) return 1
  if (!fa || !fb) return 0
  return compareFootprints(fa, fb)
}

export type Rect = { x0: number; y0: number; x1: number; y1: number } | null

/** Screen rectangle covered by all the poly's tiles (hidden ones too: they can be shown). */
export function screenBounds(poly: SortablePoly): Rect {
  if (poly.tiles.length === 0) return null
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const t of poly.tiles) {
    const top = tileScreenY(t.y)
    x0 = Math.min(x0, t.x)
    y0 = Math.min(y0, top)
    x1 = Math.max(x1, t.x + t.width)
    y1 = Math.max(y1, top + t.height)
  }
  return { x0, y0, x1, y1 }
}

export function rectsOverlap(a: Rect | undefined, b: Rect | undefined): boolean {
  return !!a && !!b && a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
}

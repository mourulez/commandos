import type { VolPoly, VolTile } from '../../formats/vol.ts'

import { tileScreenY } from './projection.ts'

/**
 * Draw order of the map volumes, as Commandos.exe computes it when it loads the VOL
 * (docs/motor/orden-dibujado.md).
 *
 * Every POLY is a volume: a footprint on the ground (a polygon of its POINTs, or a circle of its
 * radius) extruded from `cz` up to `cz + height`. `compareVolumes` says which of two volumes goes
 * first; only pairs whose screen rectangles overlap are compared. The order is a topological sort
 * that always takes the volume with the fewest pending volumes behind it (file order breaks ties).
 * The comparison is not antisymmetric for every pair, so there can be cycles: the sort breaks them
 * wherever they fall, as the game does.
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
export type SortablePoly = Pick<VolPoly, 'name' | 'cx' | 'cy' | 'height' | 'points' | 'radius'> &
  Partial<Pick<VolPoly, 'cz' | 'kind' | 'endHeight'>> & {
    tiles: readonly SortRect[]
  }

export interface SortStats {
  /** Pairs with a draw order (screen rectangles overlap and the comparison is not 0). */
  constrainedPairs: number
  /** Times the sort took a volume with volumes still pending behind it (a cycle). */
  brokenCycles: number
}

/** The ground polygon, drawn before everything else. */
export function isGroundPoly(poly: { name: string }): boolean {
  return poly.name === 'BASE'
}

/** What the comparison needs from a volume, precomputed (FUN_0062df90, FUN_0062d960). */
export interface Volume {
  /** Polygon footprint (2 or more vertices); otherwise a circle. */
  polygon: boolean
  /** Centre: (cx, cy) plus the centre of the vertices' bounding box. */
  x: number
  y: number
  /** RADIO for circles; for polygons, the farthest vertex from the centre. */
  radius: number
  bottom: number
  top: number
  /** World vertices. */
  points: [number, number][]
  /** Edge lines a·x + b·y + c, with (a, b) the outward normal for clockwise (on screen) vertices. */
  lines: [number, number, number][]
  /** The tiles' rectangle as the game keeps it, with TILE y = -1 as is (FUN_00618a30). */
  bounds: Rect
}

const f32 = Math.fround

export function toVolume(poly: SortablePoly): Volume {
  const n = poly.points.length
  const bottom = poly.cz ?? 0
  // A ramp with a negative end height lowers the top (clamped to the base).
  const rampEnd =
    poly.kind === 'POLYRAMPA' && n > 1 ? Math.max(poly.endHeight ?? 0, -poly.height) : 0
  const volume: Volume = {
    polygon: n > 1,
    x: poly.cx,
    y: poly.cy,
    radius: poly.radius ?? 0,
    bottom,
    top: bottom + poly.height + Math.min(rampEnd, 0),
    points: [],
    lines: [],
    bounds: screenBounds(poly, { raw: true }),
  }
  if (n === 0) return volume

  const xs = poly.points.map(([x]) => x)
  const ys = poly.points.map(([, y]) => y)
  const mx = f32((Math.min(...xs) + Math.max(...xs)) * 0.5)
  const my = f32((Math.min(...ys) + Math.max(...ys)) * 0.5)
  volume.x += mx
  volume.y += my
  volume.radius = 0
  for (let i = 0; i < n; i++) {
    const [x0, y0] = poly.points[i]!
    const [x1, y1] = poly.points[(i + 1) % n]!
    const length = Math.hypot(x1 - x0, y1 - y0)
    const a = f32((y1 - y0) / length)
    const b = f32(-(x1 - x0) / length)
    const wx = poly.cx + x0
    const wy = poly.cy + y0
    volume.points.push([wx, wy])
    volume.lines.push([a, b, f32(-(a * wx + b * wy))])
    volume.radius = Math.max(volume.radius, f32(Math.hypot(x0 - mx, y0 - my)))
  }
  return volume
}

/**
 * 1 if `a` is drawn before (behind) `b`, -1 if after, 0 if there is no constraint
 * (FUN_0062df50). Does not look at the screen rectangles.
 */
export function compareVolumes(a: Volume, b: Volume): -1 | 0 | 1 {
  if (!a.polygon) return b.polygon ? negate(comparePolygon(b, a, false)) : compareCircles(a, b)
  return comparePolygon(a, b, false)
}

const negate = (order: -1 | 0 | 1): -1 | 0 | 1 => (order === 0 ? 0 : order === 1 ? -1 : 1)
const facing = (b: number): -1 | 1 => (b >= 0 ? 1 : -1)

/** Two circles (FUN_0062d510): height, then the centre further south, then the smaller radius. */
function compareCircles(a: Volume, b: Volume): -1 | 1 {
  if (a.top <= b.bottom) return 1
  if (a.bottom >= b.top) return -1
  const dy = b.y - a.y
  if (dy === 0) return a.radius < b.radius ? 1 : -1
  return dy > 0 ? 1 : -1
}

/**
 * Polygon `p` against `q` (FUN_0062d610). `q` goes in front if an edge of `p` facing south leaves
 * it entirely outside, behind if the edge faces north; edges that disagree, or a height order that
 * contradicts them, give 0. Without such an edge: height, then containment (the larger volume
 * holding the other's centre goes after), the same test from `q`'s edges, and last which side of
 * `p`'s edges `q`'s centre lies on.
 */
function comparePolygon(p: Volume, q: Volume, nested: boolean): -1 | 0 | 1 {
  let side: -1 | 0 | 1 = 0
  let centreInside = true
  let consistent = true
  let order: -1 | 0 | 1 = 0
  for (const [a, b, c] of p.lines) {
    const distance = a * q.x + b * q.y + c
    // Once an edge facing north has the centre outside, the side stays north.
    if (side !== -1 && distance > 0) {
      centreInside = false
      side = facing(b)
    }
    if (!consistent) continue
    // Written with `!(… > …)` so that a NaN edge (repeated vertex) never separates, as on the x87.
    if (!(distance > q.radius)) {
      if (!(distance > -q.radius) || !q.polygon) continue
      if (q.points.some(([x, y]) => a * x + b * y + c < 0)) continue
    }
    const edgeOrder = facing(b)
    if (order !== 0 && edgeOrder !== order) {
      order = 0
      consistent = false
    } else {
      order = edgeOrder
    }
  }

  const vertical = q.bottom > p.top ? 1 : p.bottom > q.top ? -1 : 0
  if (vertical !== 0) centreInside = false

  if (order !== 0) return vertical !== 0 && vertical !== order ? 0 : order
  if ((nested || !q.polygon) && vertical !== 0) return vertical
  if (centreInside) return q.radius < p.radius ? -1 : 1
  if (nested) return 0
  if (q.polygon) order = negate(comparePolygon(q, p, true))
  return order !== 0 ? order : side
}

/** `compareVolumes`, but 0 when the screen rectangles do not overlap (FUN_00628710). */
export function compareOnScreen(a: Volume, b: Volume): -1 | 0 | 1 {
  return rectsOverlap(a.bounds, b.bounds) ? compareVolumes(a, b) : 0
}

/** The sort of FUN_00623020, over the items in the given (file) order. */
export function sortPolysWithStats<T extends SortablePoly>(
  polys: readonly T[],
): { order: T[]; stats: SortStats } {
  const n = polys.length
  const volumes = polys.map(toVolume)
  // behind[i] = the volumes that must be drawn before i.
  const behind: number[][] = polys.map(() => [])
  let constrainedPairs = 0
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue
      const order = compareOnScreen(volumes[j]!, volumes[i]!)
      if (order === 1) behind[i]!.push(j)
      if (order !== 0 && i < j) constrainedPairs++
    }
  }

  const pending = behind.map((list) => list.length)
  const drawnAfter: number[][] = polys.map(() => [])
  behind.forEach((list, i) => list.forEach((j) => drawnAfter[j]!.push(i)))
  const done = Array.from({ length: n }, () => false)
  const order: T[] = []
  let brokenCycles = 0
  for (let k = 0; k < n; k++) {
    let next = -1
    for (let i = 0; i < n; i++) {
      if (!done[i] && (next < 0 || pending[i]! < pending[next]!)) next = i
    }
    if (pending[next]! > 0) brokenCycles++
    done[next] = true
    order.push(polys[next]!)
    for (const i of drawnAfter[next]!) pending[i]!--
  }
  return { order, stats: { constrainedPairs, brokenCycles } }
}

/**
 * Inserts `extra` volumes into an existing draw order without moving its items: each one goes
 * right after the last item it overlaps that must be drawn before it. Used for the mission
 * entities, which the game sorts separately from the map (how exactly is still open).
 */
export function insertVolumes<T extends SortablePoly>(
  order: readonly T[],
  extra: readonly T[],
): T[] {
  const result = [...order]
  const volumes = result.map(toVolume)
  for (const item of extra) {
    const volume = toVolume(item)
    let at = 0
    volumes.forEach((other, i) => {
      if (compareOnScreen(other, volume) === 1) at = i + 1
    })
    result.splice(at, 0, item)
    volumes.splice(at, 0, volume)
  }
  return result
}

export type Rect = { x0: number; y0: number; x1: number; y1: number } | null

/**
 * Screen rectangle covered by all the poly's tiles (hidden ones too, as the game does). By default
 * where they are drawn; `raw` keeps TILE y = -1 as the game's sort filter does.
 */
export function screenBounds(poly: SortablePoly, { raw = false } = {}): Rect {
  if (poly.tiles.length === 0) return null
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const t of poly.tiles) {
    const top = raw ? t.y : tileScreenY(t.y)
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

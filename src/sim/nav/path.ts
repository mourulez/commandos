// Route between two points over the walkable sectors, as the game's route search
// (FUN_0048d1c0): an A* over sectors (FUN_0048b2d0), then one route point per crossed edge from
// a funnel through those edges narrowed by their clearances (FUN_0048c8b0 → FUN_0048c0b0). An
// order into a sector where it cannot end is first moved to a nearby one (FUN_00570ea0).
// See docs/motor/navegacion.md.

import {
  closestOnSegment,
  containsPoint,
  inwardNormal,
  locate,
  sectorZ,
  type NavMesh,
  type NavSector,
  type Point,
  type Portal,
} from './navMesh'

export interface Route {
  /**
   * The route points after the start: one per crossed edge and the destination last. Each edge's
   * point is a corner of the funnel on it, or where the funnel path crosses it, one unit into
   * the next sector (FUN_0048c0b0, FUN_0048bec0).
   */
  points: Point[]
  /** Sectors crossed, start and end included. */
  sectors: number[]
  /** The destination actually reached (the last point). */
  goal: Point
  /** False when the order pointed into a sector where it cannot end and was moved. */
  exact: boolean
}

/**
 * Route from `start` (inside the walkable sector `startSector`) to `target`, or null when there
 * is none: the target is off the sectors, or its sector cannot be reached through route portals.
 * A target in a sector where an order cannot end is moved first (`correctDestination`). The
 * obstacles off the SEC (CHOQ) are not seen here, as in the game: they are dealt with while
 * walking.
 */
export function findPath(
  mesh: NavMesh,
  start: Point,
  startSector: number,
  target: Point,
  targetSector?: number,
): Route | null {
  const from = mesh.sectors[startSector]
  if (!from?.walkable) return null

  let goal = target
  let goalSector =
    targetSector ?? locate(mesh, target[0], target[1], sectorZ(from, start[0], start[1]))
  if (goalSector < 0) return null
  let exact = true
  if (!mesh.sectors[goalSector]!.target) {
    const moved = correctDestination(mesh, goalSector, target, start)
    if (!moved) return null
    goal = moved.point
    goalSector = moved.sector
    exact = false
  }

  const sectors = aStar(mesh, start, startSector, goal, goalSector)
  if (!sectors) return null
  return { points: routeThrough(mesh, start, sectors, goal), sectors, goal, exact }
}

/** How far the corrected destination is pushed into its sector, at most (FUN_00570ea0). */
const PUSH_IN = 8
/** Below this the push gives up and the point stays on the edge. */
const PUSH_MIN = 0.125
/** Distance kept from the ends of the edge the destination is moved to. */
const EDGE_END_MARGIN = 4

/**
 * FUN_00570ea0, for the mesh's walker: moves a destination in `sectorIndex`, a sector where an order
 * cannot end (`NavSector.target`), to a point where it can. Null if there is none.
 *
 * 1. The nearest point to the target on an edge of its sector whose neighbour is a target
 *    sector (FUN_00570db0, closest point of the segment); the first edge wins a tie.
 * 2. With none, from the target towards the character (`unit`): the first edge, in edge order,
 *    that passes the test leads to the next sector, and so on until a target sector. The test is
 *    the game's own and not a true intersection of the line with the edge: with e the edge and d
 *    the direction, den = ex·dx − ey·dy, and the two parameters use the same mixed products.
 * 3. The point slides along the edge to stay 4 from its ends (to the middle if the edge is
 *    shorter than 8), then is pushed 8 into the new sector against the edge's inward normal,
 *    halving the push until the point is inside (none below 0.125).
 */
export function correctDestination(
  mesh: NavMesh,
  sectorIndex: number,
  target: Point,
  unit: Point,
): { point: Point; sector: number } | null {
  const [tx, ty] = target
  let sector = mesh.sectors[sectorIndex]!
  let found = -1
  let edge: { sector: NavSector; index: number } | null = null
  let point: Point = [0, 0]

  let best = 1e8
  const start = sector
  start.neighbours.forEach((to, e) => {
    if (to < 0 || !mesh.sectors[to]!.target) return
    const a = start.points[e]!
    const b = start.points[(e + 1) % start.points.length]!
    if (a[0] === b[0] && a[1] === b[1]) return
    const c = closestOnSegment(target, a, b)
    const d = (c[0] - tx) ** 2 + (c[1] - ty) ** 2
    if (d < best) {
      best = d
      found = to
      edge = { sector: start, index: e }
      point = c
    }
  })

  if (found < 0) {
    const dx = unit[0] - tx
    const dy = unit[1] - ty
    let reached = 0
    // The parameter along the direction only grows, so this ends; the guard is ours.
    for (let guard = 0; found < 0 && guard <= mesh.sectors.length; guard++) {
      let hit = -1
      const n = sector.points.length
      for (let e = 0; e < n && hit < 0; e++) {
        if (sector.neighbours[e]! < 0) continue
        const [px, py] = sector.points[e]!
        const [qx, qy] = sector.points[(e + 1) % n]!
        const ex = qx - px
        const ey = qy - py
        let den = ex * dx - ey * dy
        let sign = 1
        if (den < 0) {
          den = -den
          sign = -1
        }
        if (!(den > 0)) continue
        const u = sign * ((tx - px) * dx + (py - ty) * dy)
        const t = sign * ((px - tx) * ex + (ty - py) * ey)
        if (den * reached < t && t <= den && u >= 0 && u <= den) {
          reached = t / den
          point = [px + (u / den) * ex, py + (u / den) * ey]
          edge = { sector, index: e }
          hit = e
        }
      }
      if (hit < 0) return null
      const next = mesh.sectors[sector.neighbours[hit]!]!
      if (next.target) found = next.index
      else sector = next
    }
    if (found < 0) return null
  }

  const { sector: es, index: e } = edge!
  const [nx, ny] = inwardNormal(es, e)
  const [px, py] = es.points[e]!
  const [qx, qy] = es.points[(e + 1) % es.points.length]!
  // Position along the edge from p, and the edge's length, along the tangent (ny, −nx).
  const along = (point[0] - px) * ny - (point[1] - py) * nx
  const len = (qx - px) * ny - (qy - py) * nx
  const short = len < 2 * EDGE_END_MARGIN
  let kept: number
  if (along >= EDGE_END_MARGIN) {
    kept = along <= len - EDGE_END_MARGIN ? along : short ? len * 0.5 : len - EDGE_END_MARGIN
  } else {
    kept = short ? len * 0.5 : EDGE_END_MARGIN
  }
  if (kept !== along) point = [point[0] + ny * (kept - along), point[1] - nx * (kept - along)]

  // Into the new sector: against the normal, which points into the old one.
  const into = mesh.sectors[found]!
  let push = PUSH_IN
  while (!containsPoint(into.points, point[0] - nx * push, point[1] - ny * push)) {
    push *= 0.5
    if (push < PUSH_MIN) {
      push = 0
      break
    }
  }
  return { point: [point[0] - nx * push, point[1] - ny * push], sector: found }
}

/** One crossed edge of a route: the sector it leaves and the portal it leaves through. */
interface Crossing {
  sector: NavSector
  portal: Portal
}

/**
 * The route points from `start` to `goal` through a chain of sectors (consecutive ones share an
 * edge): one per edge and the goal. Also used to take the route up again from the sector the
 * character is in.
 */
export function routeThrough(
  mesh: NavMesh,
  start: Point,
  sectors: readonly number[],
  goal: Point,
): Point[] {
  const crossings: Crossing[] = []
  for (let i = 0; i + 1 < sectors.length; i++) {
    const sector = mesh.sectors[sectors[i]!]!
    const list = sector.portals.filter((p) => p.to === sectors[i + 1])
    crossings.push({ sector, portal: list.find((p) => p.route) ?? list[0]! })
  }
  return funnel(start, goal, crossings)
}

/** Ends of a portal after narrowing, and their middle (FUN_0048bd50). */
interface Narrowed {
  p: Point
  q: Point
  middle: Point
}

/**
 * FUN_0048bd50: the edge shortened at each end by that end's clearance (both to 0.49 of its
 * length when it is 1 or shorter).
 */
function narrow({ p, q, pClearance, qClearance }: Portal): Narrowed {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1])
  const a = len <= 1 ? 0.49 : pClearance / len
  const b = len <= 1 ? 0.49 : qClearance / len
  const np: Point = [p[0] * (1 - a) + q[0] * a, p[1] * (1 - a) + q[1] * a]
  const nq: Point = [q[0] * (1 - b) + p[0] * b, q[1] * (1 - b) + p[1] * b]
  return { p: np, q: nq, middle: [(np[0] + nq[0]) * 0.5, (np[1] + nq[1]) * 0.5] }
}

const DEGREES = 57.29577951308232

/** Angle of b seen from a, in degrees (atan2 of dy, dx). */
function angle(a: Point, b: Point): number {
  return Math.atan2(b[1] - a[1], b[0] - a[0]) * DEGREES
}

/** Into [−180, 180): FUN_004e5750 brings it into [0, 360), then 180 or more loses 360. */
function wrap(a: number): number {
  let r = a % 360
  if (r < 0) r += 360
  return r >= 180 ? r - 360 : r
}

/**
 * The game's cone (FUN_0062b5b0): the angles from `apex` to the two ends of a portal and the
 * opening from the first to the second, not negative while the cone is open.
 */
interface Cone {
  apex: Point
  from: number
  to: number
  width: number
}

function cone(apex: Point, p: Point, q: Point): Cone {
  const from = angle(apex, p)
  const to = angle(apex, q)
  return { apex, from, to, width: wrap(to - from) }
}

/**
 * FUN_0062b560 → FUN_0062b360: where a point is with respect to the cone. 0 inside (sides
 * included), 1 past the `to` side, −1 past the `from` side (and always if the cone is closed);
 * past both, the nearer one.
 */
function side(c: Cone, point: Point): number {
  if (c.width < 0) return -1
  const a = angle(c.apex, point)
  const pastFrom = wrap(a - c.from)
  const pastTo = wrap(c.to - a)
  if (pastFrom < 0) return pastTo >= 0 || pastTo <= pastFrom ? -1 : 1
  return pastTo >= 0 ? 0 : 1
}

/**
 * FUN_0062b450: narrows `c` to its part inside `next`. 0 while it stays open; when it closes,
 * 1 if its `from` side moved last and −1 if its `to` side did. A closed `c`, or a `next` with a
 * negative opening, never gives 0.
 */
function tighten(c: Cone, next: Cone): number {
  if (c.width < 0) return -1
  let moved = -1
  if (next.width >= 0) {
    const toInside = wrap(c.to - next.to)
    const fromInside = wrap(next.from - c.from)
    if (fromInside > 0) {
      moved = 1
      c.from = next.from
    }
    if (toInside > 0) {
      moved = -1
      c.to = next.to
    }
    c.width = wrap(c.to - c.from)
    return c.width >= 0 ? 0 : moved
  }
  if (wrap(next.to - c.from) > 0) moved = 1
  if (wrap(c.to - next.from) > 0) moved = -1
  c.from = next.from
  c.to = next.to
  c.width = wrap(c.to - c.from)
  return moved
}

/**
 * FUN_0048bec0: where the line a → b meets the whole edge of a crossing, or the middle of the
 * edge when they are close to parallel (|d × e| < 0.1); then one unit into the next sector, by
 * taking away the edge's inward normal.
 */
function crossingPoint({ sector, portal }: Crossing, a: Point, b: Point): Point {
  const { p, q } = portal
  const ex = q[0] - p[0]
  const ey = q[1] - p[1]
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const den = dx * ey - dy * ex
  let x: number
  let y: number
  if (Math.abs(den) < 0.1) {
    x = p[0] * 0.5 + q[0] * 0.5
    y = p[1] * 0.5 + q[1] * 0.5
  } else {
    const t = ((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / den
    x = a[0] + t * dx
    y = a[1] + t * dy
  }
  const [nx, ny] = inwardNormal(sector, portal.edge)
  return [x - nx, y - ny]
}

/**
 * FUN_0048c0b0: the route points, one per crossing and then the goal, from the game's funnel.
 * Point k (1 ≤ k ≤ n) belongs to crossing k − 1; point 0 is the start.
 *
 * From the apex (the start, then each corner) a cone opens over the narrowed ends of the next
 * crossing, and the following crossings tighten it. An end that stays inside the cone becomes
 * the candidate corner on its side. The cone closes (`tighten` ≠ 0) when a crossing falls
 * outside it: the corner is the candidate on the other side, 1 → `q`, −1 → `p`. An opening of
 * exactly 0 takes `p` when the way through it (apex → p → middle of that crossing) is not
 * shorter than through `q`, and `q` otherwise. After the last crossing the goal decides: inside
 * the cone the rest is straight, outside it the candidate on its side is the corner. The
 * crossings between the apex and the corner get the point where the straight line crosses them;
 * the corner's own crossing gets the corner, without the shift.
 */
function funnel(start: Point, goal: Point, crossings: readonly Crossing[]): Point[] {
  const ends = crossings.map((c) => narrow(c.portal))
  const last = crossings.length + 1
  const points: Point[] = [start, ...ends.map((e) => e.middle), goal]
  const through = (a: Point, b: Point, c: Point) =>
    Math.hypot(a[0] - b[0], a[1] - b[1]) + Math.hypot(c[0] - b[0], c[1] - b[1])
  let apex = start
  let i = 1
  while (i < last) {
    const from = apex
    const first = ends[i - 1]!
    const c = cone(from, first.p, first.q)
    let pIndex = i
    let qIndex = i
    let p = first.p
    let q = first.q
    let k = -1
    let corner = goal
    for (let j = i + 1; j < last && k < 0; j++) {
      const e = ends[j - 1]!
      const closed = tighten(c, cone(from, e.p, e.q))
      if (closed !== 0) {
        ;[k, corner] = closed > 0 ? [qIndex, q] : [pIndex, p]
      } else if (c.width <= 0) {
        const takeP = through(from, p, e.middle) >= through(from, q, e.middle)
        ;[k, corner] = takeP ? [pIndex, p] : [qIndex, q]
      } else {
        if (side(c, e.q) === 0) {
          qIndex = j
          q = e.q
        }
        if (side(c, e.p) === 0) {
          pIndex = j
          p = e.p
        }
      }
    }
    if (k < 0) {
      const s = side(c, goal)
      ;[k, corner] = s === 0 ? [last, goal] : s > 0 ? [qIndex, q] : [pIndex, p]
    }
    for (let m = i; m < k; m++) points[m] = crossingPoint(crossings[m - 1]!, from, corner)
    if (k >= last) break
    points[k] = corner
    apex = corner
    i = k + 1
  }
  return points.slice(1)
}

interface SearchNode {
  sector: number
  g: number
  h: number
  parent: SearchNode | null
  /** The edge it was entered through. */
  entry: Portal | null
}

/**
 * FUN_0048b2d0: A* over sectors through route portals (crossable and wide enough), in each
 * sector's edge order. The cost of a step is the distance between the middles of the edge a
 * sector was entered through (or the start) and the edge it leaves through, times the sector's
 * cost factor (1.0 as loaded, `sector+0x1c`); the estimate, the distance from the sector's
 * centre to the goal. The open list is kept sorted by g + h, a new node after the ones with the
 * same value (FUN_0048a710); a better way to a known node only updates it in place. The search
 * stops as soon as the goal's sector comes up as a neighbour.
 */
function aStar(
  mesh: NavMesh,
  start: Point,
  startSector: number,
  goal: Point,
  goalSector: number,
): number[] | null {
  if (startSector === goalSector) return [startSector]
  const nodes = new Map<number, SearchNode>()
  const open: SearchNode[] = []
  const insert = (n: SearchNode) => {
    let i = 0
    while (i < open.length && open[i]!.g + open[i]!.h <= n.g + n.h) i++
    open.splice(i, 0, n)
  }
  const root: SearchNode = {
    sector: startSector,
    g: 0,
    h: dist(mesh.sectors[startSector]!.centroid, goal),
    parent: null,
    entry: null,
  }
  nodes.set(startSector, root)
  insert(root)
  while (open.length > 0) {
    const current = open.shift()!
    const from = current.entry ? middle(current.entry) : start
    for (const portal of mesh.sectors[current.sector]!.portals) {
      if (!portal.route) continue
      const g = current.g + dist(from, middle(portal))
      const h = dist(mesh.sectors[portal.to]!.centroid, goal)
      if (portal.to === goalSector) {
        const chain = [goalSector]
        for (let n: SearchNode | null = current; n; n = n.parent) chain.push(n.sector)
        return chain.reverse()
      }
      const known = nodes.get(portal.to)
      if (!known) {
        const node = { sector: portal.to, g, h, parent: current, entry: portal }
        nodes.set(portal.to, node)
        insert(node)
      } else if (g < known.g) {
        known.g = g
        known.h = h
        known.parent = current
        known.entry = portal
      }
    }
  }
  return null
}

function middle(portal: Portal): Point {
  return [(portal.p[0] + portal.q[0]) / 2, (portal.p[1] + portal.q[1]) / 2]
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

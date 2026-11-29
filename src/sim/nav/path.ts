// Route between two points over the walkable sectors: A* on the sector graph, then the funnel
// algorithm (string pulling) through the shared edges. Our own implementation, not the game's:
// see docs/motor/navegacion.md for the differences.

import {
  cross,
  locate,
  nearestWalkablePoint,
  sectorZ,
  type NavMesh,
  type Point,
  type Portal,
} from './navMesh'
import type { Body, ObstacleField } from './obstacles'

export interface PathOptions {
  /**
   * Distance kept from wall corners, in world units. ASSUMPTION: about a character's collision
   * radius (10 for the commando) minus a little, so the route does not graze rocks and houses.
   */
  clearance?: number
  /** Cost factor of crossing water: it is walked at half speed. */
  waterCost?: number
  /**
   * Obstacles off the SEC (CHOQ) and the character's cylinder. The A* does not see them, as in
   * the game: the route goes around them afterwards (docs/motor/obstaculos-choq.md).
   */
  obstacles?: ObstacleField
  body?: Body
}

export interface Route {
  /** Waypoints after the start, the last one being the destination actually reached. */
  points: Point[]
  /** Sectors crossed, start and end included. */
  sectors: number[]
  /** False when the requested point could not be reached and the route goes to the nearest one. */
  exact: boolean
}

export const DEFAULT_CLEARANCE = 8

/**
 * Route from `start` (inside the walkable sector `startSector`) to `target`. A target off the
 * walkable area, or unreachable from the start, is replaced by the nearest reachable point.
 * Null if the start is not walkable.
 */
export function findPath(
  mesh: NavMesh,
  start: Point,
  startSector: number,
  target: Point,
  { clearance = DEFAULT_CLEARANCE, waterCost = 2, obstacles, body }: PathOptions = {},
): Route | null {
  const from = mesh.sectors[startSector]
  if (!from?.walkable) return null

  const z = sectorZ(from, start[0], start[1])
  let goal = target
  let goalSector = locate(mesh, target[0], target[1], z)
  let exact = true
  if (goalSector < 0 || mesh.sectors[goalSector]!.component !== from.component) {
    const near = nearestWalkablePoint(mesh, target[0], target[1], from.component)
    if (!near) return null
    goal = near.point
    goalSector = near.sector
    exact = false
  }
  // A destination on an obstacle: just outside it, if that is still in reach.
  if (obstacles && body) {
    const cleared = obstacles.clearPoint(goal, body, z)
    const sector = cleared === goal ? -1 : locate(mesh, cleared[0], cleared[1], z)
    if (sector >= 0 && mesh.sectors[sector]!.component === from.component) {
      goal = cleared
      goalSector = sector
      exact = false
    }
  }

  const sectors = aStar(mesh, start, startSector, goal, goalSector, waterCost)
  if (!sectors) return null
  const portals: { left: Point; right: Point }[] = []
  for (let i = 0; i + 1 < sectors.length; i++) {
    const portal = mesh.sectors[sectors[i]!]!.portals.find((p) => p.to === sectors[i + 1])!
    portals.push(narrow(portal, clearance))
  }
  let points = funnel(start, goal, portals)
  if (obstacles && body) points = obstacles.avoid(start, points, body, z)
  return { points, sectors, exact }
}

/** A shared edge shortened at the ends that touch a wall, by up to half its length. */
function narrow(portal: Portal, clearance: number): { left: Point; right: Point } {
  const { left, right } = portal
  const len = Math.hypot(right[0] - left[0], right[1] - left[1])
  if (len === 0) return { left, right }
  const ux = (right[0] - left[0]) / len
  const uy = (right[1] - left[1]) / len
  const both = portal.leftWall && portal.rightWall
  const cut = Math.min(clearance, both ? len / 2 : len)
  return {
    left: portal.leftWall ? [left[0] + ux * cut, left[1] + uy * cut] : left,
    right: portal.rightWall ? [right[0] - ux * cut, right[1] - uy * cut] : right,
  }
}

/**
 * A* over sectors. A sector is reached at the middle of the edge it was entered through, and the
 * cost is the distance between those points (times `waterCost` inside water).
 */
function aStar(
  mesh: NavMesh,
  start: Point,
  startSector: number,
  goal: Point,
  goalSector: number,
  waterCost: number,
): number[] | null {
  const n = mesh.sectors.length
  const g = new Float64Array(n).fill(Infinity)
  const f = new Float64Array(n).fill(Infinity)
  const parent = new Int32Array(n).fill(-1)
  const entry: (Point | undefined)[] = []
  const closed = new Uint8Array(n)
  const open = new Set<number>([startSector])
  g[startSector] = 0
  f[startSector] = dist(start, goal)
  entry[startSector] = start

  while (open.size > 0) {
    let current = -1
    for (const i of open) if (current < 0 || f[i]! < f[current]!) current = i
    if (current === goalSector) break
    open.delete(current)
    closed[current] = 1
    const sector = mesh.sectors[current]!
    const here = entry[current]!
    const factor = sector.water ? waterCost : 1
    for (const portal of sector.portals) {
      if (closed[portal.to]) continue
      const mid: Point = [
        (portal.left[0] + portal.right[0]) / 2,
        (portal.left[1] + portal.right[1]) / 2,
      ]
      const point = portal.to === goalSector ? goal : mid
      const cost = g[current]! + dist(here, mid) * factor + (point === goal ? dist(mid, goal) : 0)
      if (cost >= g[portal.to]!) continue
      g[portal.to] = cost
      f[portal.to] = cost + dist(point, goal)
      parent[portal.to] = current
      entry[portal.to] = mid
      open.add(portal.to)
    }
  }
  if (parent[goalSector]! < 0 && goalSector !== startSector) return null
  const chain: number[] = []
  for (let s = goalSector; s >= 0; s = parent[s]!) chain.push(s)
  return chain.reverse()
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

function same(a: Point, b: Point): boolean {
  return Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9
}

/**
 * Funnel algorithm (string pulling) through `portals`, each with its endpoints as seen walking
 * from the start. Returns the corners of the shortest path after `start`, ending at `end`.
 */
export function funnel(
  start: Point,
  end: Point,
  portals: readonly { left: Point; right: Point }[],
): Point[] {
  const all = [{ left: start, right: start }, ...portals, { left: end, right: end }]
  const path: Point[] = []
  let apex = start
  let left = start
  let right = start
  let apexIndex = 0
  let leftIndex = 0
  let rightIndex = 0
  for (let i = 1; i < all.length; i++) {
    const { left: l, right: r } = all[i]!
    // Right side: `r` tightens the funnel if it is left of (or on) the current right edge.
    if (cross(apex, right, r) >= 0) {
      if (same(apex, right) || cross(apex, left, r) < 0) {
        right = r
        rightIndex = i
      } else {
        // It crosses the left edge: the left corner is on the path.
        if (!same(left, path[path.length - 1] ?? start)) path.push(left)
        apex = left
        apexIndex = leftIndex
        left = right = apex
        leftIndex = rightIndex = apexIndex
        i = apexIndex
        continue
      }
    }
    // Left side, the mirror image.
    if (cross(apex, left, l) <= 0) {
      if (same(apex, left) || cross(apex, right, l) > 0) {
        left = l
        leftIndex = i
      } else {
        if (!same(right, path[path.length - 1] ?? start)) path.push(right)
        apex = right
        apexIndex = rightIndex
        left = right = apex
        leftIndex = rightIndex = apexIndex
        i = apexIndex
        continue
      }
    }
  }
  // Always ends at `end`, also when it is the start: the caller reads the destination there.
  if (path.length === 0 || !same(end, path[path.length - 1]!)) path.push(end)
  return path
}

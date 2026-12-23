// The route follower: the walk along an A* route, its local searches round the obstacles, and the
// "ir a" to an element that moves.

import { ARRIVAL_TICKS, ARRIVED_DISTANCE, GOTO_REACH, WATER_SPEED_FACTOR } from '../../constants'
import { backToPathSectors, seekBackToPath, seekToPoint } from '../../nav/gridSeek'
import { containsPoint, type Point, sectorZ } from '../../nav/navMesh'
import { type Obstacle, ObstacleField } from '../../nav/obstacles'
import { findPath } from '../../nav/path'
import type { Body } from '../../objects'
import { gotoClaim, say } from '../actions'
import { degrees, wrap180 } from '../angles'
import { inContacts, inPhysics } from '../bodies'
import { meshOf, slowedByWater } from '../ground'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { vehicleBodies } from '../vehicles/hulls'
import { seekGoto } from './gotoMotor'
import { baseSpeed, dropGoto, endOrder, freshFollower, motorFailed, type MotorStep } from './motor'

/**
 * A route to the point for the unit, as a walking order gives it. Without a route, or with the
 * goal already under its feet, the order ends. The goal's sector is the one the point lies in,
 * unless `sector` gives it (FUN_0048d910 takes it as an argument). Returns whether there is one.
 */
export function walkTo(
  w: Sim,
  u: Unit,
  x: number,
  y: number,
  run: boolean,
  speed?: number,
  sector?: number,
): boolean {
  dropGoto(u)
  const route = findPath(meshOf(w, u), [u.x, u.y], u.sector, [x, y], sector)
  // Without a route the game has already emptied the follower (FUN_0048d1c0): the previous
  // order is gone too.
  if (!route || Math.hypot(route.goal[0] - u.x, route.goal[1] - u.y) < ARRIVED_DISTANCE) {
    endOrder(u)
    return route !== null
  }
  u.route = route
  u.destination = [route.goal[0], route.goal[1]]
  u.path = route.points.map((p) => [p[0], p[1]] as Point)
  u.routeIndex = 0
  u.leg = -1
  u.grid = null
  u.follower = freshFollower()
  // The game only takes the run flag when the character is not crouched (FUN_0041e7d0).
  u.running = run && !u.crouched
  u.orderSpeed = speed ?? null
  return true
}

/**
 * A commando walks to the point with its auGoto, saying MV, as a tap on the map sends it
 * (`apply`). Nothing if a higher action has the motor.
 */
export function walkOrder(w: Sim, u: Unit, x: number, y: number): void {
  if (u.arbiter && !u.arbiter.claim(gotoClaim(u))) {
    u.arbiter.release(gotoClaim(u))
    return
  }
  say(w, u, 'MV')
  walkTo(w, u, x, y, false)
}

/**
 * The "ir a un elemento" of the walking actions, every tick (FUN_0041e4e0 → FUN_0041e240): the
 * destination is where the element is now. In its sector, straight to it (`+0x40` = 0); with a
 * route to its sector, the route's end moves with it; once it has changed sector (`+0xa0`, its
 * sector when the route was asked for), a new route to it, to that sector of its own and not to
 * the one its point is found in (FUN_0048d910): on the edge between two sectors they can differ.
 */
export function chase(w: Sim, u: Unit, s: Unit): void {
  const goal: Point = [s.x, s.y]
  if (u.sector >= 0 && u.sector === s.sector) {
    dropGoto(u)
    u.route = null
    u.path = [goal]
    u.destination = goal
    u.leg = -1
    u.grid = null
    u.running = false
    u.orderSpeed = null
    return
  }
  const route = u.route
  if (!route || u.path.length === 0 || route.sectors[route.sectors.length - 1] !== s.sector) {
    walkTo(w, u, s.x, s.y, false, undefined, s.sector >= 0 ? s.sector : undefined)
    return
  }
  u.route = { ...route, points: [...route.points.slice(0, -1), goal], goal }
  u.destination = goal
  if (!u.grid && u.routeIndex >= route.sectors.length - 1) u.path = [goal]
}

/**
 * One tick of an order: the route follower gives the motor its point (FUN_0048e790), and the
 * motor drives to it. A point of the route between two sectors is driven to in sub-state 3
 * (`seekSector`): it counts as reached as soon as the unit is in the next sector. The
 * destination and the cells of a local search are driven to in sub-state 2 (`seekPoint`): the
 * unit has to come within 1 of them. What the motor asks goes in `motor`; the simulator moves
 * the unit (`walkerStep`).
 */
export function walk(w: Sim, u: Unit, motor: MotorStep): void {
  if (u.goto.pending) {
    seekGoto(w, u, motor)
    return
  }
  if (!u.grid && u.route && !follow(w, u)) return
  if (u.path.length === 0) return
  const [px, py] = u.path[0]!
  // The follower ends an order once the unit has been on the point it was given for more than
  // 8 ticks, counted over the whole route or local search (`[5]`, reset only by a new route or
  // search).
  if ((px - u.x) ** 2 + (py - u.y) ** 2 < 0.0001 && ++u.follower.onTarget > 8) {
    endOrder(u)
    return
  }
  const crossing = !u.grid && u.route !== null && u.routeIndex < u.route.sectors.length - 1
  if (crossing) seekSector(w, u, motor)
  else seekPoint(w, u, motor)
}

/**
 * The route follower's point for this tick (FUN_0048daa0). From the last sector, the
 * destination (motor method 21). Otherwise the crossing into the next sector of the route
 * (motor method 22, FUN_00443d70): the motor takes it only if the unit's sector has an edge into
 * that next sector, and it then heads for the point as seen from where the unit is. If not,
 * the follower looks for the unit's sector further on in the route and takes the crossing out
 * of it; failing that, on the first leg it searches a new route from where the unit is
 * (FUN_0048d1c0), and otherwise the order ends (FUN_0048d750).
 */
function follow(w: Sim, u: Unit, recover = true): boolean {
  const route = u.route!
  const n = route.sectors.length
  const r = u.routeIndex
  if (r >= n - 1) {
    u.path = [route.goal]
    return true
  }
  // The motor already has this point: method 22 leaves it as it is.
  if (u.leg === r) return true
  const next = route.sectors[r + 1]!
  if (u.sector >= 0 && meshOf(w, u).sectors[u.sector]!.neighbours.includes(next)) {
    const [px, py] = route.points[r]!
    u.leg = r
    u.path = route.points.slice(r)
    u.heading = degrees(Math.atan2(py - u.y, px - u.x))
    return true
  }
  if (recover) {
    for (let i = r + 1; i < n; i++) {
      if (route.sectors[i] !== u.sector) continue
      u.routeIndex = i
      if (follow(w, u, false)) return true
      break
    }
    if (u.routeIndex === 0 && u.sector >= 0) {
      const again = findPath(meshOf(w, u), [u.x, u.y], u.sector, route.goal)
      if (again) {
        u.route = again
        u.routeIndex = 0
        u.leg = -1
        u.follower.onTarget = 0
        if (follow(w, u, false)) return true
      }
    }
  }
  endOrder(u)
  return false
}

/**
 * The motor walking to a point it has to reach (FUN_00442a60, sub-state 2): the destination or
 * a cell. A point less than 1 away is reached: the motor reports it and asks for nothing this
 * tick (the simulator still carries the unit on, `walkerStep`); the next point comes on the next
 * tick. Reached, the motor turns phase 4 on again (FUN_00460980(0xff, 0)) and stops (state 0).
 * Without a route (a walking action going straight to an element in its sector, `chase`), the
 * point is reached nearer than GOTO_REACH. The soldiers' direct orders are their own motor's
 * (`seekGoto`). Within four steps of the point
 * it asks for equal steps that end on it; in water (sector types 1 and 3) at half that. The
 * simulator speeds up to them, so the unit does not land on the point.
 *
 * The step always goes straight to the point. The facing is apart: the motor asks for the whole
 * turn to `heading` (half of it in water) and the simulator clamps it to 45° a tick
 * (`walkerStep`, SimPeaton method 16). The follower gives the point again every
 * tick (method 21 → method 20, FUN_00443b30), which sets `heading` to the direction to it; the
 * motor's own rule (keep `heading` once within √1.5 radii, FUN_00442a60) changes nothing then.
 */
function seekPoint(w: Sim, u: Unit, motor: MotorStep): void {
  const [px, py] = u.path[0]!
  const d2 = (px - u.x) ** 2 + (py - u.y) ** 2
  if (d2 < (u.route ? 1 : GOTO_REACH * GOTO_REACH)) {
    pointReached(u)
    if (u.path.length === 0) u.running = false
    return
  }
  motor.route = u.route !== null || u.grid !== null
  const d = Math.sqrt(d2)
  u.heading = degrees(Math.atan2(py - u.y, px - u.x))
  let turn = wrap180(u.heading - u.angle)
  let v = baseSpeed(u)
  if (d2 < ARRIVAL_TICKS * ARRIVAL_TICKS * v * v) v = d / Math.ceil(d / v)
  if (slowedByWater(w, u)) {
    v *= WATER_SPEED_FACTOR
    turn *= WATER_SPEED_FACTOR
  }
  const k = Math.min(v, d) / d
  motor.dx = (px - u.x) * k
  motor.dy = (py - u.y) * k
  motor.turn = turn
}

/**
 * The motor crossing into the next sector of the route (FUN_00442780, sub-state 3). Once the
 * unit is in that sector it reports it (MSGA_MOTOR_BUSCADORSECTORALCANZADO) and asks for
 * nothing this tick. Until then it walks straight to the point at its full speed (half in
 * water), with no equal steps at the end, and the facing turns to the heading taken with the
 * point.
 */
function seekSector(w: Sim, u: Unit, motor: MotorStep): void {
  const route = u.route!
  const target = route.sectors[u.routeIndex + 1]!
  // Reaching the sector does not change the motor's state (FUN_00442780).
  motor.route = true
  // On the edge it shares with the sector it heads for, the unit is in that one. The motor tells
  // the simulator that sector every tick (`sim+0xe8`, FUN_004609f0); how the simulator's crossing
  // test treats a point exactly on the edge is not read (ours). Without this, a unit standing on
  // the edge, with the funnel's corner on that same edge (navegacion.md), walks along it forever.
  if (u.sector !== target && containsPoint(meshOf(w, u).sectors[target]!.points, u.x, u.y)) {
    u.sector = target
  }
  if (u.sector === target) {
    sectorReached(u)
    return
  }
  const [px, py] = u.path[0]!
  let turn = wrap180(u.heading - u.angle)
  let v = baseSpeed(u)
  if (slowedByWater(w, u)) {
    v *= WATER_SPEED_FACTOR
    turn *= WATER_SPEED_FACTOR
  }
  const a = Math.atan2(py - u.y, px - u.x)
  motor.dx = Math.cos(a) * v
  motor.dy = Math.sin(a) * v
  motor.turn = turn
}

/**
 * The route follower on MSGA_MOTOR_DESTINOINALCANZABLE (FUN_0048e890): along the route, a local
 * search with no obstacle, ending the order if it fails; on the cells of a local search, the
 * order ends (FUN_0048d750).
 */
export function unreachable(w: Sim, u: Unit): void {
  if (u.path.length === 0) return
  // The motor is stopped: the follower has to give it the point again.
  u.leg = -1
  u.follower.messages++
  if (u.grid || !u.route || !localSearch(w, u, null)) endOrder(u)
  motorFailed(u, 'unreachable')
}

/**
 * MSGA_MOTOR_PUNTOALCANZADO (FUN_0048dfb0): the destination is reached, or the next cell of a
 * local search, or back to the route after the last one.
 */
function pointReached(u: Unit): void {
  u.follower.messages++
  u.path.shift()
  if (u.grid && u.path.length === 0) backToRoute(u)
  else if (u.path.length === 0) u.destination = null
}

/**
 * MSGA_MOTOR_BUSCADORSECTORALCANZADO (FUN_0048df40): the next leg of the route; past the last
 * one the order ends.
 */
function sectorReached(u: Unit): void {
  const route = u.route!
  u.follower.messages++
  u.routeIndex++
  if (u.routeIndex >= route.sectors.length) {
    endOrder(u)
    return
  }
  u.path = route.points.slice(u.routeIndex)
}

/**
 * The end of a local search's cells (FUN_0048dfb0): the route goes on, with the points it
 * already had, from the first sector of the route the unit is in; if it is in none, the order
 * ends (FUN_0048d750).
 */
function backToRoute(u: Unit): void {
  u.grid = null
  const route = u.route
  const index = route ? route.sectors.indexOf(u.sector) : -1
  if (!route || index < 0) {
    endOrder(u)
    return
  }
  u.routeIndex = index
  u.leg = -1
  u.follower.onTarget = 0
  u.path = route.points.slice(index)
}

/**
 * The route follower told that the unit bumped into an obstacle (MSGA_COLISION_DINAMICA_COSA,
 * FUN_0048e940). An obstacle on the point it is walking to: the order ends if that is the
 * destination, the point is skipped if it is a cell of a local search. Otherwise, on the
 * route, a local search; if that fails on the last stretch, the order ends.
 */
export function bumped(w: Sim, u: Unit, obstacle: string): void {
  const route = u.route
  if (!route || u.path.length === 0) return
  const field = searchField(w, u)
  const index = field.indexOf(obstacle)
  if (index < 0) return
  u.follower.messages++
  const last = u.routeIndex >= route.sectors.length - 1
  const target = u.grid
    ? u.path[0]!
    : route.points[Math.min(u.routeIndex, route.points.length - 1)]!
  if (field.overlapsCircle(index, target[0], target[1], u.radius)) {
    if (u.grid) {
      pointReached(u)
      return
    }
    if (last) {
      endOrder(u)
      return
    }
  }
  if (u.grid) return
  if (!localSearch(w, u, obstacle) && last) endOrder(u)
}

/**
 * What a local search around `u` sees: the bichos of the zone first, then the CHOQ volumes
 * (FUN_0043f410 takes the physics' grid's bichos, FUN_0043f300, before the quadtree's elements).
 * Its filter (FUN_0048a390) leaves out the FL_NOSOLIDO ones and those whose simulator has a
 * priority of 1 or less (its method 6, `+4`): every pedestrian, so the other characters are not
 * obstacles to it. The barrels and the traps (`inContacts`) and the vehicles (`vehicleBodies`),
 * with a higher one, stay, with their volume where they are.
 */
function searchField(w: Sim, u: Unit): ObstacleField {
  const others: Obstacle[] = []
  for (const o of w.units) {
    if (o === u || o.vehicle || !inPhysics(o) || o.priority <= 1) continue
    others.push(dynamicObstacle(`unit:${o.id}`, o))
  }
  for (const o of w.objects) {
    if (inContacts(o)) others.push(dynamicObstacle(`obj:${o.id}`, o))
  }
  for (const v of vehicleBodies(w)) others.push(dynamicObstacle(v.id, v, v.polygon))
  if (others.length === 0) return w.obstacles ?? w.noObstacles
  return new ObstacleField([...others, ...(w.obstacles?.obstacles ?? [])])
}

function dynamicObstacle(id: string, b: Body, polygon: Point[] | null = null): Obstacle {
  return {
    id,
    dynamic: true,
    x: b.x,
    y: b.y,
    z: b.z,
    height: b.height,
    polygon,
    radius: b.radius,
  }
}

/**
 * FUN_0048e1b0: cells to get round the obstacle (-1 for none: the motor gave up). Not again
 * within 20 messages of a failure, nor against the same obstacle less than 8 from where it
 * failed. In the destination's sector, straight to the destination; otherwise back to the
 * route further on (SeekBackToPath, which does nothing without an obstacle, FUN_00488870), or
 * to one of the next route points (the first one brought within 125 if it is 250 or more away;
 * the others only within 250), or halfway to it.
 */
function localSearch(w: Sim, u: Unit, obstacleId: string | null): boolean {
  const field = searchField(w, u)
  const obstacle = field.indexOf(obstacleId)
  const route = u.route!
  const mesh = meshOf(w, u)
  const memory = u.follower
  const here: Point = [u.x, u.y]
  const near = Math.hypot(u.x - memory.failX, u.y - memory.failY) < 8
  if (obstacle >= 0 && obstacleId === memory.failObstacle && near) return false
  if (memory.messages < memory.failAt + 20) return false
  memory.onTarget = 0

  const n = route.sectors.length
  let cells: Point[] | null = null
  if (u.sector === route.sectors[n - 1]) {
    cells = seekToPoint(mesh, field, here, route.goal, true)
  } else {
    // The route point being walked to: point k, the crossing between sectors k − 1 and k.
    const k = u.routeIndex + 1
    if (obstacle >= 0) {
      const aims = backToPathSectors(mesh, route.sectors, k + 1, field.obstacles[obstacle]!)
      cells = seekBackToPath(mesh, field, here, obstacle, aims)
    }
    for (let idx = k + 1; !cells && idx <= n; idx++) {
      let aim: Point = route.points[idx - 1]!
      let d2 = (aim[0] - u.x) ** 2 + (aim[1] - u.y) ** 2
      if (idx === k + 1 && d2 >= 62500) {
        const d = Math.sqrt(d2)
        aim = [u.x + ((aim[0] - u.x) * 125) / d, u.y + ((aim[1] - u.y) * 125) / d]
        d2 = 15625
      }
      if (d2 >= 62500) continue
      cells = seekToPoint(mesh, field, here, aim, idx === n)
      if (!cells) {
        cells = seekToPoint(mesh, field, here, [(aim[0] + u.x) / 2, (aim[1] + u.y) / 2])
      }
    }
  }
  if (cells) {
    u.path = cells.map(([x, y]) => [x, y] as Point)
    u.grid = { obstacle: obstacleId }
    u.leg = -1
    u.follower = { ...memory, failAt: -100, failObstacle: null }
    return true
  }
  u.follower = {
    ...memory,
    failAt: memory.messages,
    failObstacle: obstacleId,
    failX: u.x,
    failY: u.y,
  }
  return false
}

/**
 * The height of the unit's destination, to draw it where it is: on its route's last sector, or
 * on its own without a route (the order is then in its sector); its own height without either.
 */
export function destinationZ(w: Sim, u: Unit): number {
  const end = u.destination
  if (!end) return u.z
  const sector = u.route ? u.route.sectors[u.route.sectors.length - 1]! : u.sector
  const s = sector >= 0 ? meshOf(w, u).sectors[sector] : undefined
  return s ? sectorZ(s, end[0], end[1]) : u.z
}

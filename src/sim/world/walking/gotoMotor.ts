// The soldiers' motor on a direct order (MSGO_MOTOR_GOTO, MotorAndante): straight to the point,
// going round what it bumps into (goRound.ts).

import { ARRIVAL_TICKS, GOTO_REACH, WATER_SPEED_FACTOR } from '../../constants'
import { custodyFailed } from '../../custody'
import { driveRound, planCircle, planEdge } from '../../goRound'
import { locate, walkerWall } from '../../nav/navMesh'
import type { ShapeContact } from '../../nav/obstacles'
import { degrees, wrap180 } from '../angles'
import { inContacts } from '../bodies'
import { meshOf, slowedByWater } from '../ground'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { vehicleAt } from '../vehicles/hulls'
import { baseSpeed, endOrder, freshFollower, motorFailed, type MotorStep } from './motor'

/**
 * MSGO_MOTOR_GOTO to the soldiers' motor (MotorAndante method 20, FUN_00448710), with
 * MSGO_MOTOR_SETVEL when the order gives a speed: the motor's speed is its own again
 * (`+0x58 = +0x8c`) unless one is given. The same point again while it is walking to it or
 * going round on the way (`+0x78`, not along a route: `going`) changes nothing else, so the
 * go-round goes on. Otherwise a point nearer than GOTO_REACH (`+0x88` = 4, squared) is reported
 * reached at once (MSGA_MOTOR_PUNTOALCANZADO) and the motor goes on as it was, a turn in place
 * included. A farther one is the new objective and target (`+0xa0`, `+0x60`, not intermediate),
 * the motor faces it (`+0x5c`) and walks (state 3, sub-state 1); a point other than the last
 * objective forgets the go-round it remembers (`+0xb4`).
 */
export function gotoOrder(
  u: Unit,
  x: number,
  y: number,
  run: boolean,
  speed: number | undefined,
  turnTo: number | null,
): void {
  const m = u.goto
  u.running = run && !u.crouched
  u.orderSpeed = speed ?? null
  const same = m.objective[0] === x && m.objective[1] === y
  if (same && going(u)) return
  if ((x - u.x) ** 2 + (y - u.y) ** 2 < GOTO_REACH * GOTO_REACH) {
    m.reached = [x, y]
    u.turnTo = turnTo
    return
  }
  m.objective = [x, y]
  m.target = [x, y]
  m.intermediate = false
  m.pending = true
  m.reached = null
  if (!same) m.round.mode = 0
  m.round.active = false
  u.heading = degrees(Math.atan2(y - u.y, x - u.x))
  u.route = null
  u.destination = [x, y]
  u.path = [[x, y]]
  u.leg = -1
  u.grid = null
  u.follower = freshFollower()
}

/** A GOTO is under way: walking to its point or going round on the way (`+0x9c`). */
function going(u: Unit): boolean {
  return u.goto.pending && u.path.length > 0
}

/**
 * The soldiers' motor on a GOTO, each tick (MotorAndante method 16, FUN_00449ed0, state 3):
 * - nearer than GOTO_REACH to the objective, it reports it reached and stops (`gotoReached`);
 * - going round (sub-state 4), it drives round (`driveRound`, FUN_00448210) and notes the tick
 *   (`+0xf8`);
 * - otherwise (sub-state 1, FUN_00447cf0 with `+0x88` = 4) it walks straight to its target at
 *   its speed: within four steps of it, in equal steps that end on it; in water (sector types 1
 *   and 3) at half that, and half the turn. It turns to the heading, the direction to the target
 *   taken while it is farther than √1.5 of its radius. The simulator speeds up to the step, so
 *   the unit does not land on the point. Nearer than GOTO_REACH to the target: the objective is
 *   reached; an intermediate target (`+0x94`), the order fails. Then the motor faces the
 *   objective, its back, or stays as it is (`+0x98`); a turn of 4° or more is made in place
 *   (state 2) and the order ends with no message; a smaller one (or a negative one: the game
 *   compares the turn, not its size) is not made, and the order ends with
 *   MSGA_MOTOR_DESTINOINALCANZABLE (`motorFailed`).
 */
export function seekGoto(w: Sim, u: Unit, motor: MotorStep): void {
  const m = u.goto
  const [ox, oy] = m.objective
  const reach2 = GOTO_REACH * GOTO_REACH
  if ((ox - u.x) ** 2 + (oy - u.y) ** 2 < reach2) {
    gotoReached(u)
    return
  }
  let v = baseSpeed(u)
  const water = slowedByWater(w, u)
  const g = m.round
  if (g.active) {
    g.tick = w.tick
    const step = driveRound(g, u, water ? v * WATER_SPEED_FACTOR : v)
    if (step) {
      motor.dx = step.dx
      motor.dy = step.dy
      motor.turn = step.turn
    }
    return
  }
  const [tx, ty] = m.target
  const d2 = (tx - u.x) ** 2 + (ty - u.y) ** 2
  if (d2 >= reach2) {
    if (d2 > 1.5 * u.radius * u.radius) u.heading = degrees(Math.atan2(ty - u.y, tx - u.x))
    let turn = wrap180(u.heading - u.angle)
    const d = Math.sqrt(d2)
    if (d2 < ARRIVAL_TICKS * ARRIVAL_TICKS * v * v && v > 0.001) v = d / Math.ceil(d / v)
    if (water) {
      v *= WATER_SPEED_FACTOR
      turn *= WATER_SPEED_FACTOR
    }
    const a = Math.atan2(ty - u.y, tx - u.x)
    motor.dx = Math.cos(a) * v
    motor.dy = Math.sin(a) * v
    motor.turn = turn
    return
  }
  if (!m.intermediate) {
    gotoReached(u)
    return
  }
  const toObjective = degrees(Math.atan2(oy - u.y, ox - u.x))
  const heading = m.facing === 1 ? toObjective : m.facing === 2 ? toObjective + 180 : u.angle
  u.heading = heading
  const turn = wrap180(heading - u.angle) >= 4
  endOrder(u)
  if (turn) u.turnTo = ((heading % 360) + 360) % 360
  else motorFailed(u, 'unreachable')
}

/** MSGA_MOTOR_PUNTOALCANZADO: the objective is reached; the motor stops (state 0). */
function gotoReached(u: Unit): void {
  u.goto.reached = [u.goto.objective[0], u.goto.objective[1]]
  endOrder(u)
}

/**
 * The motor told the body is stuck (method 30, FUN_00448cf0): going round, it gives the
 * go-round up and walks to its target again (state 3, sub-state 1); otherwise its target counts
 * as intermediate and it stops, MSGA_MOTOR_DESTINOINALCANZABLE.
 */
export function gotoStalled(u: Unit): void {
  if (u.goto.round.active) {
    u.goto.round.active = false
    return
  }
  u.goto.intermediate = true
  endOrder(u)
  motorFailed(u, 'unreachable')
}

/**
 * The motor told of a contact: method 33 (FUN_0044a2c0) from the CHOQ phase of the step
 * (ParachoquesPeaton method 5 → SimPeaton method 20 → FUN_004351e0), method 34 (FUN_0044a370)
 * from the contacts' pass (SimPeaton method 21 → FUN_00435af0), for what is not under way. With
 * a GOTO under way (`+0x9c`, never along a route: `+0x74`), whatever it is doing, it plans the
 * go-round: round a circle or a vertex (`planCircle`), along an edge (`planEdge`, which may stop
 * the GOTO: state 0 and MSGA_MOTOR_CRISIS); nothing with its centre inside the other.
 */
export function gotoContact(w: Sim, u: Unit, c: ShapeContact): void {
  const m = u.goto
  if (!going(u) || c.kind === 'inside') return
  if (c.kind === 'edge') {
    if (planEdge(m, u, c.ax, c.ay, c.bx, c.by, c.nx, c.ny) !== 'stop') return
    endOrder(u)
    motorFailed(u, 'crisis')
    custodyFailed(u.custody, 'crisis')
    return
  }
  const r = c.kind === 'circle' ? c.radius : 0
  planCircle(m, u, c.x, c.y, r, (x, y) => roundFits(w, u, x, y))
}

/**
 * Whether the body could stand at (x, y), for the way round a circle (FUN_00440270 with the
 * point, no step and all the simulator's phases, `0xff`). INFERRED (the phases with no step are
 * not read): its centre on a sector a walker can be on, no wall stopping it (phase 4), no CHOQ
 * volume (phase 8) and no barrel, trap or vehicle there (phase 0x10: the pedestrians, which the
 * bumper does not answer while the motor asks to move, are left out).
 */
function roundFits(w: Sim, u: Unit, x: number, y: number): boolean {
  const mesh = meshOf(w, u)
  const sector = locate(mesh, x, y, u.z)
  if (!mesh.sectors[sector]?.walkable) return false
  if (walkerWall(mesh, x, y, u.z, u.radius, sector, u.sector)) return false
  if (w.obstacles?.contact(x, y, u.z, u)) return false
  for (const o of w.objects) {
    if (!inContacts(o)) continue
    const reach = u.radius + o.radius
    if ((o.x - x) ** 2 + (o.y - y) ** 2 >= reach * reach) continue
    if (o.z <= u.z + u.height && u.z < o.z + o.height) return false
  }
  return !vehicleAt(w, { x, y, z: u.z, radius: u.radius, height: u.height })
}

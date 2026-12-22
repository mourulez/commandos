// The vehicles' motor and physics (docs/motor/vehiculos.md): the patrol boat's, which is a character,
// and the ones the commandos drive.

import type { CraftState } from '../../craft'
import {
  type BodyShape,
  bodyWallContact,
  locate,
  type Point,
  sectorZ,
  traceCentre,
  type WallTouch,
} from '../../nav/navMesh'
import type { WorldObject } from '../../objects'
import {
  settleVehicle,
  stepVehicle,
  vehicleGoTo,
  vehicleRules,
  vehicleSetSpeed,
  vehicleSound,
  type VehicleState,
  vehicleStop,
} from '../../vehicle'
import type { Command } from '../../world'
import { updateSector } from '../ground'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { type BodyPhysics, move } from '../walking/physics'
import { drivable } from './hulls'

/**
 * ClassAUUsarVehiculo's tick (FUN_004349e0): the pilot's order is given to the motor again every
 * tick while the vehicle is farther than this from its point (`0x6ddc44`); then it stops it.
 */
export const CRAFT_ARRIVAL = 17

/**
 * An order to a vehicle's motor: a point is MSGO_MOTOR_GOTO plus MSGO_MOTOR_SETVEL with its
 * speed, if it gives one (straight to it, with no route: a patrol's leg); stopping, or turning
 * on the spot, MSGO_MOTOR_PARAR (OURS: what the vehicles' motor does with MSGO_MOTOR_SETANG has
 * not been read, so it does not turn).
 */
export function driveOrder(u: Unit, v: VehicleState, command: Command): void {
  if (command.type === 'moveTo') {
    vehicleGoTo(v, u, command.x, command.y)
    if (command.speed !== undefined) vehicleSetSpeed(v, command.speed)
    u.destination = [command.x, command.y]
  } else if (command.type === 'stop' || command.type === 'face') {
    vehicleStop(v)
    u.destination = null
  }
}

/**
 * One tick of a vehicle: its motor and its simulator (`stepVehicle`) give the step and the
 * turn, the physics moves it (`move`, with its kind's rules), and the motor keeps count of how
 * it went (`settleVehicle`).
 */
export function drive(w: Sim, u: Unit, v: VehicleState): void {
  const step = stepVehicle(v, u)
  u.sound = vehicleSound(v)
  const x0 = u.x
  const y0 = u.y
  const moved = move(w, u, step, vehiclePhysics(w, u, v))
  u.heading = u.angle
  u.stepDistance = Math.hypot(u.x - x0, u.y - y0)
  if (v.drive === 0) u.destination = null
  updateSector(w, u)
  settleVehicle(v, u, moved.step)
}

/** The vehicles the commandos get into, each one its tick (`driveCraft`): not the nests. */
export function driveCrafts(w: Sim): void {
  for (const o of w.objects) if (o.craft && !o.nest && drivable(o)) driveCraft(w, o, o.craft)
}

/**
 * One tick of a vehicle the commandos get into. Its pilot's auUsarVehiculo first (FUN_004349e0):
 * while the vehicle is farther than CRAFT_ARRIVAL from the point, MSGO_MOTOR_GOTO and
 * MSGO_MOTOR_SETVEL again; then MSGO_MOTOR_PARAR, and the order is over. Then the vehicle
 * moves as the boat does (`drive`): its motor and simulator, the physics with its rules, and
 * the reversals.
 */
function driveCraft(w: Sim, o: WorldObject, c: CraftState): void {
  const v = c.vehicle
  const order = c.order
  if (order) {
    if (Math.hypot(order.x - o.x, order.y - o.y) > CRAFT_ARRIVAL) {
      vehicleGoTo(v, o, order.x, order.y)
      vehicleSetSpeed(v, order.speed)
    } else {
      vehicleStop(v)
      c.order = null
    }
  }
  v.pilot = c.pilot !== null
  const step = stepVehicle(v, o)
  o.sound = vehicleSound(v)
  const body = {
    x: o.x,
    y: o.y,
    z: o.z,
    radius: v.radius,
    height: o.height,
    angle: o.angle,
    blocked: false,
  }
  const moved = move(w, body, step, vehiclePhysics(w, o, v))
  o.x = body.x
  o.y = body.y
  o.angle = body.angle
  const sector = locate(w.mesh, o.x, o.y, o.z)
  if (sector >= 0) {
    o.sector = sector
    o.z = sectorZ(w.mesh.sectors[sector]!, o.x, o.y)
  }
  settleVehicle(v, o, moved.step)
}

/**
 * How a vehicle goes through the physics' phases (`vehicleRules`): its hull (the `.VOLCOLISION`
 * polygon, turned by its angle), no limit to its step (SimLancha method 16, FUN_0045ec80, does
 * nothing), its centre crossing sectors by its simulator's method 17, and its bumper and
 * method 19 at the walls. OURS: phase 8 (the CHOQ elements) is not run for a hull, as the
 * game's contact of a polygon with a circle or a polygon (FUN_0043db30, FUN_0043ac60) and its
 * correction for a polygonal body (FUN_0043e9d0) have not been read; nor phase 0x10, the others.
 */
function vehiclePhysics(
  w: Sim,
  u: { z: number; sector: number; height: number },
  v: VehicleState,
): BodyPhysics {
  const rules = vehicleRules(v.kind)
  const mesh = w.mesh
  const shape: BodyShape =
    v.hull.length >= 3
      ? { kind: 'polygon', radius: v.radius, vertices: v.hull }
      : { kind: 'circle', radius: v.radius }
  const behind = (t: WallTouch) => (t.neighbour >= 0 ? mesh.sectors[t.neighbour]! : null)
  // How much higher the ground is behind the edge than in front of it, where the hull touches.
  const rise = (t: WallTouch) => {
    const back = behind(t)
    if (!back) return 0
    const c = t.contact
    const [x, y] =
      'x' in c
        ? [c.x, c.y]
        : c.kind === 'hullSide'
          ? c.a
          : [(t.p[0] + t.q[0]) / 2, (t.p[1] + t.q[1]) / 2]
    return sectorZ(back, x, y) - sectorZ(mesh.sectors[t.sector]!, x, y)
  }
  return {
    shape,
    maxStep: rules.maxStepRadii === null ? null : rules.maxStepRadii * v.radius,
    cross: (a, b) => traceCentre(mesh, a, b, u.sector, rules.enters),
    wall: (x, y, angle) =>
      bodyWallContact(
        mesh,
        x,
        y,
        angle,
        shape,
        locate(mesh, x, y, u.z),
        (t) => rules.stops(behind(t), rise(t), u.height),
        (t, stopped) => {
          if (rules.touchesLand(mesh.sectors[t.sector]!, behind(t))) v.landTouched = true
          if (stopped) v.wallHit = true
        },
      ),
    obstacles: false,
    // The patrol boat's hull meets none on its river (see above); the truck's does on land.
    hullBlocked:
      v.kind === 'car' && v.hull.length >= 3
        ? (x, y, angle) => {
            const a = (angle * Math.PI) / 180
            const cos = Math.cos(a)
            const sin = Math.sin(a)
            const hull = v.hull.map(
              ([hx, hy]) => [x + hx * cos - hy * sin, y + hx * sin + hy * cos] as Point,
            )
            return w.obstacles?.hullOverlaps(hull, u.z, u.height) ?? false
          }
        : undefined,
  }
}

// The vehicles as bodies on the map: whether they can be got into, and their hulls and cylinders
// as what the characters touch.

import { RUIN } from '../../destructible'
import type { Point } from '../../nav/navMesh'
import { polygonContact, type ShapeContact } from '../../nav/obstacles'
import { type Body, RAFT, type WorldObject } from '../../objects'
import type { Pose, VehicleKind, VehicleParams, VehicleState } from '../../vehicle'
import { inPhysics } from '../bodies'
import type { Sim } from '../internals'

/**
 * The vehicle is where it can be got into and driven: on the map and, the raft, unfolded on
 * the water.
 */
export function drivable(o: WorldObject): boolean {
  if (o.holder !== null || !o.shown || o.removed || wrecked(o)) return false
  return o.kind !== 'raft' || o.state === RAFT.afloat
}

/**
 * The vehicle is blowing up or blown up (its acExplotaVeh has given way): ClassAcExplotaBase's
 * start (FUN_005018f0, with FUN_00506290) takes it out of the world's lists and sends it
 * MSG_DESACTUAR. OURS: nobody gets into it or drives it any more, and its motor stops.
 */
function wrecked(o: WorldObject): boolean {
  return o.wreck !== null && o.wreck.state !== RUIN.standing
}

/** Its hull (`.VOLCOLISION`), turned by its angle, where it is; null without one. */
export function hullOf(o: WorldObject): Point[] | null {
  return o.craft ? hullAt(o.craft.vehicle, o) : null
}

function hullAt({ hull }: VehicleParams, at: Pose): Point[] | null {
  if (hull.length < 3) return null
  const a = (at.angle * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  return hull.map(([x, y]) => [at.x + x * cos - y * sin, at.y + x * sin + y * cos] as Point)
}

/** A vehicle as the physics' list has it: what the characters touch in the contacts' pass. */
export interface VehicleBody extends Body {
  /** The route follower's name for it (`Obstacle.id`). */
  id: string
  /** The object it is; null, the patrol boat, which has no acPilotaje and runs over nobody. */
  object: WorldObject | null
  /** Its hull where it is; null, a cylinder of `radius` (the raft). */
  polygon: Point[] | null
  /** Its simulator's (`sim+0xc`). */
  priority: number
  /** Its step of the tick (`sim+0x78`), after the first pass of the physics. */
  vx: number
  vy: number
  /** Under way (MSGO_MOTOR_GETENMARCHA: `motor+0x1c` bit 2). */
  moving: boolean
  /**
   * What its bumper leaves of its step before the contact is answered (method 6): the raft's half
   * (0x45d7d0); the truck's and the boat's do not touch it (0x45bcb0, 0x45e830).
   */
  bumped: number
}

/**
 * The priority the simulators' constructors take (`sim+0xc`, FUN_00436310): SimLancha
 * (FUN_0045edc0), SimBalsa (FUN_0045d820) and SimAutoOrg (FUN_0045c870). A pedestrian's is 1.
 */
const PRIORITY: Record<VehicleKind, number> = { boat: 4, raft: 2, car: 2 }

/**
 * The vehicles of the physics' list (`CHOC` in their `.LISTAS`): the ones the commandos get into,
 * where they can be got into (`drivable`: the raft, only afloat) or, blown up, where they stay
 * (OURS: whether the game takes a wreck out of the list has not been read), and the patrol boat,
 * which is a character. Not the machine-gun nests, which are FL_NOSOLIDO.
 */
export function vehicleBodies(w: Sim): VehicleBody[] {
  const out: VehicleBody[] = []
  const add = (
    id: string,
    object: WorldObject | null,
    b: Body & Pose,
    v: VehicleState,
    still: boolean,
  ) =>
    out.push({
      id,
      object,
      bumped: v.kind === 'raft' ? 0.5 : 1,
      x: b.x,
      y: b.y,
      z: b.z,
      height: b.height,
      radius: v.radius,
      polygon: hullAt(v, b),
      priority: PRIORITY[v.kind],
      vx: still ? 0 : v.lastStep.dx,
      vy: still ? 0 : v.lastStep.dy,
      moving: !still && v.moving,
    })
  for (const o of w.objects) {
    if (!o.craft || o.nest) continue
    const wreck = wrecked(o)
    if (drivable(o) || (wreck && o.shown)) add(`obj:${o.id}`, o, o, o.craft.vehicle, wreck)
  }
  for (const u of w.units)
    if (u.vehicle && inPhysics(u)) add(`unit:${u.id}`, null, u, u.vehicle, false)
  return out
}

/**
 * Where a character's cylinder touches the vehicle, as the vehicle's half of the contact record
 * (FUN_0043f4a0 → FUN_0043e170): their heights overlap, and the cylinder meets the raft's or the
 * hull (`polygonContact`). Null, it does not.
 */
export function touchVehicle(u: Body, v: Body & Pick<VehicleBody, 'polygon'>): ShapeContact | null {
  const d2 = (u.x - v.x) ** 2 + (u.y - v.y) ** 2
  const reach = u.radius + v.radius
  if (d2 >= reach * reach || v.z > u.z + u.height || u.z >= v.z + v.height) return null
  if (v.polygon) return polygonContact(v.polygon, u.x, u.y, u.radius)
  return { kind: 'circle', x: v.x, y: v.y, radius: v.radius }
}

/**
 * The character touches the vehicle, solid or not (a machine-gun nest is FL_NOSOLIDO, and says so
 * all the same): MSGA_COLISION_DINAMICA.
 */
export function touchesCraft(u: Body, o: WorldObject): boolean {
  if (!o.craft) return false
  const { x, y, z, height } = o
  const body = { x, y, z, height, radius: o.craft.vehicle.radius, polygon: hullOf(o) }
  return touchVehicle(u, body) !== null
}

/** Some vehicle is where the body would stand (the physics' phase 0x10 at a point). */
export function vehicleAt(w: Sim, body: Body): boolean {
  return vehicleBodies(w).some((v) => touchVehicle(body, v) !== null)
}

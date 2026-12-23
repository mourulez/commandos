// The second pass of the physics: the characters against each other, the barrels, the traps and the
// vehicles.

import { runsOver } from '../../craft'
import { IMPACT } from '../../explosion'
import type { Point } from '../../nav/navMesh'
import { deflect, type ShapeContact } from '../../nav/obstacles'
import { springTrap, type WorldObject } from '../../objects'
import { TRAP_SOUND } from '../../sound'
import { makeWay, shove, type Shover, standOff } from '../../walker'
import { touching } from '../bodies'
import { impact } from '../impacts/impact'
import type { Sim } from '../internals'
import { type Listed, physicsList } from '../physicsList'
import type { Unit } from '../unit'
import { touchVehicle, type VehicleBody } from '../vehicles/hulls'
import { gotoContact } from './gotoMotor'
import { physicsRandom } from './physics'
import { bumped } from './route'

/** The trap's (FUN_004f35d0 → FUN_00587990(trap, other, 0xe, 1)): type `0xe`, power 1. */
const TRAP_IMPACT = { type: 0xe, power: 1 } as const

/** SimObjeto's priority (FUN_0044bc40), a barrel's and a trap's: above a pedestrian's 1. */
const OBJECT_PRIORITY = 2

/**
 * The second pass of the physics (FUN_004406a0 → FUN_00440270 with phase 0x10 alone,
 * FUN_00440010 → FUN_0043f4a0): each body with a simulator, the characters and the vehicles
 * (`vehicleContacts`), in the order of the physics' list (`physicsList`), against the others of the
 * list where they all ended up, in that order too (OURS: the game's is its grid's, FUN_00583e70,
 * cell by cell of 256, and in each one the list's). They touch when their cylinders do
 * (`d² < (r + r other)²`, heights overlapping, FUN_0043e170) or, against a hull, by FUN_0043db30
 * (`touchVehicle`). Each contact is MSGA_COLISION_DINAMICA to both:
 * - to the route follower (FUN_0048f250), only while it has a route (`[0x18]`), if the other is
 *   solid (not FL_NOSOLIDO), its simulator's priority is above 1 (a barrel's, a trap's or a
 *   vehicle's) and it is in front: the contact's normal, from the other to this one, within 30° of
 *   the way back from the point being walked to (`d·n < 0` and `(d·n)² > 0.75·|d|²`). It is bumped
 *   into like a CHOQ (FUN_0048e940). A pedestrian's priority is 1 (SimPeaton), so pedestrians
 *   never go round each other;
 * - to an armed trap (`+0x24` = 3, FUN_004f35d0), which springs if the other is not a commando
 *   (its type, method 2, is not 2, ClassBichoAliado's) and has a side (FUN_0040893b: `+0x108`,
 *   or `+0x10c`): SWCH sounds at its place and the other gets MSGA_IMPACTO of type `0xe`, and
 *   dies. The first one in the list's order springs it.
 * Then, if neither is FL_NOSOLIDO (`+0x228` bit 1: none of these is), the
 * bumper answers (a pedestrian's only one, `sim+0x24`; ParachoquesPeaton method 6, FUN_00460840):
 * 0 against a pedestrian (its simulator's priority, `+4`, is 1) while its own motor asks to move
 * (`parachoques+0x20`, the simulator's `+0xa4`); 3 otherwise, whatever the other is (its answers
 * turned off, `+0x24 = ~sim+0xb8 | sim+0xbc`, never have bit 0x10: the motors' masks are 0xff or
 * 0xfb, `setPhaseMask`, and `+0xbc` only takes bits 0xe). With 3 the velocity of
 * the step already taken is corrected as against a CHOQ volume (FUN_0043e9d0, `deflect`), from
 * where it was (`position − velocity`): an orbit round the other's centre at both radii + 0.01, or
 * round a hull's vertex, a slide along its edge, or none left inside it. The simulator moves it by
 * that on the next ticks (`integrateWalker`), so the ones that stand are pushed apart and out of the way of those that walk. Between pedestrians,
 * whatever the answer, the other is asked to step aside across this one's way if it stands (its
 * method 22, `makeWay`); and after an answer that is not 0, this one, if it stands, is asked to get
 * away from the other (its method 21, `standOff`): both are asked of the next tick's step.
 * Against what has a higher priority, method 21 tells the motor (its method 34, `gotoContact`), if
 * the other is not under way, and a soldier on a direct order goes round it; then it gives this
 * one a shove away from the other, whether it was moving or not (`shove`). The
 * first answer that is not 0 ends this character's contacts (FUN_00440010 returns). Only the
 * walkers of this tick (`walkers`, the pedestrians' simulators) are corrected and take part in
 * methods 21 and 22; the others (a boat, a climber) still send their contacts (OURS: in the
 * game theirs are with their own step and simulator).
 */
export function touchOthers(w: Sim, walkers: readonly Unit[]): void {
  const pedestrians = new Set(walkers)
  const springs = new Map<WorldObject, Unit>()
  // Nothing here moves anybody nor takes them out of the list.
  const list = physicsList(w)
  for (const body of list) {
    if (body.kind === 'unit') characterContacts(w, body.unit, list, pedestrians, springs)
    else if (body.kind === 'vehicle') vehicleContacts(w, body, list, pedestrians)
  }
  // The armed traps that were touched (FUN_004f35d0), in the objects' order.
  for (const o of w.objects) {
    const u = springs.get(o)
    if (!u || !springTrap(o)) continue
    w.sounds.push({ ...TRAP_SOUND, at: [o.x, o.y] })
    impact(w, u, { ...TRAP_IMPACT, from: o.id })
  }
}

/** A character's own contacts, up to the first one its bumper answers (`touchOthers`). */
function characterContacts(
  w: Sim,
  u: Unit,
  list: readonly Listed[],
  pedestrians: ReadonlySet<Unit>,
  springs: Map<WorldObject, Unit>,
): void {
  const corrects = pedestrians.has(u)
  for (const other of list) {
    if (other.kind === 'unit') {
      const o = other.unit
      if (o === u || !touching(u, o)) continue
      followerContact(w, u, o.priority, u.x - o.x, u.y - o.y, other.id)
      // FUN_004365c0 (same group, lower rank: a vehicle and who is in it) never holds between
      // pedestrians: theirs are 0 and 0.
      const pedestrian = corrects && pedestrians.has(o)
      if (pedestrian) {
        makeWay(o.sim, u.sim.vx, u.sim.vy, o.x - u.x, o.y - u.y, o.z - u.z, tie(w, u, o))
      }
      if (o.priority === 1 && u.sim.moving) continue
      if (!corrects) continue
      pushOff(w, u, { kind: 'circle', x: o.x, y: o.y, radius: o.radius })
      if (pedestrian && o.priority === 1) standOff(u.sim, o.x - u.x, o.y - u.y, tie(w, o, u))
      return
    }
    if (other.kind === 'object') {
      const o = other.object
      if (!touching(u, o)) continue
      followerContact(w, u, OBJECT_PRIORITY, u.x - o.x, u.y - o.y, other.id)
      if (o.kind === 'trap' && !springs.has(o) && !u.kit && u.side !== 0) springs.set(o, u)
      if (!corrects) continue
      // Its motor (MotorObjeto) is never under way.
      const still = { x: o.x, y: o.y, radius: o.radius, vx: 0, vy: 0, moving: false }
      bumpInto(w, u, { kind: 'circle', x: o.x, y: o.y, radius: o.radius }, still)
      return
    }
    const v = other.vehicle
    const contact = corrects ? touchVehicle(u, v) : null
    if (!contact) continue
    const [nx, ny] = outwards(contact, u, v)
    followerContact(w, u, v.priority, nx, ny, v.id)
    bumpInto(w, u, contact, v)
    return
  }
}

/**
 * A vehicle's own contacts: the first solid one it touches ends them, whatever its bumper
 * answers (never 0: 1, the truck's and the boat's; 3, the raft's). First of all, if it goes into a
 * character fast enough, it runs it over (`runOver`), on each tick they touch. Then, if it is a
 * pedestrian that stands, it is asked to step aside across the vehicle's step (`0x43fa2d` → its method 22,
 * `makeWay`); a barrel's or a trap's method 22 does nothing (0x435270). As `makeWay` does nothing
 * if something longer was asked already, a character that comes before the vehicle in the list, and
 * so has had its shove, is taken along by it, and one that comes after slips off its face.
 * NOT DONE (docs/motor/atropellos.md): the objects it runs over; what it does to itself; the contacts
 * between vehicles; the raft's step corrected round what it touches (its answer 3).
 */
function vehicleContacts(
  w: Sim,
  { id, vehicle: v }: Extract<Listed, { kind: 'vehicle' }>,
  list: readonly Listed[],
  pedestrians: ReadonlySet<Unit>,
): void {
  for (const [place, other] of list.entries()) {
    if (other.kind === 'vehicle') continue
    const o = other.kind === 'unit' ? other.unit : other.object
    const contact = touchVehicle(o, v)
    if (!contact) continue
    if (other.kind === 'unit') runOver(w, other.unit, v, contact)
    if (other.kind === 'unit' && pedestrians.has(other.unit)) {
      // OURS: which is the elder, by their places in the list (see `tie`).
      const elder = list.findIndex((b) => b.id === id) < place
      const [vx, vy] = [v.vx * v.bumped, v.vy * v.bumped]
      makeWay(other.unit.sim, vx, vy, o.x - v.x, o.y - v.y, o.z - v.z, elder ? -0.1 : 0.1)
    }
    return
  }
}

/**
 * What the vehicle's acPilotaje does with the contact (`runsOver`): MSGA_IMPACTO of type 3,
 * ATROPELLO, with its `.FUERZA`, from it. Whoever it is: of its own side, crouching, climbing or
 * already falling. Its step is the one of the first pass, before its bumper takes any of it.
 */
function runOver(w: Sim, u: Unit, v: VehicleBody, contact: ShapeContact): void {
  const c = v.object?.craft
  if (!c || !runsOver(c, v.vx, v.vy, ...outwards(contact, u, v))) return
  impact(w, u, { type: IMPACT.runOver, power: c.force, from: v.object!.id })
}

/**
 * What methods 21 and 22 add on both axes when two pedestrians are on the same spot: −0.1 if
 * `a`'s id (`bicho+4`, its place in the game's register of objects, FUN_00616ba0) is below
 * `b`'s, 0.1 otherwise. Method 22 compares the one whose contact it is with the one it moves;
 * method 21, the other with the one it moves. OURS: the ids go in the order the units were made.
 */
function tie(w: Sim, a: Unit, b: Unit): number {
  return w.units.indexOf(a) < w.units.indexOf(b) ? -0.1 : 0.1
}

/**
 * The answer 3 to something of a higher priority than a pedestrian's: its velocity corrected
 * (`pushOff`) and SimPeaton's method 21 (FUN_00435af0), the motor told of what is not under way
 * (its method 34, FUN_0044a370: MSGO_MOTOR_GETENMARCHA, asked of the other) and the shove.
 */
function bumpInto(
  w: Sim,
  u: Unit,
  contact: ShapeContact,
  other: Shover & { moving: boolean },
): void {
  pushOff(w, u, contact)
  if (!other.moving) gotoContact(w, u, contact)
  shove(u.sim, u, contact, other, () => physicsRandom(w))
}

/** The normal of a contact, out of the other and towards the body (not a unit one). */
function outwards(contact: ShapeContact, u: Unit, other: Shover): Point {
  if (contact.kind === 'edge') return [contact.nx, contact.ny]
  const from = contact.kind === 'inside' ? other : contact
  return [u.x - from.x, u.y - from.y]
}

/**
 * MSGA_COLISION_DINAMICA to the route follower (FUN_0048f250), with the contact's normal
 * `(nx, ny)`, of any length: see `touchOthers`.
 */
function followerContact(
  w: Sim,
  u: Unit,
  priority: number,
  nx: number,
  ny: number,
  id: string,
): void {
  if (!u.route || u.path.length === 0 || priority <= 1) return
  const length2 = nx * nx + ny * ny
  if (length2 < 1e-12) return
  const [px, py] = u.path[0]!
  const dx = px - u.x
  const dy = py - u.y
  const dot = (dx * nx + dy * ny) / Math.sqrt(length2)
  if (dot < 0 && 0.75 * (dx * dx + dy * dy) < dot * dot) bumped(w, u, id)
}

/**
 * Answer 3 to a contact (FUN_0043e9d0): the velocity becomes the step that would have taken the
 * unit, from where it was before this tick's step, clear of the other (`deflect`, with the
 * physics' generator on a centre).
 */
function pushOff(w: Sim, u: Unit, contact: ShapeContact): void {
  const sim = u.sim
  const from: Point = [u.x - sim.vx, u.y - sim.vy]
  const [vx, vy] = deflect(contact, from, sim.vx, sim.vy, u, () => physicsRandom(w))
  sim.vx = vx
  sim.vy = vy
}

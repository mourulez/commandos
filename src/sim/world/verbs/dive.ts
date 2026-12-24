// The diving suit (ClassAuBucear): diving, going to the raft under water and coming out.

import { DIVE_OUT_USE } from '../../craft'
import { LAND, overlapsType, steppedSectors } from '../../nav/navMesh'
import { lying, type WorldObject } from '../../objects'
import { DIVE_SOUND } from '../../sound'
import { endVerbAction, type VerbAction } from '../../verbAction'
import { type Kit, setAllowed, slotOf } from '../../verbs'
import { gotoClaim, say } from '../actions'
import { touching } from '../bodies'
import { meshOf, SHALLOW_WATER } from '../ground'
import type { Sim } from '../internals'
import { SEQ } from '../poses'
import type { Unit } from '../unit'
import { type Aboard, board, canBoard } from '../vehicles/boarding'
import { endOrder } from '../walking/motor'
import { walkTo } from '../walking/route'
import type { VerbMechanic } from './mechanic'

/**
 * The condition to dive and, while diving, to come out (FUN_004226f0): every sector the body
 * stands on (`steppedSectors`) is shallow water. Diving, the land is a wall and not one of them, so
 * he comes out right by the shore, his body over it. On foot, the shore he could step on is one of
 * them: to dive, the whole body has to be in the water.
 *
 * Then the simulator has its say (FUN_00461440, on MSGO_MOTOR_SETBUCEAR). To dive, the body cannot
 * overlap land, steppable or not; OURS: asked here, so that the suit does not show where it would
 * do nothing (the game shows it and refuses). To come out, it cannot overlap deep water; OURS: not
 * asked, because what the sectors stood on let through is only the deep water that is a wall to him
 * (not walkable, behind a strip of land or past a corner), and there the game shows the suit and
 * refuses too.
 */
export function canDive(w: Sim, u: Unit): boolean {
  const mesh = meshOf(w, u)
  const under = steppedSectors(mesh, u.x, u.y, u.z, u.radius, u.sector)
  return (
    under.length > 0 &&
    under.every((i) => mesh.sectors[i]!.typeId === SHALLOW_WATER) &&
    (u.diving || !overlapsType(mesh, LAND, u.x, u.y, u.radius))
  )
}

/** Whether the diving suit can take the passenger out (auUsarVehiculo method 17, FUN_00434c70). */
function canDiveOut(w: Sim, aboard: Aboard): boolean {
  const o = w.object(aboard.craft)
  return o !== undefined && (o.masks.use & DIVE_OUT_USE) !== 0
}

/**
 * Diving, a tap on an element is AuBucear's (FUN_005e0570 gives MSGA_ACTUASOBREELEMENTO to the
 * running verb's action; its method 4, FUN_004222a0): on one with ACZODIAC's bit in its use mask
 * (`elemento+0x23c & 0x2000`, the raft) it is not a point but the way into it (`startDiveTo`),
 * and the cursor over it is the hand on the lever (IT_TRAJEBUZO's `+0x78`, CUR_USAR, by its
 * method 14, FUN_00422010, on what method 15, FUN_00422030, saw under the mouse). OURS: only if
 * the commando could get into it now (`canBoard`); the game goes to it anyway, and touching it
 * comes out of the water whether it gets in or not.
 */
export function canDiveTo(u: Unit, o: WorldObject): boolean {
  if (!u.diving || u.aboard || u.kit?.running !== 'TRAJEBUZO') return false
  if (!o.craft || !lying(o) || (o.masks.use & DIVE_OUT_USE) === 0) return false
  return canBoard(u, o, o.craft)
}

/** The diving suit's method 17 (FUN_00422880): whether it could dive here (`canDive`). */
export function askDive(w: Sim, u: Unit, kit: Kit): void {
  if (slotOf(kit, 'TRAJEBUZO'))
    setAllowed(kit, 'TRAJEBUZO', u.aboard ? canDiveOut(w, u.aboard) : canDive(w, u))
}

/**
 * ClassAuBucear's start (method 12, FUN_00422b10): only where every sector the body stands on is
 * shallow water (FUN_004226f0, MSGO_MOTOR_GETSECTORESPISADOS); otherwise nothing happens, and it
 * says nothing. Then MSGO_MOTOR_SETBUCEAR: the motor and its simulator dive (`motor+0x98`,
 * `sim+0xd8`). It asks for BUCEAR (looping, speed 1), says NM and stays diving. It is an "ir a"
 * action of its own: the taps on the map while it dives walk with it (its method 4 takes
 * MSGA_ACTUASOBREPUNTO), so they do not end it.
 */
function startDive(w: Sim, u: Unit, action: VerbAction): void {
  if (!canDive(w, u)) {
    endVerbAction(action, 'IM')
    return
  }
  endOrder(u)
  u.arbiter?.release(gotoClaim(u))
  u.diving = true
  u.running = false
  stepDive(w, u, action)
  u.pose = u.sequences[SEQ.dive] ? { name: SEQ.dive, speed: 1 } : null
  // Its sound at +0x17c starts on the diver (FUN_005d7300, FUN_005d8570(1)).
  u.sound = DIVE_SOUND
  say(w, u, 'NM')
  action.phase = 'hold'
}

/**
 * ClassAuBucear, on starting (FUN_00422b10) and in every tick while it dives (method 3,
 * FUN_00422e30 → FUN_00422840, while it has not done it yet, `+0x168`): if nobody saw the
 * commando in the last tick (`bicho+0x230`, `seen`) and it is in the world's list, it leaves it
 * (`unlisted`): no soldier sees it any more, however near, until it comes out of the water.
 */
function stepDive(w: Sim, u: Unit, action: VerbAction): boolean {
  if (u.diving && !u.seen && !u.unlisted) u.unlisted = true
  return action.object !== null && diveContact(w, u, action, action.object)
}

/**
 * AuBucear's MSGA_ACTUASOBREELEMENTO (FUN_004222a0) on an element with ACZODIAC's bit: it keeps
 * it (`+0x19c`, with `+0x16c` = 1; `action.object`) and goes to where it is, diving (method 23,
 * FUN_0041e960, which says MV, not on a double tap; a tap is never one here). A tap on the map
 * forgets it (`apply`).
 */
export function startDiveTo(w: Sim, u: Unit, action: VerbAction, o: WorldObject): void {
  action.object = o.id
  say(w, u, 'MV')
  walkTo(w, u, o.x, o.y, false)
}

/**
 * The diver going to its raft (`+0x16c`), each tick (method 3, FUN_00422e30): once it touches
 * one with ACZODIAC's bit (MSGA_COLISION_DINAMICA sets `+0x170` bit 1), it forgets it, comes out
 * of the water by force (FUN_004221a0(1): MSGO_MOTOR_SETBUCEAR with 0x80), cancels itself
 * (method 13: NM) and sends MSG_ACTUASOBRE to it: acZodiac only marks it (`+0x38`), acPilotaje
 * answers MSG_SOY_UN_VEHICULO, which the commando (FUN_00560bf0) turns into
 * MSGA_ENTRAR_HABITACULO, and its acUsaHab (FUN_0053a4c0) gets it into a seat at once
 * (FUN_005393c0, FUN_00538530: `board`), from where it is, not from the shore. OURS: the
 * contact is the cylinders' (`touching`, the raft's body that of its SimBalsa, `+0xc0`); and, if
 * the raft cannot be got into any more (full, punctured), it stays diving where it is instead of
 * coming out (on deep water too) with nowhere to go. Returns whether the dive is over.
 */
function diveContact(w: Sim, u: Unit, action: VerbAction, id: string): boolean {
  const o = w.object(id)
  if (!o?.craft || !lying(o) || (o.masks.use & DIVE_OUT_USE) === 0) {
    action.object = null
    return false
  }
  const c = o.craft
  if (!touching(u, { x: o.x, y: o.y, z: o.z, radius: c.vehicle.radius, height: o.height }))
    return false
  action.object = null
  if (!canBoard(u, o, c)) {
    endOrder(u)
    return false
  }
  surface(w, u)
  endVerbAction(action)
  board(w, u, o, c)
  return true
}

/**
 * Out of the water (ClassAuBucear method 10, MSGO_MOTOR_SETBUCEAR 0, and method 13,
 * FUN_00422d50, which puts it back in the world's list if it is not in it): the walk under way
 * stops, the animation and the sound go and it says NM. Only reached where the suit shows, in
 * shallow water (`canDive`).
 */
function surface(w: Sim, u: Unit): void {
  endOrder(u)
  u.diving = false
  u.unlisted = false
  u.pose = null
  u.sound = null
  say(w, u, 'NM')
}

/** The diving suit on foot; in a vehicle, it is the way out of it (`EXIT`, vehicles/exits.ts). */
export const DIVE: VerbMechanic = { start: startDive, step: stepDive, cancel: surface }

// Carrying a barrel (AuCogeBarril, docs/motor/objetos.md).

import { CHARISMA, type MotorClaim } from '../../arbiter'
import { enterContainer, type WorldObject } from '../../objects'
import { BARREL_LIFT_SOUND, BARREL_PUT_SOUND } from '../../sound'
import { claimOf, say } from '../actions'
import type { Sim } from '../internals'
import { fitsAt, putAt } from '../placing'
import { requestPose, SEQ } from '../poses'
import type { Unit } from '../unit'
import { endOrder } from '../walking/motor'

/**
 * AuCogeBarril (ClassAUCogeBarril, vtable `0x6dca1c`): its state (`+0x160`: 0 idle, 2 to lift,
 * 3 lifting, 4 carrying), its counter (`+0x164`) and its barrel (`+0x170`).
 */
export interface BarrelCarry {
  state: number
  ticks: number
  object: string | null
}

/** AuCogeBarril's states. */
export const BARREL = { idle: 0, lift: 2, lifting: 3, carrying: 4 } as const

/** Its AuCogeBarril, if the MIS gives it one. */
export function bindBarrel(u: Unit): void {
  if (u.kit?.charisma.AUCOGEBARRIL !== undefined)
    u.barrel = { state: BARREL.idle, ticks: 0, object: null }
}

/** AuCogeBarril's claim on the motor: its `.CARISMA`. */
function barrelClaim(u: Unit): MotorClaim {
  return claimOf(u, 'auCogeBarril', u.kit?.charisma.AUCOGEBARRIL ?? CHARISMA.player)
}

/**
 * MSG_SOY_UN_BARRIL reaches the commando: FUN_00560100 makes AuCogeBarril its action (method 12,
 * FUN_00423740: state 1) and passes it the message (FUN_00423fa0): the barrel in `+0x170`, state
 * 2. Its first tick is the next one. Without AuCogeBarril, nothing.
 */
export function startBarrel(u: Unit, o: WorldObject): void {
  const carry = u.barrel
  if (!carry || !u.arbiter || o.holder !== null) return
  u.arbiter.claim(barrelClaim(u))
  carry.state = BARREL.lift
  carry.ticks = 0
  carry.object = o.id
}

/**
 * One tick of AuCogeBarril (method 3, FUN_004237a0), by its state; the walk it is on goes on
 * (its "ir a", FUN_0041e4e0):
 * - 2: asks for COGEBARRIL at speed 1 (once, `b` = 3: 3 ticks), counter at 0; then 3.
 * - 3: one more; once they are as many as the animation's (`bicho+0x3d0`), it asks for
 *   LLEVABARRIL, puts the barrel in its container (FUN_00559d60: no longer drawn) and lifts it
 *   with RABC (ESFUERZO.WAV); then 4.
 * - 4: carrying it. A tap on the map walks it there (`apply`); a new action puts it down
 *   (`putDownBarrel`). Going to an element to put it down by it (`+0x174`) is not modelled.
 */
export function stepBarrel(w: Sim, u: Unit, carry: BarrelCarry): void {
  const o = carry.object ? w.object(carry.object) : undefined
  if (carry.state === BARREL.lift) {
    requestPose(u, SEQ.liftBarrel, 1)
    carry.ticks = 0
    carry.state = BARREL.lifting
  } else if (carry.state === BARREL.lifting) {
    if (!o || o.holder !== null) {
      endBarrel(u, carry)
      return
    }
    carry.ticks++
    if (carry.ticks < Math.trunc(Math.abs(u.sequences[SEQ.liftBarrel]?.duration ?? 0))) return
    requestPose(u, SEQ.carryBarrel, 1)
    enterContainer(o, u.id)
    w.sounds.push(BARREL_LIFT_SOUND)
    carry.state = BARREL.carrying
  }
}

/**
 * AuCogeBarril's cancel (method 13, FUN_00423ed0), when another action takes its place: it stops
 * walking and, carrying the barrel, puts it down (FUN_00423bd0): first where the obstacles and
 * the characters let it, then where only the ground and the walls do. Nowhere: it says IM and
 * keeps it (returns false). Otherwise (or still lifting it, the barrel not moved from the map)
 * it says NM, lets the animation go and is idle. Returns true when it is not carrying anything.
 */
export function putDownBarrel(w: Sim, u: Unit): boolean {
  const carry = u.barrel
  if (!carry || carry.state === BARREL.idle) return true
  endOrder(u)
  const o = carry.object ? w.object(carry.object) : undefined
  if (carry.state === BARREL.carrying && o && o.holder === u.id) {
    if (!placeBarrel(w, u, o, true) && !placeBarrel(w, u, o, false)) {
      say(w, u, 'IM')
      return false
    }
  }
  say(w, u, 'NM')
  endBarrel(u, carry)
  return true
}

/** AuCogeBarril idle again (state 0): its animation and its claim go. */
export function endBarrel(u: Unit, carry: BarrelCarry): void {
  carry.state = BARREL.idle
  carry.object = null
  carry.ticks = 0
  u.pose = null
  u.arbiter?.release(barrelClaim(u))
}

/**
 * FUN_00423bd0: for k = 0…31, +11.25°·k and then −11.25°·k from where the commando faces, the
 * first place where the barrel fits (FUN_00559ed0, `solid`: the obstacles and the characters
 * count too). It leaves the container there, shown (FUN_00559ed0 does not hide it); the
 * commando turns by that angle at once (FUN_00616ef0), and RABS (BARRIL.WAV) plays. The motor's
 * MSGO_MOTOR_BORRAFISICA has nothing to clear here. Returns whether it fitted.
 */
export function placeBarrel(w: Sim, u: Unit, o: WorldObject, solid: boolean): boolean {
  for (let k = 0; k < 32; k++) {
    for (const turn of [k * 11.25, -k * 11.25]) {
      const angle = (((u.angle + turn) % 360) + 360) % 360
      const place = fitsAt(w, u, o, angle, solid, false)
      if (!place) continue
      putAt(o, place)
      o.shown = true
      u.angle = u.heading = angle
      u.turnTo = null
      w.sounds.push(BARREL_PUT_SOUND)
      return true
    }
  }
  return false
}

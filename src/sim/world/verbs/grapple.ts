// Carrying a body (AuGarfio, docs/motor/muerte.md).

import { CHARISMA, type MotorClaim } from '../../arbiter'
import { inReach } from '../../objects'
import { claimOf, say } from '../actions'
import type { Sim } from '../internals'
import { fitsAt } from '../placing'
import { requestPose, SEQ } from '../poses'
import type { Unit } from '../unit'
import { endOrder } from '../walking/motor'

/**
 * AuGarfio (ClassAUGarfio, vtable `0x6dd0ac`): its state (`+0x160`: 0 idle, 2 to take the body, 3
 * carrying it) and its body (`+0x170`).
 */
export interface GrappleCarry {
  state: number
  body: string | null
}

/** AuGarfio's states. */
export const GRAPPLE = { idle: 0, take: 2, carrying: 3 } as const

/** Its AuGarfio, if the MIS gives it one. */
export function bindGrapple(u: Unit): void {
  if (u.kit?.charisma.AUGARFIO !== undefined) u.grapple = { state: GRAPPLE.idle, body: null }
}

/** AuGarfio's claim on the motor: its `.CARISMA`. */
function grappleClaim(u: Unit): MotorClaim {
  return claimOf(u, 'auGarfio', u.kit?.charisma.AUGARFIO ?? CHARISMA.player)
}

/**
 * MSG_SOY_UN_MUERTO reaches the commando: FUN_00560100 makes AuGarfio its action (method 12,
 * FUN_00429920) and passes it the message (FUN_00429e40): the body in `+0x170`, state 2. Its
 * first tick is the next one.
 */
export function startGrapple(u: Unit, body: Unit): void {
  const carry = u.grapple
  if (!carry || !u.arbiter) return
  u.arbiter.claim(grappleClaim(u))
  carry.state = GRAPPLE.take
  carry.body = body.id
}

/**
 * One tick of AuGarfio (method 3, FUN_0042a290), by its state; the walk it is on goes on:
 * - 2: the body within reach (FUN_0055aca0) and nobody carrying it (`cuerpo+0x134`): it asks
 *   for LLEVARMUERTO (looping, by distance), puts the body in its container (FUN_00559d60: not
 *   drawn) and carries it on its back (the sprite the engine draws, `BODY_ON_BACK`); then 3.
 *   Somebody carries it: it cancels itself (method 13). OURS: out of reach too.
 * - 3: carrying it, the body goes with it and takes its facing (`+0x1a8`).
 */
export function stepGrapple(w: Sim, u: Unit, carry: GrappleCarry): void {
  const body = carry.body ? w.unit(carry.body) : undefined
  if (carry.state === GRAPPLE.take) {
    if (!body || body.holder !== null || body.death?.phase !== 'body' || !inReach(u, body)) {
      say(w, u, 'NM')
      endGrapple(u, carry)
      return
    }
    requestPose(u, SEQ.carryBody, 1)
    body.holder = u.id
    carry.state = GRAPPLE.carrying
  }
  if (!body) return
  body.x = body.prevX = u.x
  body.y = body.prevY = u.y
  body.z = body.prevZ = u.z
  body.angle = u.angle
}

/**
 * AuGarfio's cancel (method 13, FUN_0042a950), when another action takes its place: carrying
 * the body, it puts it down (`placeBody`); if it does not fit, the game does nothing more and
 * keeps it (OURS, as the barrel: it says IM, or `kept`, and returns false). Put down, or not taken yet, it
 * stops, says NM, lets the animation go and is idle. Returns true when it carries nothing.
 */
export function putDownBody(w: Sim, u: Unit, kept: 'IM' | 'NM' = 'IM'): boolean {
  const carry = u.grapple
  if (!carry || carry.state === GRAPPLE.idle) return true
  const body = carry.body ? w.unit(carry.body) : undefined
  if (carry.state === GRAPPLE.carrying && body && body.holder === u.id && !placeBody(w, u, body)) {
    say(w, u, kept)
    return false
  }
  endOrder(u)
  say(w, u, 'NM')
  endGrapple(u, carry)
  return true
}

/** AuGarfio idle again (state 0): its animation and its claim go. */
export function endGrapple(u: Unit, carry: GrappleCarry): void {
  carry.state = GRAPPLE.idle
  carry.body = null
  u.pose = null
  u.arbiter?.release(grappleClaim(u))
}

/**
 * FUN_0042a490: for k = 0…7, at `k · 45°` (absolute angles, not from where the commando faces),
 * the first place where the body fits (FUN_00559ed0 with 0: only the ground and the walls). It
 * leaves the container there, shown, with the facing it had (MSGO_MOTOR_BORRAFISICA has
 * nothing to clear here). Returns whether it fitted.
 */
export function placeBody(w: Sim, u: Unit, body: Unit): boolean {
  for (let k = 0; k < 8; k++) {
    const place = fitsAt(w, u, body, k * 45, false, false)
    if (!place) continue
    putBodyAt(body, place)
    return true
  }
  return false
}

/** The body out of its container, lying at `place`. */
export function putBodyAt(
  body: Unit,
  place: { point: [number, number, number]; sector: number },
): void {
  const [x, y, z] = place.point
  body.x = body.prevX = x
  body.y = body.prevY = y
  body.z = body.prevZ = z
  body.sector = place.sector
  body.holder = null
}

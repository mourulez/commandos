// The pedestrian's simulator (SimPeaton, vtable 0x6dffdc): the step the physics moves a character
// by is not the motor's, but a velocity it keeps from tick to tick. The motor only asks
// (FUN_00461220 → FUN_004354e0); the simulator damps what it had, makes up what is missing along
// what was asked and mixes in what it ended the last tick with. Pure: no world, no randomness.

import type { ShapeContact } from './nav/obstacles'

/**
 * What the simulator keeps of a character between ticks (`sim+0x78`, `sim+0x90`, `sim+0xa4`,
 * `sim+0xb4`, `sim+0xbc`): its velocity, the one it ended the last tick with, whether its motor
 * asked to move and whether its bumper answers the walls (phase 4).
 */
export interface WalkerSim {
  /** The step of this tick, then the one that moved it (`sim+0x78`, `+0x7c`; u/tick). */
  vx: number
  vy: number
  /** Its turn this tick (`sim+0x84`), degrees: the motor's, clamped to ±MAX_TURN_PER_TICK. */
  turn: number
  /**
   * The velocity it ended the last tick with, after the contacts' pass (`sim+0x90`, `+0x94`):
   * the simulator's method 10 copies it there (FUN_00435d80) and its next step leans on it.
   */
  lastX: number
  lastY: number
  /**
   * The motor asked to move or turn this tick (`sim+0xa4`, FUN_004354e0). The contacts' pass
   * reads it through the bumper (`parachoques+0x20`, set by method 9, FUN_00460c70).
   */
  moving: boolean
  /**
   * The motor's mask of phases has phase 4 off (`sim+0xb4` = 0xfb): it is driving along a route
   * (`setPhaseMask`).
   */
  wallsOff: boolean
  /**
   * Phase 4 is still kept off after the mask turned it on again (bit 4 of `sim+0xbc`), until a
   * tick with no wall to stop the body.
   */
  wallsHeld: boolean
  /** A wall would have stopped the body this tick (bit 4 of `parachoques+0x28`). */
  wallTouched: boolean
  /**
   * What the contacts' pass asked of it for the next tick (`sim+0x68`, `+0x6c`, the step the
   * motor asks through, `[sim+0x8c]+0x2c`): methods 21 (`shove`, `standOff`) and 22
   * (`makeWay`) add to it after method 14 has emptied it, and the motor's next step adds to it in
   * turn (FUN_004354e0), so the next integration makes up the velocity along both
   * (`integrateWalker`).
   */
  pushX: number
  pushY: number
}

export function freshWalkerSim(): WalkerSim {
  return {
    vx: 0,
    vy: 0,
    turn: 0,
    lastX: 0,
    lastY: 0,
    moving: false,
    wallsOff: false,
    wallsHeld: false,
    wallTouched: false,
    pushX: 0,
    pushY: 0,
  }
}

/**
 * FUN_00460980(mask, 0), which the motor calls on every change of its state (FUN_004421c0 for the
 * commando's, FUN_004474e0 for MotorAndante): the mask is 0xfb, phase 4 off, while it drives along
 * a route (state 3 with sub-state 2, the destination or a cell, or 3, a point between sectors; or
 * going round, 4 or 5, from one of those), and 0xff otherwise. It goes to `sim+0xb4`, and the bits
 * it turns on (`& 0xe`) to `sim+0xbc`, which keeps the ones the new mask still has. Every state of
 * the motor copies `+0xb4` to `+0xb8` each tick (FUN_00461220), which method 9 (FUN_00460c70)
 * gives the bumper as the answers turned off: `parachoques+0x24 = ~sim+0xb8 | sim+0xbc`.
 */
export function setPhaseMask(sim: WalkerSim, route: boolean): void {
  sim.wallsHeld = !route && (sim.wallsOff || sim.wallsHeld)
  sim.wallsOff = route
}

/**
 * The bumper answers a wall that stops the body (ParachoquesPeaton method 3, FUN_00460de0): not
 * with bit 4 of `parachoques+0x24` on, when it answers 0 and the body goes on into the wall.
 */
export function answersWalls(sim: WalkerSim): boolean {
  return !sim.wallsOff && !sim.wallsHeld
}

/** `sim+0xc8`, set by the constructor (FUN_00461070) to the float 0.3 at 0x6dc05c. */
export const WALKER_DAMPING = 0.3
/**
 * FUN_00434fb0 mixes the velocity with the last one: `v = k·v + (1 − k)·last`, `k` the float 0.8
 * at 0x6dfa74 (passed by method 15). Only while `sim+0xa0` is 0, which method 10 always leaves.
 */
export const WALKER_KEEP = 0.8

/**
 * Whether the motor's request counts as moving (FUN_004354e0): a turn over 0.01° (0x6ddb50) or a
 * step whose |x| + |y| + |z| is over 0.015 (0x6dde98).
 */
export function asksToMove(dx: number, dy: number, turn: number): boolean {
  return Math.abs(turn) > 0.01 || Math.abs(dx) + Math.abs(dy) > 0.015
}

/**
 * SimPeaton method 15 (FUN_00461ae0), the velocity of the tick from the motor's step `(mx, my)`
 * and what the contacts asked on the last tick (`pushX`, `pushY`), added together:
 * 1. damped: `v ·= 0.3`, and nothing left if `|v|² < 0.01` (0x6ddfb8);
 * 2. integrated (FUN_00435110 → FUN_00437d00): the forces are none on flat ground (the gravity
 *    and the conveyor belts of method 13 are not in the plane); along the motor's step, the
 *    velocity is made up to it: if `v·m < |m|²` (and `|m|² > 0.0001`), `v += (1 − v·m/|m|²)·m`.
 *    A velocity that already goes faster that way is left as it is;
 * 3. mixed with the last one (FUN_00434fb0): `v = 0.8·v + 0.2·last`;
 * 4. nothing left if `|x| + |y| < 0.001` (0x6ddef0).
 * Walking straight on, it goes at the motor's speed; from a standstill it takes 0.8, 0.96,
 * 0.992… of it; with nothing asked it keeps 0.3·0.8 + 0.2 = 0.44 of what it had.
 * (`sim+0xd4`, which would zero it first, is only set by FUN_00461220 with its last argument, and
 * every motor of a pedestrian passes 0.)
 */
export function integrateWalker(sim: WalkerSim, mx: number, my: number): void {
  // The step asked for is the contacts' and the motor's together (FUN_004354e0 adds to it), and
  // method 14 empties it once integrated (FUN_00435a80).
  mx += sim.pushX
  my += sim.pushY
  sim.pushX = 0
  sim.pushY = 0
  let vx = sim.vx * WALKER_DAMPING
  let vy = sim.vy * WALKER_DAMPING
  if (vx * vx + vy * vy < 0.01) {
    vx = 0
    vy = 0
  }
  const m2 = mx * mx + my * my
  const along = vx * mx + vy * my
  if (Math.abs(m2) > 0.0001 && along < m2) {
    const k = 1 - along / m2
    vx += k * mx
    vy += k * my
  }
  vx = WALKER_KEEP * vx + (1 - WALKER_KEEP) * sim.lastX
  vy = WALKER_KEEP * vy + (1 - WALKER_KEEP) * sim.lastY
  if (Math.abs(vx) + Math.abs(vy) < 0.001) {
    vx = 0
    vy = 0
  }
  sim.vx = vx
  sim.vy = vy
}

/**
 * SimPeaton method 22 (FUN_00461560), on a pedestrian another one touches in the contacts' pass
 * (FUN_0043f4a0 calls it whatever the bumper answers): if its motor did not ask to move this tick
 * (`sim+0xa4`), it is asked to step aside, across the other's velocity `(vx, vy)` (its step of
 * the tick, the contact's `+0x24`): `t = (−vy, vx)`, plus `tie` on both axes when the two are
 * less than 0.1 apart (FUN_0043e170 leaves their centres in the contact's `+8` and `+0x14`), and
 * the step `k·t`, `k = 1/(0.3·|v| + 1)` (0x6dec48), `|v|` before the tie. Only while what it was
 * asked so far is under `k` long. Its side is the one away from where the other was heading:
 * against the contact's `+0x18`, `−(d·v)/(|d|² + dz²)·d` (`d` = this one − the other, the
 * divisor 1 if `|d|² ≤ 0.0001`), `t` is turned round if it goes with it.
 */
export function makeWay(
  sim: WalkerSim,
  vx: number,
  vy: number,
  dx: number,
  dy: number,
  dz: number,
  tie: number,
): void {
  if (sim.moving) return
  let tx = -vy
  let ty = vx
  const k = 1 / (0.3 * Math.sqrt(tx * tx + ty * ty) + 1)
  const plane = dx * dx + dy * dy
  if (plane < 0.01) {
    tx += tie
    ty += tie
  }
  if (sim.pushX * sim.pushX + sim.pushY * sim.pushY >= k * k) return
  const c = -(plane > 0.0001 ? 1 / (dz * dz + plane) : 1) * (dx * vx + dy * vy)
  if (tx * c * dx + ty * c * dy > 0) {
    tx = -tx
    ty = -ty
  }
  sim.pushX += k * tx
  sim.pushY += k * ty
}

/**
 * SimPeaton method 21 (FUN_00461910), on the pedestrian whose bumper answered a contact with
 * another pedestrian (priority 1, `+4` of its method 6): if its motor did not ask to move this
 * tick and its velocity, corrected by the contact, is under 0.1 (`|v|² < 0.01`, 0x6ddb50), it is
 * asked to get away from the other, 7.5 (0x6e0088) along `−d` (`d` = the other − this one;
 * `(tie, tie)` if `|dx| + |dy| < 0.01`). Its FUN_00435af0 does nothing between pedestrians: the
 * motor's method 34 (FUN_00446110, FUN_0044a370) and the shove (`shove`) are only for what has a
 * higher priority.
 */
export function standOff(sim: WalkerSim, dx: number, dy: number, tie: number): void {
  if (sim.moving || sim.vx * sim.vx + sim.vy * sim.vy >= 0.01) return
  if (Math.abs(dx) + Math.abs(dy) < 0.01) {
    dx = tie
    dy = tie
  }
  const f = 7.5 / Math.sqrt(dx * dx + dy * dy)
  sim.pushX -= f * dx
  sim.pushY -= f * dy
}

/** What gives a pedestrian the shove: a body of a higher priority, with its step of the tick. */
export interface Shover {
  x: number
  y: number
  radius: number
  vx: number
  vy: number
}

/** The most a shove moves, on top of the other's step (the double of `0x6ddeb0`). */
const SHOVE_REACH = 10

/**
 * The shove a contact with something of a higher priority gives a pedestrian (SimPeaton's method 21
 * → FUN_00435af0, if its method 27, FUN_00460ab0, says that `sim+0xc` is below the other's: any
 * vehicle, a barrel or a trap), whether it was moving or not: a step asked of the next tick that
 * takes it out of where the other will be (FUN_00438c80), `v` its step of this one:
 * - a circle or a vertex (FUN_004381b0): out from its centre, moved `v`, to both radii + 0.01 (a
 *   vertex has none). Nothing if it is that far already; right on it (`d² < 0.0001`), to a point
 *   up to 1 away on each axis, by the physics' generator (`random`, FUN_004363a0);
 * - an edge (`0x438381`): to its radius + 0.01 out from the edge moved `v`, where it is along it;
 * - inside a hull: as a circle, with the hull's centre and radius (its farthest vertex).
 * None if it goes towards the other's centre; and no longer than `|v|` + SHOVE_REACH.
 */
export function shove(
  sim: WalkerSim,
  body: { x: number; y: number; radius: number },
  contact: ShapeContact,
  other: Shover,
  random: () => number,
): void {
  const { vx, vy } = other
  let ox = 0
  let oy = 0
  if (contact.kind === 'edge') {
    const { nx, ny } = contact
    const out = (body.x - contact.x) * nx + (body.y - contact.y) * ny
    const push = vx * nx + vy * ny + body.radius + 0.01 - out
    ox = push * nx
    oy = push * ny
  } else {
    const centre = contact.kind === 'inside' ? other : contact
    const radius =
      contact.kind === 'vertex' ? 0 : contact.kind === 'circle' ? contact.radius : other.radius
    const reach = body.radius + radius + 0.01
    const dx = body.x - (centre.x + vx)
    const dy = body.y - (centre.y + vy)
    const d2 = dx * dx + dy * dy
    if (d2 >= reach * reach) return
    if (d2 < 0.0001) {
      ox = 1 - (2 * random()) / 32767 - dx
      oy = 1 - (2 * random()) / 32767 - dy
    } else {
      const k = reach / Math.sqrt(d2) - 1
      ox = k * dx
      oy = k * dy
    }
  }
  if ((other.x - body.x) * ox + (other.y - body.y) * oy > 0) return
  const most = Math.hypot(vx, vy) + SHOVE_REACH
  const length = Math.hypot(ox, oy)
  const k = length > most ? most / length : 1
  sim.pushX += k * ox
  sim.pushY += k * oy
}

/**
 * The end of the simulator's tick (method 10, FUN_00461c90 → FUN_00435d80), after the contacts'
 * pass: `sim+0xbc` keeps only the bits the bumper met this tick (`&= parachoques+0x28`, which
 * method 9 clears and method 3 marks with 4 for a wall that would stop the body, answered or
 * not), and the velocity is kept as the last one. Returns whether the tick was stuck: no attempt
 * of the step was valid (`blocked`, `+0xa8`), or the motor asked to move and nothing is left of
 * the step (`|v|² < 0.0001`, 0x6ddec0, and a turn under 0.01°).
 */
export function closeWalkerTick(sim: WalkerSim, blocked: boolean): boolean {
  sim.wallsHeld = sim.wallsHeld && sim.wallTouched
  sim.wallTouched = false
  sim.lastX = sim.vx
  sim.lastY = sim.vy
  const stuck =
    blocked ||
    (sim.moving && sim.vx * sim.vx + sim.vy * sim.vy < 0.0001 && Math.abs(sim.turn) < 0.01)
  sim.moving = false
  return stuck
}

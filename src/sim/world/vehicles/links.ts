// The patrols' links (acPatrulla): what a behaviour asks of the World to get its character into and
// out of a vehicle or a house, and to know it has arrived.

import { chooseSeat } from '../../craft'
import { vehicleStop } from '../../vehicle'
import { enterHouse, houseFull, leaveHouse, standingHouse } from '../houses'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { board, BOARD_REACH, boardingPoint, craftOf } from './boarding'
import { exitPoint, leaveCraft } from './exits'
import { drivable, touchesCraft } from './hulls'

/**
 * acPatrulla's link (FUN_00516230): it only gets into an element nearer than this (the float
 * 40000 at 0x6ebea0, squared).
 */
export const LINK_REACH = 200

/**
 * Whether the unit's motor has reported the point reached (MSGA_MOTOR_PUNTOALCANZADO, which
 * acPatrulla takes when its point is the leg's, FUN_00517cd0): a vehicle's, when it stopped
 * nearer than its speed (`stepVehicle`); a walker's, when its GOTO to the point was the last
 * one it reported reached (MotorAndante, `gotoOrder`, `seekGoto`).
 */
export function arrivedAt(w: Sim, u: Unit, x: number, y: number): boolean {
  // In a vehicle, the patrol hears the vehicle's motor (it sent it the point).
  const v = u.vehicle ?? (u.aboard && craftOf(w, u.aboard)?.c.vehicle)
  if (v) {
    const reached = v.reached
    return reached !== null && reached[0] === x && reached[1] === y
  }
  const reached = u.goto.reached
  return reached !== null && reached[0] === x && reached[1] === y
}

/** In a vehicle or a house (`bicho+0x138`), as acPatrulla asks. */
export function inside(u: Unit): boolean {
  return u.aboard !== null || u.house !== null
}

/**
 * acPatrulla's link to get into an element (FUN_00516230): the element of the point's `.CONT`
 * (a vehicle the unit can get into, or a house) within LINK_REACH of it answers MSGA_PUEDO_SUBIR
 * with where to go to get in: a vehicle's boarding point (`boardingPoint`), a house's
 * `.XYZENTRADA`. Null: none, too far, or no seat for it.
 */
export function linkEntry(
  w: Sim,
  u: Unit,
  name: string,
): { point: [number, number]; house: boolean } | null {
  const o = w.object(name)
  const h = standingHouse(w, name)
  const at = o ?? (h && { x: h.entry[0], y: h.entry[1] })
  if (!at || (u.x - at.x) ** 2 + (u.y - at.y) ** 2 >= LINK_REACH * LINK_REACH) return null
  if (o?.craft) {
    if (!u.rider || !drivable(o) || !chooseSeat(o.craft, u.rider.skills)) return null
    const point = boardingPoint(w, u, o)
    return point && { point, house: false }
  }
  return h ? { point: [h.entry[0], h.entry[1]], house: true } : null
}

/**
 * Getting into the element of a link once on its way (acUsaHab, as the point the link gave is
 * reached: OURS, within reach of it, as a commando's `stepBoard`; and a vehicle, as soon as it
 * touches it): it boards the vehicle or goes into the house. Returns whether it is in.
 */
export function linkEnter(
  w: Sim,
  u: Unit,
  name: string,
  point: readonly [number, number],
): boolean {
  if (inside(u)) return true
  const o = w.object(name)
  const near = Math.hypot(point[0] - u.x, point[1] - u.y) <= BOARD_REACH + u.radius
  if (!near && !(o && touchesCraft(u, o))) return false
  if (o?.craft) {
    board(w, u, o, o.craft)
    return u.aboard !== null
  }
  const h = standingHouse(w, name)
  if (!h || houseFull(w, h)) return false
  enterHouse(u, h)
  return true
}

/**
 * acPatrulla's link out (FUN_00516070): MSGO_MOTOR_PARAR to the vehicle it is in, unless the
 * point has `.CASA`.
 */
export function linkStop(w: Sim, u: Unit, house: boolean): void {
  const craft = u.aboard && craftOf(w, u.aboard)
  if (craft && !house) {
    craft.c.order = null
    vehicleStop(craft.c.vehicle)
  }
}

/**
 * MSGA_PUEDO_BAJAR (FUN_0053a0d0), which acPatrulla asks every tick of its link out: out of the
 * vehicle where `exitPoint` finds room (without waiting for it to stop: only auUsarVehiculo
 * does), or out of the house at its `.XYZSALIDA`. Returns whether it got out.
 */
export function linkLeave(w: Sim, u: Unit): boolean {
  if (u.aboard) {
    const craft = craftOf(w, u.aboard)
    const place = craft && exitPoint(w, u, u.aboard, craft, false)
    if (!place) return false
    leaveCraft(w, u, u.aboard, false, place)
    return true
  }
  const h = standingHouse(w, u.house)
  if (!h) return false
  leaveHouse(w, u, h.exit)
  return true
}

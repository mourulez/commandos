// What the characters leave behind: the marks in the snow, the logical footprints and the wakes.

import { inCustody } from '../custody'
import { leaveFootprint } from '../footprints'
import { DEEP_WATER } from '../nav/navMesh'
import type { WorldObject } from '../objects'
import { ageTrail, leaveTrail } from '../trail'
import { createWake, stepWake, type WakeParams, type WakeState } from '../wake'
import type { Sim } from './internals'
import type { Unit } from './unit'

/**
 * The ones that carry AcPisar leave their marks in the snow; the manager ages them after the
 * characters' actions, once per tick (FUN_0059bad0).
 */
export function leaveFootprints(w: Sim): void {
  const marks = w.footprints
  if (!marks) return
  for (const u of w.units)
    if (u.footprints && !u.aboard && !u.house && !u.climb?.motor)
      leaveFootprint(u.footprints, u, w.mesh.sectors[u.sector], marks)
  for (const pool of marks.pools) pool.tick()
}

/** The logical footprints: the old ones age, the commandos leave new ones. */
export function leaveTrails(w: Sim): void {
  ageTrail(w.trail)
  for (const u of w.units) {
    // Nor a detained one (FUN_004fbc80, `*(bicho+0x180)`).
    if (inCustody(u.custody)) continue
    if (!u.trail || u.death || u.holder !== null || u.aboard || u.house || u.climb?.motor) continue
    const print = leaveTrail(u.trail, u, w.mesh.sectors[u.sector]?.typeId)
    if (print) w.trail.push(print)
  }
}

export function makeWake(w: Sim, params: WakeParams): WakeState {
  const wake = createWake(params, w.particlesMade)
  w.particlesMade += wake.count
  return wake
}

/**
 * Where the wake comes out (FUN_005225a0): the unit's place in whole map pixels, only on deep
 * water (`*bicho+0xe4` = 3). The game also asks that it is in no habitáculo (`bicho+0x138`):
 * nobody boards one here. Null: the emitter stays where it was.
 */
function wakeEmitter(w: Sim, u: Unit): readonly [number, number] | null {
  if (!w.project || w.mesh.sectors[u.sector]?.typeId !== DEEP_WATER) return null
  const [x, y] = w.project(u.x, u.y, u.z)
  return [Math.trunc(x), Math.trunc(y)]
}

/**
 * Where an object's wake comes out (FUN_005225a0): as a unit's, on deep water, and only on the
 * map.
 */
function objectWakeEmitter(w: Sim, o: WorldObject): readonly [number, number] | null {
  if (!w.project || o.holder !== null || !o.shown) return null
  if (w.mesh.sectors[o.sector]?.typeId !== DEEP_WATER) return null
  const [x, y] = w.project(o.x, o.y, o.z)
  return [Math.trunc(x), Math.trunc(y)]
}

/** The wakes, with the other actions (ASSUMPTION: like AcPisar, after the move). */
export function stepWakes(w: Sim): void {
  for (const u of w.units) if (u.wake) stepWake(u.wake, wakeEmitter(w, u), u.angle)
  for (const o of w.objects) if (o.wake) stepWake(o.wake, objectWakeEmitter(w, o), o.angle)
}

// The knife (ClassAUAcuchillar): going for the soldier and stabbing him.

import { inReach } from '../../objects'
import { endVerbAction, type VerbAction, type VerbResult } from '../../verbAction'
import { say } from '../actions'
import { angleTo } from '../angles'
import { impact, KNIFE_IMPACT } from '../impacts/impact'
import type { Sim } from '../internals'
import { requestPose, SEQ } from '../poses'
import type { Unit } from '../unit'
import { endOrder } from '../walking/motor'
import { chase, walkOrder } from '../walking/route'
import type { VerbMechanic } from './mechanic'

/**
 * ClassAUAcuchillar's states (`+0x160`): 1 idle, 3 going for the soldier, 5 stabbing. (2, walking
 * to a point with the knife out, is not used: OURS, a tap with the knife on no soldier is a walk.)
 */
export const KNIFE = { idle: 1, chase: 3, stab: 5 } as const

/** The tick of ClassAUAcuchillar's animation that strikes (FUN_0041f570: the counter at 6). */
const KNIFE_STRIKE_TICK = 6

/**
 * A soldier the knife can go for (OURS): alive, on foot and on the map, and not a commando nor
 * a vehicle. The game does not look at who it is.
 */
function knifeTarget(w: Sim, id: string | null | undefined, u: Unit): Unit | null {
  const s = id ? w.unit(id) : undefined
  if (!s || s === u || s.kit || s.vehicle || s.deathCharisma === null) return null
  return s.death || s.holder !== null ? null : s
}

/**
 * ClassAUAcuchillar's start on a soldier (its method 4 with MSGA_ACTUASOBREELEMENTO,
 * FUN_0041f180): the knife out (MSGA_ARMA_DESENFUNDADA), it goes for him (method 25,
 * FUN_0041eab0), saying MV as it does not run (OURS: the double tap does not reach an armed
 * verb), and state 3. On no soldier, it is over: the commando walks to the point (`KNIFE_VERB`).
 */
function startKnife(w: Sim, u: Unit, action: VerbAction): void {
  const s = knifeTarget(w, action.target?.unit, u)
  if (!s) {
    endVerbAction(action)
    return
  }
  action.unit = s.id
  action.state = KNIFE.chase
  say(w, u, 'MV')
  if (!inReach(u, s)) chase(w, u, s)
}

/**
 * One tick of ClassAUAcuchillar (method 3, FUN_0041f570), by its state:
 * - 3, going for him: dying or dead (`bicho+0x228 & 0x1000`), or gone, it is over. Within reach
 *   of the hand (FUN_0055aca0), it turns to him at once (FUN_00616ef0), stops, plays
 *   SACACUCHILLO forwards (priority 6, once), counter 0, state 5. Otherwise it goes on after him
 *   (`chase`); the walk over without getting there, it says NM and is over (INFERRED: the bit
 *   `0x20` of FUN_0041e4e0).
 * - 5, stabbing: the counter goes up; at 6 it stabs (FUN_0041edc0: MSGA_IMPACTO of type 7 and
 *   power 120, KNIFE_IMPACT); once it has counted as many as SACACUCHILLO lasts (`bicho+0x3d0`, 13
 *   ticks: 14 in all), it stabs if it had not, and is over.
 *
 * Over (FUN_0041ed10), it is idle and lets the animation go. Returns whether it is over.
 */
function stepKnife(w: Sim, u: Unit, action: VerbAction): boolean {
  const s = action.unit ? w.unit(action.unit) : undefined
  if (action.state === KNIFE.chase) {
    if (!s || s.death || s.holder !== null) return overKnife(u, action)
    if (inReach(u, s)) {
      const angle = angleTo(u, s.x, s.y)
      u.angle = u.heading = angle
      u.turnTo = angle
      endOrder(u)
      requestPose(u, SEQ.knife, 1)
      action.ticks = 0
      action.state = KNIFE.stab
      return false
    }
    if (u.path.length === 0) {
      say(w, u, 'NM')
      return overKnife(u, action, 'NM')
    }
    chase(w, u, s)
    return false
  }
  if (action.state !== KNIFE.stab) return overKnife(u, action)
  const counted = action.ticks++
  const duration = Math.trunc(Math.abs(u.sequences[SEQ.knife]?.duration ?? 0))
  if (counted < duration) {
    if (action.ticks === KNIFE_STRIKE_TICK) stab(w, u, action)
    return false
  }
  stab(w, u, action)
  return overKnife(u, action)
}

/** FUN_0041edc0: the knife's impact on its soldier, and no soldier any more. */
function stab(w: Sim, u: Unit, action: VerbAction): void {
  const s = action.unit ? w.unit(action.unit) : undefined
  action.unit = null
  if (s) impact(w, s, { ...KNIFE_IMPACT, from: u.id })
}

/**
 * ClassAUAcuchillar is over (FUN_0041ed10): FUN_00403ea4 on the motor (INFERRED: it stops and
 * stands), `endKnife`, and the verb ends.
 */
function overKnife(u: Unit, action: VerbAction, result: VerbResult = 'done'): boolean {
  endOrder(u)
  endKnife(u, action)
  endVerbAction(action, result)
  return true
}

/** ClassAUAcuchillar idle (state 1): no soldier, its animation let go. */
function endKnife(u: Unit, action: VerbAction): void {
  u.pose = null
  action.unit = null
  action.ticks = 0
  action.state = KNIFE.idle
}

/**
 * Cancelled, it stops and puts its animation away (FUN_0041f080), before it strikes with no blow.
 * On no soldier, the tap is a point to walk to (OURS).
 */
export const KNIFE_VERB: VerbMechanic = {
  start: startKnife,
  step: stepKnife,
  cancel: (_w, u, action) => {
    endOrder(u)
    endKnife(u, action)
  },
  missed: (w, u, target) => walkOrder(w, u, target.x, target.y),
}

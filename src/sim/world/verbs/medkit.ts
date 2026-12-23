// The first-aid kit (ClassAUBotiquin): going to the wounded one and injecting him. Any commando
// whose MIS gives him the verb; docs/motor/verbos.md §1.4.

import { inReach } from '../../objects'
import { endVerbAction, type VerbAction, type VerbTarget } from '../../verbAction'
import { applyDose } from '../../verbs'
import { say, verbClaim } from '../actions'
import type { Sim } from '../internals'
import { requestPose, sequenceTicks, setSequence } from '../poses'
import type { Unit } from '../unit'
import { endOrder } from '../walking/motor'
import { chase, walkOrder } from '../walking/route'
import type { VerbMechanic } from './mechanic'

/**
 * ClassAUBotiquin's states (`+0x160`): 1 idle, 3 going for the wounded, 4 injecting. (2, walking
 * to a point, is not used: the tap ends the action and is a walk.)
 */
export const MEDKIT = { idle: 1, chase: 3, inject: 4 } as const

/** The animation it asks for. Only the spy's ANM has it: the others inject with none. */
const SYRINGE = 'JERINGA'
/** The count of its ticks at which the dose goes in (FUN_00421d90). */
const DOSE_TICK = 10

/** A character on foot and on the map: the ones the action can go for. */
function onMap(w: Sim, id: string | null | undefined): Unit | null {
  const s = id ? w.unit(id) : undefined
  if (!s || s.vehicle || s.gone || s.holder !== null || s.aboard || s.house !== null) return null
  return s
}

/**
 * One it can inject: alive and with energy missing. The game looks at the energy only, not at the
 * side: a soldier too. Refusing the dead is OURS (the game does not look).
 */
function wounded(w: Sim, id: string | null | undefined): Unit | null {
  const s = onMap(w, id)
  if (!s?.energy || s.death || s.energy.current >= s.energy.max) return null
  return s
}

/** ClassAUBotiquin's MSGA_ACTUASOBREELEMENTO on a wounded one: it goes to him, saying MV. */
function goFor(w: Sim, u: Unit, action: VerbAction, s: Unit): void {
  u.pose = null
  action.unit = s.id
  action.ticks = 0
  action.state = MEDKIT.chase
  say(w, u, 'MV')
  if (s !== u && !inReach(u, s)) chase(w, u, s)
}

function start(w: Sim, u: Unit, action: VerbAction): void {
  const s = wounded(w, action.target?.unit)
  if (s) goFor(w, u, action, s)
  else endVerbAction(action)
}

/**
 * On no one it can inject, the tap is a walk: to the character there, as the game goes up to any
 * element, or to the point. On himself, whole, he stays.
 */
function missed(w: Sim, u: Unit, target: VerbTarget): void {
  if (target.unit === u.id) return
  const s = onMap(w, target.unit)
  walkOrder(w, u, s?.x ?? target.x, s?.y ?? target.y)
}

/**
 * One tick of ClassAUBotiquin (FUN_00421d90), by its state:
 * - 3, going for him: within reach of the hand (FUN_0055aca0; himself always is), it stops,
 *   stands up, asks for JERINGA, counter 0, state 4. It does not turn to him. Otherwise it goes
 *   on after him; the walk over without getting there, it says NM and is over (INFERRED).
 * - 4, injecting: the counter goes up while it has not passed what JERINGA lasts
 *   (`bicho+0x3d0`, 0 without it); at 10 the dose goes in. Past it, the dose goes in if it had
 *   not, and it is over. Where he is now does not matter any more.
 */
function step(w: Sim, u: Unit, action: VerbAction): boolean {
  if (action.state === MEDKIT.chase) {
    const s = onMap(w, action.unit)
    // OURS: gone from the map or dead on the way, it gives up.
    if (!s || s.death) return over(u, action)
    if (s === u || inReach(u, s)) {
      endOrder(u)
      u.turnTo = null
      // FUN_0055fde0's last argument: the crouch is cleared at once.
      u.crouched = false
      u.transition = null
      requestPose(u, SYRINGE, 1)
      if (u.pose) setSequence(u, SYRINGE)
      action.ticks = 0
      action.state = MEDKIT.inject
      return false
    }
    if (u.path.length === 0) {
      say(w, u, 'NM')
      return over(u, action, 'NM')
    }
    chase(w, u, s)
    return false
  }
  if (action.state !== MEDKIT.inject) return over(u, action)
  const duration = sequenceTicks(u, SYRINGE)
  const counted = action.ticks++
  if (counted <= duration) {
    if (action.ticks === DOSE_TICK) dose(w, u, action)
    return false
  }
  // The counter passed 10 on its way only if JERINGA lasts 9 or more.
  if (duration + 1 < DOSE_TICK) dose(w, u, action)
  return over(u, action)
}

/** FUN_004215f0 on the one it injects, if he is still alive. */
function dose(w: Sim, u: Unit, action: VerbAction): void {
  const s = action.unit ? w.unit(action.unit) : undefined
  if (u.kit && s?.energy && !s.death) applyDose(u.kit, s.energy)
}

/** Idle (state 1): no one, the animation let go. */
function idleKit(u: Unit, action: VerbAction): void {
  u.pose = null
  action.unit = null
  action.ticks = 0
  action.state = MEDKIT.idle
}

function over(u: Unit, action: VerbAction, result: 'done' | 'NM' = 'done'): boolean {
  endOrder(u)
  idleKit(u, action)
  endVerbAction(action, result)
  return true
}

/**
 * A tap on the ground with it under way: the same action takes it (MSGA_ACTUASOBREPUNTO) and
 * walks there, whatever it was doing, with no NM. Here it ends, silent, and the tap walks.
 */
export function dropMedkit(u: Unit): void {
  const action = u.verb
  if (!u.kit || !action || action.phase === 'end') return
  over(u, action)
  u.arbiter?.release(verbClaim(u, action.verb))
  u.kit.running = null
}

export const MEDKIT_VERB: VerbMechanic = {
  start,
  step,
  // Method 13 (FUN_00421580): it stops and lets the animation go, saying NM unless injecting.
  cancel: (w, u, action) => {
    if (action.state !== MEDKIT.inject) say(w, u, 'NM')
    endOrder(u)
    idleKit(u, action)
  },
  // Its method 4 again: another one to go for.
  aim: (w, u, action, target) => {
    const s = wounded(w, target.unit)
    if (s) {
      endOrder(u)
      goFor(w, u, action, s)
    } else {
      dropMedkit(u)
      missed(w, u, target)
    }
  },
  missed,
}

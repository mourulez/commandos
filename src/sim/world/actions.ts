// What all the commandos' actions share: their claims on the motor, the lines they say, and how an
// action that starts outside the interface becomes the commando's.

import { CHARISMA, type MotorClaim } from '../arbiter'
import type { VerbAction, VerbResult } from '../verbAction'
import { verbDef, type VerbId, verbPriority } from '../verbs'
import type { Sim } from './internals'
import type { Unit } from './unit'

/** A line the world asks a commando to say (the game's FUN_0055f9a0), for the engine's voices. */
export interface Said {
  unit: string
  /**
   * `MV` when a walk starts; `NM` and `IM` for the actions' starts, ends and failures; `SD` when it
   * is hurt and `DI` when it dies of it (FUN_00513210).
   */
  line: 'MV' | 'SD' | 'DI' | Exclude<VerbResult, 'done'>
}

/** The commando says a line (FUN_0055f9a0): the engine takes it with `takeSaid`. */
export function say(w: Sim, u: Unit, line: Said['line']): void {
  w.said.push({ unit: u.id, line })
}

/** The unit's claim on the motor for its action `name` (always the same object). */
export function claimOf(u: Unit, name: string, priority: number): MotorClaim {
  let claim = u.claims.get(name)
  if (!claim) {
    claim = { name, priority }
    u.claims.set(name, claim)
  }
  return claim
}

/** The commando's `auGoto`: what a player's walking order runs with. */
export function gotoClaim(u: Unit): MotorClaim {
  return claimOf(u, 'auGoto', u.kit?.charisma.AUGOTO ?? CHARISMA.player)
}

/** The claim a verb's action makes on the motor: its action's `.CARISMA`. */
export function verbClaim(u: Unit, verb: VerbId): MotorClaim {
  return claimOf(u, verbDef(verb).action ?? verb, verbPriority(u.kit!, verb, CHARISMA.player))
}

/**
 * An action started outside the interface (by the hand, or by an element's answer) becomes the
 * commando's (FUN_00560100): it takes the motor from the hand's, and no verb of the interface is
 * running.
 */
export function becomeAction(u: Unit, action: VerbAction): void {
  u.arbiter?.release(verbClaim(u, 'MANO'))
  u.arbiter?.claim(verbClaim(u, action.verb))
  u.verb = action
  if (u.kit) u.kit.running = null
}

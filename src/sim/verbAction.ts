// A verb being carried out: one instance per order, with its phase and its result, as the game's
// player actions keep them (ClassAUDisparar's state at `+0x28`: go to the place, draw, aim, act and
// finish). Only the posture does anything yet; every other verb is a stub that ends at once.

import { verbDef, type VerbId } from './verbs'

/** Where a verb is aimed: a point of the map, and the character there if the tap hit one. */
export interface VerbTarget {
  x: number
  y: number
  unit: string | null
}

/** Its phases. Only `act` and `end` are used yet. */
export type VerbPhase = 'approach' | 'draw' | 'aim' | 'act' | 'end'

/**
 * How it ended: done, or failed. The game's failures say the `NM` line (it cannot get there) or
 * the `IM` one (it cannot do it); voices.ts has both for when there are failures.
 */
export type VerbResult = 'done' | 'NM' | 'IM'

export interface VerbAction {
  readonly verb: VerbId
  readonly target: VerbTarget | null
  /** The world's tick it started in. */
  readonly tick: number
  phase: VerbPhase
  result: VerbResult | null
  /** Not modelled yet: it ends in the tick it starts, with no effect. */
  readonly stub: boolean
}

/** The posture's verbs: the only ones that do something. */
export const isPostureVerb = (verb: VerbId) => verbDef(verb).slotGroup === 'posture'

export function startVerbAction(verb: VerbId, target: VerbTarget | null, tick: number): VerbAction {
  return { verb, target, tick, phase: 'act', result: null, stub: !isPostureVerb(verb) }
}

/**
 * One tick of the action. `busy`: its effect is still under way (the posture's transition). A
 * stub, or an action whose effect is over, ends done. Returns whether it is over.
 */
export function stepVerbAction(action: VerbAction, busy: boolean): boolean {
  if (action.phase !== 'end' && (action.stub || !busy)) {
    action.phase = 'end'
    action.result = 'done'
  }
  return action.phase === 'end'
}

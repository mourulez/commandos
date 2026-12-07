// A verb being carried out: one instance per order, with its phase and its result, as the game's
// player actions keep them (ClassAUDisparar's state at `+0x28`: go to the place, draw, aim, act and
// finish). The posture, camouflage and the diving suit do something; every other verb is a stub
// that ends at once.

import { verbDef, type VerbId } from './verbs'

/** Where a verb is aimed: a point of the map, and the character there if the tap hit one. */
export interface VerbTarget {
  x: number
  y: number
  unit: string | null
}

/**
 * Its phases. `approach`, `draw` and `aim` are not used yet. `hold`: its effect lasts until
 * something cancels it (camouflaged, diving), as the game's action stays the bicho's current one.
 */
export type VerbPhase = 'approach' | 'draw' | 'aim' | 'act' | 'hold' | 'end'

/**
 * How it ended: done, or failed. The game's failures say the `NM` line (it cannot get there) or
 * the `IM` one (it cannot do it); the world says them when the game does.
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
  /**
   * The action's own state, for the verbs that keep one (ClassAUCamuflarse `+0x28`: 1 asks for
   * the animation, 7 waits for it, 4 hides, 5 hidden); 0 for the others.
   */
  state: number
  /** Ticks counted in its state (ClassAUCamuflarse `+0x34`). */
  ticks: number
}

/** The verbs that do something: the posture, camouflage and the diving suit. */
export const MODELLED_VERBS: ReadonlySet<VerbId> = new Set<VerbId>([
  'AGACHARSE',
  'LEVANTARSE',
  'CAMUFLARSE',
  'TRAJEBUZO',
])

/** The posture's verbs. */
export const isPostureVerb = (verb: VerbId) => verbDef(verb).slotGroup === 'posture'

export function startVerbAction(verb: VerbId, target: VerbTarget | null, tick: number): VerbAction {
  return {
    verb,
    target,
    tick,
    phase: 'act',
    result: null,
    stub: !MODELLED_VERBS.has(verb),
    state: 0,
    ticks: 0,
  }
}

/** Ends the action with this result (nothing if it had ended). */
export function endVerbAction(action: VerbAction, result: VerbResult = 'done'): void {
  if (action.phase === 'end') return
  action.phase = 'end'
  action.result = result
}

/**
 * One tick of an action with no state of its own (the posture, the stubs). `busy`: its effect is
 * still under way (the posture's transition). A stub, or an action whose effect is over, ends
 * done. Returns whether it is over.
 */
export function stepVerbAction(action: VerbAction, busy: boolean): boolean {
  if (action.phase !== 'end' && (action.stub || !busy)) endVerbAction(action)
  return action.phase === 'end'
}

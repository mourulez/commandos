// A verb being carried out: one instance per order, with its phase and its result, as the game's
// player actions keep them (ClassAUDisparar's state at `+0x28`: go to the place, draw, aim, act and
// finish). The posture, camouflage, the diving suit, the decoy and the hand on a decoy do
// something; every other verb is a stub that ends at once.

import { verbDef, type VerbId } from './verbs'

/**
 * Where a verb is aimed: a point of the map, and the character or the object there if the tap
 * hit one.
 */
export interface VerbTarget {
  x: number
  y: number
  unit: string | null
  /** An object of the world (`World.objects`): the decoy the hand picks up. */
  object?: string | null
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
   * the animation, 7 waits for it, 4 hides, 5 hidden; AuManejaSegnuelo `+0x38`; ClassAUCoger
   * `+0x160`); 0 for the others.
   */
  state: number
  /** Ticks counted in its state (ClassAUCamuflarse `+0x34`, ClassAUCoger `+0x174`). */
  ticks: number
  /** The object it handles: AuManejaSegnuelo's entry (`+0x30`), ClassAUCoger's element (`+0x178`). */
  object: string | null
  /**
   * The character it goes for: ClassAUAcuchillar's soldier (`+0x174`), ClassAUCoger's body
   * (`+0x17c`).
   */
  unit: string | null
  /** The facing it waits for, degrees (AuManejaSegnuelo `+0x48`, ClassAUCoger `+0x170`). */
  angle: number
}

/**
 * The verbs that do something: the posture, camouflage, the diving suit, the decoy, the raft, the
 * time bomb, the trap and the knife.
 */
export const MODELLED_VERBS: ReadonlySet<VerbId> = new Set<VerbId>([
  'AGACHARSE',
  'LEVANTARSE',
  'CAMUFLARSE',
  'TRAJEBUZO',
  'SEGNUELO',
  'ACTSENUELOOFF',
  'ACTSENUELOON',
  'BALSA',
  'BOMBATIEMPO',
  'CEPO',
  'CUCHILLO',
])

/** The posture's verbs. */
export const isPostureVerb = (verb: VerbId) => verbDef(verb).slotGroup === 'posture'

/** The verbs of AuManejaSegnuelo: dropping the decoy and its switch. */
export const isDecoyVerb = (verb: VerbId) => verbDef(verb).action === 'auManejaSegnuelo'

/**
 * A new action. The hand does something only on an object (it goes and picks it up) or on a body,
 * which the world tells (`body`); on anything else it is a stub.
 */
export function startVerbAction(
  verb: VerbId,
  target: VerbTarget | null,
  tick: number,
  body = false,
): VerbAction {
  return {
    verb,
    target,
    tick,
    phase: 'act',
    result: null,
    stub: !MODELLED_VERBS.has(verb) && !(verb === 'MANO' && (target?.object || body)),
    state: 0,
    ticks: 0,
    object: null,
    unit: null,
    angle: 0,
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

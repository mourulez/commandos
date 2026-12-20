// A verb being carried out: one instance per order, with its phase and its result, as the game's
// player actions keep them (ClassAUDisparar's state at `+0x28`: the weapon out, aiming, cooling
// down). The verbs of MODELLED_VERBS, and the hand on an object or a body, do something; every
// other verb is a stub that ends at once.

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
  /**
   * The facing it waits for, degrees (AuManejaSegnuelo `+0x48`, ClassAUCoger `+0x170`,
   * ClassAUDisparar `+0xe8`).
   */
  angle: number
  /** ClassAUDisparar's own fields, while the weapon is out; null for the other verbs. */
  weapon: WeaponHold | null
}

/** ClassAUDisparar's fields besides its state (`+0x28`), counter (`+0xec`) and angle (`+0xe8`). */
export interface WeaponHold {
  /** `+0x104`: ticks of drawing it left. */
  drawing: number
  /** `+0xfc`: ticks of cooling down left. */
  cooldown: number
  /** `+0x2c`: the shot pending: at an element (types 1, 3…) or at a point (2, 4…); null, none. */
  shot: 'element' | 'point' | null
  /** `+0xf0..+0xf8`: the point aimed at. */
  point: [number, number, number] | null
  /** The submachine gun's burst under way (`+0x108`, state 5); null: none. */
  burst: Burst | null
}

/**
 * The submachine gun's burst (`ClassAUDisparar+0x108`, FUN_005cfdf0 and FUN_005d4100): how many
 * bullets are left (`+0x20`) of how many (`+0x1c`), the vector from the shooter to the next one's
 * end (`+0x08`, `+0x0c`) and its height (`+0x10`), what it turns between bullets (`+0x14`, `+0x18`:
 * its sine and cosine, as degrees here), what the target moved in the last tick (`+0x30`, `+0x34`)
 * and the jitter's random numbers (`+4`).
 */
export interface Burst {
  left: number
  readonly rounds: number
  offset: [number, number]
  readonly z: number
  readonly step: number
  readonly velocity: readonly [number, number]
  seed: number
}

/**
 * The verbs that do something: the posture, camouflage, the diving suit, the decoy, the raft, the
 * time bomb, the trap, the knife, the pistol, the submachine gun and getting out of a vehicle.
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
  'PISTOLA',
  'METRALLETA',
  'BARCA',
  'CAMION',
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
    weapon: null,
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

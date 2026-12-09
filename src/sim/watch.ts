// AcVigilar in calm: the head of the vision sweeps from side to side while the body stays still,
// and with an elliptic vision the range shrinks as the head turns. Only the vision moves: the
// sprite does not change. See docs/motor/vision.md.

import type { VisionState } from './vision'

/** What AcVigilar is set up with (EntityWatch). */
export interface WatchParams {
  /** Degrees to each side; 0 does not sweep. */
  sweep: number
  /** Ticks of a whole sweep; 0 does not sweep. */
  period: number
  elliptic: boolean
}

export interface WatchState extends WatchParams {
  /** The sweep's clock (`+0x18`), one up every tick. */
  clock: number
}

/** AcVigilar's start of the clock (FUN_0053cb90): `(T[sum of the name's chars & 15] + 20) · 5`. */
const CLOCK_TABLE = [0, 4, 3, 0, 2, 1, 1, 4, 2, 0, 2, 4, 2, 0, 3, 1] as const

/**
 * The game's difficulty (`ClassEngineJuego+0x54`, `SKILL`): 1, as its constructor leaves it
 * (`0x599233`). With 2 the vision is never elliptic; with 0 an elliptic range is a quarter
 * shorter.
 */
export const SKILL = 1

/** The bicho's name seeds where its sweep starts, so soldiers do not sweep together. */
export function createWatch(params: WatchParams, name: string): WatchState {
  let sum = 0
  // The game adds the name's chars as signed bytes, then keeps the remainder of 16.
  for (const byte of new TextEncoder().encode(name)) sum += byte > 127 ? byte - 256 : byte
  const index = ((sum % 16) + 16) % 16
  return { ...params, clock: (CLOCK_TABLE[index]! + 20) * 5 }
}

/**
 * One tick of AcVigilar in calm (FUN_0053da10 → FUN_0053d8b0): the clock goes up and, if it
 * sweeps, aims the head at `sin(2π · (clock mod period) / period) · sweep` and sets the range
 * for that angle (FUN_0053cd60), which MSGO_VISTA_SETANGCABEZA_CHANGEMOD hands to the vision.
 */
export function stepWatch(watch: WatchState, vision: VisionState, skill = SKILL): void {
  watch.clock = (watch.clock + 1) >>> 0
  if (watch.period <= 0 || watch.sweep <= 0) return
  const phase = watch.clock % watch.period
  const angle = Math.fround(Math.sin((phase * 2 * Math.PI) / watch.period) * watch.sweep)
  vision.headTarget = normalize(angle)
  vision.range = sweepRange(vision.baseRange, angle, watch.elliptic, skill)
}

/**
 * The range for a head turned `angle` degrees (FUN_0053cd60): the base one, or with an elliptic
 * vision (and a skill other than 2) the ellipse with the base range ahead and a third of it to
 * the sides, `a·b / √(b²·cos² + a²·sin²)`, a quarter shorter with skill 0.
 */
export function sweepRange(range: number, angle: number, elliptic: boolean, skill = SKILL) {
  if (!elliptic || skill === 2) return range
  const a = range
  const b = range / 3
  const rad = angle * 0.017453292519943295
  const r = (a * b) / Math.sqrt((b * Math.cos(rad)) ** 2 + (a * Math.sin(rad)) ** 2)
  return skill === 0 ? r * 0.75 : r
}

/** ClassAcLVigilar's turn in calm (the double 15.0 at `0x6de000`): degrees a tick. */
export const LOOKOUT_STEP = 15

/** ClassAcLVigilar (`acLVigilar`, the patrol boat's): where it has turned the head. */
export interface LookoutState {
  /** `+0x6c`: 0 from its constructor (FUN_0050e8f0). */
  angle: number
}

export function createLookout(): LookoutState {
  return { angle: 0 }
}

/**
 * One tick of acLVigilar in calm (FUN_0050ebe0 → FUN_0050e350): the head goes round, LOOKOUT_STEP
 * degrees further every tick from the body's facing, which it hands to the vision with
 * MSGO_VISTA_SETANGCABEZA; that also puts the base range back (FUN_005b7730). A whole turn every
 * 24 ticks.
 */
export function stepLookout(lookout: LookoutState, vision: VisionState): void {
  lookout.angle = normalize(lookout.angle + LOOKOUT_STEP)
  vision.headTarget = lookout.angle
  vision.range = vision.baseRange
}

/**
 * The vision's own tick (Vista01 method 4 → FUN_005b5b80): the head turns towards where it was
 * told, `PASO` degrees a tick at most, taking the short way round.
 */
export function turnHead(vision: VisionState): void {
  let diff = normalize(vision.headTarget - vision.head)
  if (diff >= 180) diff -= 360
  vision.head =
    Math.abs(diff) <= vision.turn
      ? vision.headTarget
      : normalize(vision.head + Math.sign(diff) * vision.turn)
}

/** Into [0, 360), as the game's FUN_004e5750. */
const normalize = (deg: number) => ((deg % 360) + 360) % 360

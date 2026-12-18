// The screen's shake (the world's object at `+0x144`): a bomb sets it off (FUN_004e5480 →
// FUN_0062e540(10, 1.0)), the world's tick counts it out (FUN_0062e520, from FUN_0059bad0) and the
// drawing moves what it draws by a random amount up to what its curve gives (FUN_0062e570,
// FUN_006224e0). Pure. docs/motor/explosiones.md, "La sacudida".

/** A bomb's: 10 ticks, at 1.0. */
export const BOMB_SHAKE = { ticks: 10, amplitude: 1 } as const

/** The curve's points (the table at `0x772e50`): its phase, 0 to 150, and its value. */
const CURVE: readonly (readonly [number, number])[] = [
  [10, 1],
  [20, 2],
  [25, 3],
  [30, 2],
  [35, 1],
  [45, 3],
  [50, 9],
  [55, 5],
  [75, 2],
  [85, 1],
  [100, 0],
]
/** The phase runs 0 to this over the period. */
const PHASE = 150

export interface Shake {
  /** It runs (`[0]`). */
  on: boolean
  /** Its length in ticks, also its period (`[1]`). */
  ticks: number
  /** `[2]`. */
  amplitude: number
  /** Ticks since it started (`DAT_007d10bc`). */
  counter: number
}

export function startShake(ticks: number, amplitude: number): Shake {
  return { on: true, ticks, amplitude, counter: 0 }
}

/** The world's tick (FUN_0062e520): it stops once the counter is past its length. */
export function stepShake(shake: Shake): void {
  shake.counter++
  if (shake.counter > shake.ticks) shake.on = false
}

/**
 * How far the drawing may move things now (FUN_0062e570), in map pixels; 0 if it does not run.
 * The phase is `(counter % ticks) · 150 / ticks`; the game takes the first point of its curve at
 * or before the phase, which past 10 is always the first one, and goes on from 0 along it: so it
 * gives `phase / 10 · amplitude` (OBSERVED: the comparison is so in the code).
 */
export function shakeAmplitude(shake: Shake | null): number {
  if (!shake?.on || shake.ticks === 0) return 0
  let counter = shake.counter % shake.ticks
  if (counter < 0) counter += shake.ticks
  const phase = Math.fround((counter * PHASE) / shake.ticks)
  let i = CURVE.findIndex(([at]) => at <= phase)
  if (i < 0) i = CURVE.length
  let from: number, to: number, span: number, at: number
  if (i === 0) {
    from = 0
    to = CURVE[0]![1]
    span = CURVE[0]![0]
    at = phase
  } else if (i === CURVE.length) {
    const [lastAt, last] = CURVE[CURVE.length - 1]!
    from = last
    to = 0
    span = PHASE - lastAt
    at = phase - lastAt
  } else {
    const [prevAt, prev] = CURVE[i - 1]!
    from = prev
    to = CURVE[i]![1]
    span = CURVE[i]![0] - prevAt
    at = phase - prevAt
  }
  return (from + ((to - from) * at) / span) * shake.amplitude
}

/**
 * The drawing's move for one frame (FUN_006224e0): for each of x and y, `rand / 32767` times the
 * amplitude over 3, truncated. The game moves each piece it draws by its own; `random` gives
 * numbers in [0, 1].
 */
export function shakeOffset(amplitude: number, random: () => number): [number, number] {
  if (amplitude === 0) return [0, 0]
  const reach = amplitude / 3
  return [Math.trunc(random() * reach), Math.trunc(random() * reach)]
}

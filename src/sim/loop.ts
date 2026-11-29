// Fixed-step loop: turns the real time between frames into whole simulation ticks.
// It does not read any clock; the caller passes the elapsed time.

import { TICK_MS } from './constants'

export interface FixedStepLoopOptions {
  /** Ticks run in one `advance` at most; the rest of a long frame is dropped (no spiral). */
  maxTicksPerAdvance?: number
}

export class FixedStepLoop {
  /** Ticks run so far. */
  tick = 0
  /** Simulation speed: 1 is the game's, 2 and 4 are for debugging. */
  speed = 1
  paused = false
  private accumulator = 0
  private readonly maxTicksPerAdvance: number

  constructor(
    private readonly step: () => void,
    { maxTicksPerAdvance = 8 }: FixedStepLoopOptions = {},
  ) {
    this.maxTicksPerAdvance = maxTicksPerAdvance
  }

  /** Feeds `deltaMs` of real time and runs the ticks it adds up to. Returns how many ran. */
  advance(deltaMs: number): number {
    if (this.paused) return 0
    this.accumulator += Math.max(0, deltaMs) * this.speed
    let ran = 0
    while (this.accumulator >= TICK_MS && ran < this.maxTicksPerAdvance) {
      this.accumulator -= TICK_MS
      this.runTick()
      ran++
    }
    // Too far behind (a stall, a background tab): keep only the fraction of a tick.
    if (this.accumulator >= TICK_MS) this.accumulator %= TICK_MS
    return ran
  }

  /** Runs exactly one tick, also while paused (debug "step"). */
  stepOnce(): void {
    this.runTick()
  }

  /** How far the next tick is, in [0, 1): what the render interpolates with. */
  get alpha(): number {
    return this.paused ? 1 : this.accumulator / TICK_MS
  }

  private runTick(): void {
    this.step()
    this.tick++
  }
}

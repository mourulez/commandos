// The German soldiers at ease: what their brain action (AcBap2, AcBanpe2: CARISMA 600 in BAP2.MAC
// and BANPE2.MAC) does while nothing has alarmed them. See docs/motor/soldados.md.
//
// A BANPE2 soldier smokes now and then (FUN_004de950). The rest of the brain (seeing, the alert,
// shooting, the bodies and the footprints) is in brain.ts, which runs this clock in its calm state.

import type { Behaviour, Unit } from './world'

/**
 * The 40 factors at 0x769070 that FUN_004da900 turns into a wait: `trunc(f · 700 + 300)` ticks
 * (370…1000, 18.5…50 s at 20 ticks/s). Floats, as the game reads them.
 */
const WAIT_FACTORS = [
  0.1, 0.3, 0.7, 0.4, 0.2, 0.9, 1.0, 0.5, 0.6, 0.8, 0.2, 0.1, 0.5, 0.9, 0.7, 0.3, 0.4, 0.2, 0.5,
  1.0, 0.3, 0.8, 0.4, 0.3, 0.8, 0.6, 0.5, 0.3, 0.7, 0.2, 0.9, 0.6, 0.4, 0.7, 0.5, 0.5, 0.2, 1.0,
  0.3, 0.3,
].map(Math.fround)

/** How long a smoke lasts, ticks (25 s). */
export const SMOKE_TICKS = 500
/** No soldier starts smoking while more than this many are (`0xe < count`). */
const MAX_SMOKERS = 14
/** The ambient sequence a smoking soldier asks for (ALEMAN2.ANM: 20 frames, 80 ticks, looping). */
export const SMOKE_SEQUENCE = 'FUMAR'

/**
 * What the brains of every soldier share (an object of the world, `[mundo+0x40]+0x1454`): the
 * counter that picks the next wait from the table (`+0x2f78`) and how many are smoking (`+0x2f7c`).
 */
export class SoldierBrains {
  /** Waits handed out so far: the next one is factor `(waits + 1) mod 40`. */
  waits = 0
  smoking = 0

  /** FUN_004da900: the counter goes up first, then picks the factor. */
  nextWait(): number {
    this.waits++
    return Math.trunc(WAIT_FACTORS[this.waits % 40]! * 700 + 300)
  }
}

/**
 * The smoking clock of AcBanpe2's calm state (FUN_004de950), which its brain runs in state 4
 * (brain.ts) and `banpe2Calm` on its own:
 *
 * - the countdown (`+0x188`) goes down; while above 0, nothing;
 * - smoking (`+0x184`): stop (FUN_004dca30: the FUMAR request is dropped, one smoker less) and a
 *   new wait;
 * - not smoking: if the soldier is calm (`bicho+0x11c`, its alert, is 0), faces where it faced
 *   when it settled (`+0x6c`) and no more than 14 are smoking, FUMAR for 500 ticks (one smoker
 *   more); otherwise a new wait.
 *
 * State 4 only runs its clocks while the soldier stands (`+0x34 == 0`, inferred).
 */
export class SmokeClock {
  countdown = 0
  smoking = false

  constructor(private readonly brains: SoldierBrains) {}

  /** State 3 (FUN_004dea90): the first wait (FUN_004da900). */
  start(): void {
    this.countdown = this.brains.nextWait()
  }

  /** One tick of state 4; `home` is `+0x6c`. */
  tick(u: Unit, home: number): void {
    if (u.path.length > 0 || u.transition) return
    this.countdown--
    if (this.countdown > 0) return
    if (this.smoking) {
      this.stop(u)
      this.countdown = this.brains.nextWait()
      return
    }
    if (u.alert !== 0 || u.angle !== home || this.brains.smoking > MAX_SMOKERS) {
      this.countdown = this.brains.nextWait()
      return
    }
    this.smoking = true
    u.ambient = SMOKE_SEQUENCE
    this.brains.smoking++
    this.countdown = SMOKE_TICKS
  }

  /** FUN_004dca30: it stops smoking, if it was (leaving state 4 does it too). */
  stop(u: Unit): void {
    if (!this.smoking) return
    this.smoking = false
    if (u.ambient === SMOKE_SEQUENCE) u.ambient = null
    this.brains.smoking--
  }
}

/** What `banpe2Calm` keeps between ticks. */
export interface SmokerMemory {
  kind: 'smoker'
  settled: boolean
  /** `+0x6c`. */
  home: number
  clock: SmokeClock
}

/**
 * The calm state of AcBanpe2 (FUN_004dea90) on its own, without the rest of its brain: state 3
 * sets the first wait (FUN_004da900, since the constructor FUN_004d9760 turns smoking on,
 * `+0x180 = 1`) and passes to state 4, which each tick runs the smoking clock (`SmokeClock`).
 * AcBap2 (the soldiers with a route) leaves smoking off. ASSUMPTION: state 3 runs on the first
 * tick, in the order of the units, and `+0x6c` is the angle the unit has then.
 */
export function banpe2Calm(brains: SoldierBrains): Behaviour {
  const memory: SmokerMemory = {
    kind: 'smoker',
    settled: false,
    home: 0,
    clock: new SmokeClock(brains),
  }
  return {
    memory,
    tick(u: Unit) {
      if (!memory.settled) {
        memory.settled = true
        memory.home = u.angle
        memory.clock.start()
        return
      }
      memory.clock.tick(u, memory.home)
    },
  }
}

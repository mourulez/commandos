// The German soldiers at ease: what their brain action (AcBap2, AcBanpe2: CARISMA 600 in BAP2.MAC
// and BANPE2.MAC) does while nothing has alarmed them. See docs/motor/soldados.md.
//
// Only the visible part: a BANPE2 soldier smokes now and then (FUN_004de950). The rest of its calm
// state (watching its companion, sounds, footprints, the vision's head sweep of AcVigilar) needs
// the vision and the alarms, which are not simulated.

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
 * The calm state of AcBanpe2 (FUN_004dea90): state 3 sets the first wait (FUN_004da900, since the
 * constructor FUN_004d9760 turns smoking on, `+0x180 = 1`) and passes to state 4, which each tick
 * runs the smoking clock (FUN_004de950):
 *
 * - the countdown (`+0x188`) goes down; while above 0, nothing;
 * - smoking (`+0x184`): stop (FUN_004dca30: the FUMAR request is dropped, one smoker less) and a
 *   new wait;
 * - not smoking: if the soldier is calm, faces where it faced when it settled (`+0x6c`) and no more
 *   than 14 are smoking, FUMAR for 500 ticks (one smoker more); otherwise a new wait.
 *
 * AcBap2 (the soldiers with a route) leaves smoking off. ASSUMPTION: state 3 runs on the first
 * tick, in the order of the units, and `+0x6c` is the angle the unit has then.
 */
export function banpe2Calm(brains: SoldierBrains): Behaviour {
  let settled = false
  let home = 0
  let countdown = 0
  let smoking = false
  return {
    tick(u: Unit) {
      if (!settled) {
        settled = true
        home = u.angle
        countdown = brains.nextWait()
        return
      }
      // State 4 only runs its clocks while the soldier stands (`+0x34 == 0`, inferred).
      if (u.path.length > 0 || u.transition) return
      countdown--
      if (countdown > 0) return
      if (smoking) {
        smoking = false
        u.ambient = null
        brains.smoking--
        countdown = brains.nextWait()
        return
      }
      if (u.angle !== home || brains.smoking > MAX_SMOKERS) {
        countdown = brains.nextWait()
        return
      }
      smoking = true
      u.ambient = SMOKE_SEQUENCE
      brains.smoking++
      countdown = SMOKE_TICKS
    },
  }
}

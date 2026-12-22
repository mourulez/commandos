// The mission's events (FUN_00465300 of ClassIntendencia): what happens in the world that the
// mission has something to say about, the codes of four letters of the MIS above all. Here are
// their types; src/sim/world/events.ts hands them out. docs/motor/ruidos-eventos.md.

import type { World } from './world'

/** Plain data. `type` stands for the number FUN_00465300 takes; the ones not here have no sender. */
export type MissionEvent =
  | {
      /** A code of the MIS (type 0; 2, 5 and 6 from an alarm's sensor; 7 from a tripline). */
      type: 'code'
      /** EXP0, REXT, REAC… (`misCode`). */
      code: string
      /** It comes from an alarm's sensor: before the code, the siren and its indicator (SOL-03). */
      alarm: boolean
      /** Who sends it, or who crosses the tripline (OURS: the game only gives it in the latter). */
      from: string | null
    }
  /**
   * `who` has died: a commando (type 1), any other character, or what an explosion destroys, a
   * house or a vehicle, as it starts to burn (type 3).
   */
  | { type: 'dead'; who: string }
  /** The fire of a house, a tree or a vehicle is over: only its ruins are left (type 4). */
  | { type: 'destroyed'; who: string }

/**
 * Who takes the events: the script of a mission, its objectives. It is called in the middle of the
 * tick, inside whatever sent the event, and what it does takes effect there; an event it sends is
 * handed out before it returns. It must keep nothing of its own that has to be saved: that goes in
 * the world's state.
 */
export type EventConsumer = (event: MissionEvent, world: World) => void

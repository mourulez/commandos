// Handing out the mission's events (missionEvents.ts).

import type { MissionEvent } from '../missionEvents'
import type { Sim } from './internals'
import { tellMission } from './mission'

/**
 * FUN_00465300: the event reaches everyone who takes it now, before this returns, in the order
 * they were given in. An event sent by one of them is handed out at once too, in the same tick,
 * and the rest of them take it before the first one, as in the game: one that answers an event
 * with the same one never ends. The mission's lists and counts are the first (`tellMission`).
 *
 * The game's order (FUN_004650b0): the mission's own script, then each patrol (coming out of its
 * house, then reacting) and then the elements with `.REACTIVIDADES`. The last two are SOL-03's: they
 * go here, after the consumers.
 */
export function emitEvent(w: Sim, event: MissionEvent): void {
  w.events.push(event)
  tellMission(w, event)
  for (const consume of w.eventConsumers) consume(event, w)
}

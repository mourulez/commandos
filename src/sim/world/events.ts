// Handing out the mission's events (missionEvents.ts).

import type { MissionEvent } from '../missionEvents'
import { dealCode, soundSiren } from './alarm'
import type { Sim } from './internals'
import { tellMission } from './mission'

/**
 * FUN_00465300: the event reaches everyone who takes it now, before this returns, in the order
 * they were given in. An event sent by one of them is handed out at once too, in the same tick,
 * and the rest of them take it before the first one, as in the game: one that answers an event
 * with the same one never ends. The mission's lists and counts are the first (`tellMission`).
 *
 * A code from a zone's sensor sounds the siren before anything else (FUN_00465470). A code then
 * goes (FUN_004650b0) to the mission's own script, the consumers here, and to the patrols and the
 * elements it is for (`dealCode`).
 */
export function emitEvent(w: Sim, event: MissionEvent): void {
  w.events.push(event)
  soundSiren(w, event)
  tellMission(w, event)
  for (const consume of w.eventConsumers) consume(event, w)
  dealCode(w, event)
}

// The mission's side of the alarm (docs/motor/alarma.md): the siren, and handing out the codes.

import { MAX_REACTING, startSiren } from '../alarm'
import type { MissionEvent } from '../missionEvents'
import type { Sim } from './internals'

/** Types 5 and 6 of FUN_00465300: the siren goes before the code. */
export function soundSiren(w: Sim, event: MissionEvent): void {
  if (event.type === 'code' && event.alarm) startSiren(w.siren)
}

/**
 * FUN_004650b0, after the mission's own script: each patrol with the code, coming out of its house
 * and then reacting, and then the elements with it in `.REACTIVIDADES`, 20 at most. The names are
 * compared exactly. What they are told is a message: whoever has no use for it now loses it.
 */
export function dealCode(w: Sim, event: MissionEvent): void {
  if (event.type !== 'code') return
  const { code } = event
  for (const { corporal, exitHome, react } of w.alarm.patrols) {
    // Whoever is the corporal now: his successor takes his place in the record too (FUN_004666c0).
    const u = w.unit(w.unit(corporal)?.behaviour?.squad?.corporal ?? corporal)
    if (!u) continue
    if (exitHome.includes(code)) u.behaviour?.exitHome?.(u, w)
    if (react.includes(code)) u.behaviour?.react?.(code, u, w)
  }
  for (const { id, codes } of w.alarm.reacting.slice(0, MAX_REACTING)) {
    const u = codes.includes(code) ? w.unit(id) : undefined
    u?.behaviour?.react?.(code, u, w)
  }
}

// The sensors in the world (docs/motor/alarma.md §1.1, §1.2): what they hear and what they feel.

import { type ElementSensorInit, sensorsAt, sensorTakes } from '../alarm'
import { RUIN } from '../destructible'
import { hear } from '../hearing'
import { heardNoises, type Noise } from '../noise'
import { emitEvent } from './events'
import type { Sim } from './internals'

/**
 * The sensors' tick, after the ears' (`stepEars`) and before the noises age: the elements', which
 * in the game listen in their own turn, and then the zones' (FUN_005d9cb0), which are given every
 * noise, the ones made once and then the ones that last, with its sector. So a shot sets off its
 * zone's in its tick and in the next one.
 */
export function stepSensors(w: Sim): void {
  const noises = heardNoises(w)
  for (const sensor of w.alarm.elements) {
    if (!stands(w, sensor.id)) continue
    const heard = heardBy(w, sensor, noises).filter((n) => sensorTakes(n.kind)).length
    const event = { type: 'code', code: sensor.code, alarm: false, from: sensor.id } as const
    if (sensor.kind === 'noise') {
      for (let i = 0; i < heard; i++) emitEvent(w, event)
    } else if (!w.spentSensors.has(sensor.id) && (heard > 0 || seesCommando(w, sensor.id))) {
      w.spentSensors.add(sensor.id)
      emitEvent(w, event)
    }
  }
  for (const { kind, sector } of noises) {
    if (!sensorTakes(kind)) continue
    for (const { code, zone } of sensorsAt(w.alarm.sounds, sector))
      emitEvent(w, { type: 'code', code, alarm: true, from: zone })
  }
}

/** FUN_00598140, the first thing it does: the explosion's sector, to the zones' sensors. */
export function feelExplosion(w: Sim, sector: number): void {
  for (const { code, zone } of sensorsAt(w.alarm.explosions, sector))
    emitEvent(w, { type: 'code', code, alarm: true, from: zone })
}

/**
 * MSGA_ARGG and MSG_DESACTUAR take its sensor away: a dead character's, and that of a house that
 * has fallen or of what an explosion has destroyed. OURS: at once, as `houseFalls`.
 */
const stands = (w: Sim, id: string): boolean =>
  !w.unit(id)?.death &&
  !w.fallenHouses.has(id) &&
  w.destructibles.every((d) => d.id !== id || d.state === RUIN.standing)

/** A character has listened already (`Unit.heard`); anything else, from where it is. */
function heardBy(w: Sim, { id, ear }: ElementSensorInit, noises: readonly Noise[]): Noise[] {
  const u = w.unit(id)
  if (u) return u.heard ?? []
  return ear ? hear({ id, x: ear[0], y: ear[1] }, noises) : []
}

/** MSGA_ENEMIGO_VISTO, with the mask acBuscaAyuda gives its vision (8: a live commando). */
const seesCommando = (w: Sim, id: string): boolean =>
  w.unit(id)?.sight?.seen.some((other) => {
    const u = w.unit(other)
    return u?.side === 2 && !u.death
  }) ?? false

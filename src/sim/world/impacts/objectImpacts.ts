// MSGA_IMPACTO on what is not a character: a nest and the raft pass it on to who is in them, a
// vehicle counts it, and a house or a tree gives way.

import { shareImpact } from '../../craft'
import type { WorldObject } from '../../objects'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { impact } from './impact'

/**
 * MSGA_IMPACTO on the raft. Its acZodiac marks it (`+0x2c`, FUN_0053e110): with nobody on board,
 * its tick punctures it (`stepObject`). Its acPilotaje (FUN_0051d9d0) shares it out among those
 * on board (`shareImpact`, `.REPARTEIMPACTO`): each gets its part from the raft, the driver only
 * if alone; and if their energy was above 0 and is now below 1 together, it tells the raft
 * MSGA_ULTIMO_PASAJERO_MUERTO (`+0x30`): it is punctured too. MSGA_VEHICULO_EN_APUROS, which it
 * sends them, nobody takes.
 */
export function impactRaft(
  w: Sim,
  o: WorldObject,
  hit: { type: number; power: number; from: string | null },
): void {
  o.impacted = true
  const c = o.craft
  if (!c) return
  const inside = (): Unit[] =>
    c.occupants.flatMap((id) => {
      const p = id === null ? undefined : w.unit(id)
      return p ? [p] : []
    })
  const energy = () => inside().reduce((sum, p) => sum + (p.energy?.current ?? 0), 0)
  const before = energy()
  for (const share of shareImpact(c, hit.power)) {
    const p = w.unit(share.unit)
    if (p) impact(w, p, { type: hit.type, power: share.power, from: o.id })
  }
  if (before > 0 && energy() < 1) o.lastPassengerDead = true
}

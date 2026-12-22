// MSGA_IMPACTO on what is not a character: a nest and the raft pass it on to who is in them, a
// vehicle counts it, and a house or a tree gives way.

import { parkCraft, shareImpact } from '../../craft'
import { type Destructible, hitDestructible } from '../../destructible'
import type { WorldObject } from '../../objects'
import { hitWreck } from '../../wreck'
import { houseFalls } from '../houses'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { impact } from './impact'

/**
 * MSGA_IMPACTO on a house or a tree (`hitDestructible`); the other part of a house passes it on
 * to the one it names (AcTransmiteImpacto `.CEREBRO`).
 */
export function hitRuin(w: Sim, d: Destructible, type: number, from: string | null): void {
  const target = d.forwardTo ? w.destructibles.find((t) => t.id === d.forwardTo) : d
  if (target && hitDestructible(target, type, from)) houseFalls(w, target.id)
}

/**
 * MSGA_IMPACTO on a vehicle that blows up (`hitWreck`). When it gives way it is out of use
 * (`wrecked`): its motor stops, and its sound. Like a house, it tells the houses that asked
 * (`houseFalls`).
 */
export function hitVehicle(w: Sim, o: WorldObject, type: number, from: string | null): void {
  if (!o.wreck || !hitWreck(o.wreck, type, from)) return
  if (o.craft) parkCraft(o.craft)
  o.sound = null
  houseFalls(w, o.id)
}

/**
 * MSGA_IMPACTO on a machine-gun nest: ClassAcNidoMetralleta passes it on whole to whoever sits
 * at it (FUN_00514320), from the same shooter; empty, nothing happens.
 */
export function impactNest(
  w: Sim,
  o: WorldObject,
  hit: { type: number; power: number; from: string | null },
) {
  const id = o.craft?.occupants[0]
  const p = id ? w.unit(id) : undefined
  if (p) impact(w, p, hit)
}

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

// The dust of the shots that miss: its sparks, and what it hits while it is there
// (docs/motor/disparo.md).

import { type Blast, blastAround } from '../../explosion'
import { locate } from '../../nav/navMesh'
import { impactBarrel, impactBomb, lying, type WorldObject } from '../../objects'
import { MISS_DUST, type Puff, PUFF_RADIUS, type Vec3 } from '../../shot'
import { createSparks, dustSparks, type Sparks, stepSparks } from '../../sparks'
import { inPhysics } from '../bodies'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { drivable, hullOf } from '../vehicles/hulls'
import { impact } from './impact'
import { hitVehicle, impactNest, impactRaft } from './objectImpacts'

/**
 * The dust a shot leaves where it misses, as an element of the world (FUN_005d1380: a bicho with
 * ClassAcPuff and ClassAcPSChispas). Made in the tick `born`, its actions run from the next one
 * (`FUN_006195e0` puts it in the list of those to come, FUN_00619630 moves them in after the
 * tick); its tick counts DISPFALL's ANDAR down (8) and, past it, takes it away (MSG_DESTRUIR):
 * it is there on ticks `born + 1` to `until` = `born + 9`. Meanwhile the physics finds what
 * touches it (`touchDusts`), and its sparks fly.
 */
export interface Dust {
  readonly id: string
  readonly at: Vec3
  readonly sector: number
  readonly born: number
  readonly until: number
  /** What it hits with, while it has power; null: nothing (or spent). */
  puff: Puff | null
  /** Its sparks (ClassAcPSChispas), null without a projection or once they are done. */
  sparks: Sparks | null
}

/**
 * The dust where a shot misses (FUN_005d1380): an element in the sector under it, with its
 * ClassAcPuff (`puff`, what it hits with, if anything) and its ClassAcPSChispas (`dustSparks`,
 * with the colour of that sector's ground; none without a projection). It is there from the
 * next tick to `until` (`Dust`).
 */
export function makeDust(w: Sim, at: Vec3, puff: Puff | null): void {
  const sector = locate(w.mesh, at[0], at[1], at[2])
  let sparks: Sparks | null = null
  if (w.project) {
    const [record, seed] = dustSparks(w.mesh.sectors[sector]?.typeId, w.snow, w.dustSeed)
    w.dustSeed = seed
    ;[sparks, w.sparksMade] = createSparks(record, w.sparksMade, record)
  }
  w.dusts.push({
    id: `dust:${w.dustMade++}`,
    at,
    sector,
    born: w.tick,
    until: w.tick + MISS_DUST.ticks + 1,
    puff: puff && { ...puff },
    sparks,
  })
}

/**
 * The physics' contacts with the dust (FUN_004406a0's second pass; ClassAcPuff's message,
 * FUN_005cf960), after everyone has moved: the dust is a cylinder PUFF_RADIUS round and high
 * with its foot at its point, touched as an explosion's cylinder touches (FUN_0043e170,
 * `blastAround` with the body first, as FUN_0043f4a0 takes them: the dust's foot no higher than
 * the body's top, the body's foot below the dust's top; a circle or a hull in the plane). While it
 * is there and has power, the first one of the physics' list that touches it, of its side (any if
 * it has none), gets MSGA_IMPACTO (`dustHit`) and, hitting once, the dust has no power left: even
 * if the impact does nothing to it (a trap, a decoy, the boat). The ones of other sides do not
 * spend it. OURS, the order of the list: the characters (`inPhysics`: not the bodies, the
 * camouflaged, those in a vehicle or a house, nor the carried), the barrels and the bombs, the
 * truck, the raft and the traps and decoys, each in the world's order.
 */
export function touchDusts(w: Sim): void {
  for (const d of w.dusts) {
    const puff = d.puff
    if (!puff || !(d.born < w.tick && w.tick <= d.until)) continue
    const volume: Blast = {
      x: d.at[0],
      y: d.at[1],
      z: d.at[2],
      sector: d.sector,
      type: 0,
      radius: PUFF_RADIUS,
      power: 0,
      from: null,
    }
    for (const target of dustCandidates(w)) {
      const side = 'kit' in target ? target.side : (target.craft?.side ?? target.side)
      if (puff.side !== null && side !== puff.side) continue
      const polygon = 'kit' in target ? null : hullOf(target)
      if (!blastAround(volume, { ...target, polygon }, true)) continue
      dustHit(w, target, puff)
      if (puff.once) {
        d.puff = null
        break
      }
    }
  }
}

/** The elements of the physics' list the dust can touch, in the order `touchDusts` takes them. */
function dustCandidates(w: Sim): (Unit | WorldObject)[] {
  const out: (Unit | WorldObject)[] = w.units.filter((u) => inPhysics(u))
  const onMap = w.objects.filter((o) => lying(o) && !o.removed)
  out.push(...onMap.filter((o) => o.kind === 'barrel' || o.kind === 'bomb'))
  out.push(...onMap.filter((o) => o.craft && o.kind !== 'raft' && !o.nest && drivable(o)))
  out.push(...onMap.filter((o) => o.kind === 'nest'))
  out.push(...onMap.filter((o) => o.kind === 'raft'))
  out.push(...onMap.filter((o) => o.kind === 'trap' || o.kind === 'decoy'))
  return out
}

/**
 * MSGA_IMPACTO from the dust (`touchDusts`): to a character (`impact`, from the shooter); a
 * barrel explodes (`impactBarrel`); a bomb explodes on its next tick (`impactBomb`); a vehicle
 * that blows up counts a shot (`hitVehicle`); the raft (`impactRaft`). The trap and the decoy
 * have nothing to do with it.
 */
function dustHit(w: Sim, target: Unit | WorldObject, puff: Puff): void {
  const hit = { type: puff.type, power: puff.power, from: puff.from }
  if ('kit' in target) {
    impact(w, target, hit)
    return
  }
  if (target.kind === 'barrel') impactBarrel(target, hit.type)
  else if (target.kind === 'bomb') impactBomb(target)
  else if (target.kind === 'raft') impactRaft(w, target, hit)
  else if (target.kind === 'nest') impactNest(w, target, hit)
  else if (target.wreck) hitVehicle(w, target, hit.type, hit.from)
}

/**
 * The dust's tick, after the other actions: ClassAcPuff counts DISPFALL's ANDAR down and sends
 * MSGA_CHISPAS_ON to its sparks, which give birth at its point on the screen (`stepSparks`);
 * at `until` it sends MSGA_CHISPAS_OFF and MSG_DESTRUIR: it goes, its sparks with it (INFERRED:
 * the bicho's graph and systems go when it is destroyed). Not in the tick it was made in.
 */
export function stepDusts(w: Sim): void {
  for (let i = w.dusts.length - 1; i >= 0; i--) {
    const d = w.dusts[i]!
    if (d.born >= w.tick) continue
    if (w.tick >= d.until) {
      w.dusts.splice(i, 1)
      continue
    }
    if (d.sparks && w.project) {
      stepSparks(d.sparks, w.project(d.at[0], d.at[1], d.at[2]))
      if (d.sparks.done) d.sparks = null
    }
  }
}

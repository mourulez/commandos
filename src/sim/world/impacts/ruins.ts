// What is being destroyed: the houses and trees that burn (destructible.ts), and the vehicles that
// blow up (wreck.ts).

import { HOUSE_DEBRIS, houseDebris, vehicleDebris } from '../../debris'
import {
  burnsOnContact,
  BURST_VOLUME,
  type Destructible,
  FIRE_IMPACT_TYPE,
  RUIN,
  stepDestructible,
} from '../../destructible'
import { bodyTouches } from '../../explosion'
import type { WorldObject } from '../../objects'
import { DEBRIS, stepWreck } from '../../wreck'
import { inPhysics } from '../bodies'
import { emitEvent } from '../events'
import type { Sim } from '../internals'
import { throwDebris } from './debris'
import { explode } from './explosions'
import { impact } from './impact'

/**
 * MSGA_COLISION_DINAMICA on what is being destroyed (`burnsOnContact`), from the contacts' pass
 * of the physics, like the trap's (`touchOthers`): every character in the physics' list that
 * touches it (`bodyTouches`) gets its fire, every tick it touches it, the commandos too
 * (FUN_005004c0 does not look at who it is). Only an element in that list can be touched: of the
 * MIS, one with `CHOC` in its `.LISTAS` (missionRuins); the trees and houses of the VOL never
 * are. No element of the game's data gives `.QUEMA`, so in the two missions it does nothing.
 */
export function burnOnContact(w: Sim): void {
  for (const d of w.destructibles) {
    const power = burnsOnContact(d)
    if (power === 0) continue
    for (const u of w.units) {
      if (!inPhysics(u)) continue
      if (bodyTouches(u, d)) impact(w, u, { type: FIRE_IMPACT_TYPE, power, from: d.id })
    }
  }
}

/**
 * A house or a tree being destroyed, its tick (`stepDestructible`): when it starts, its
 * `.SONFIS` sounds (0.75, where its tiles are), it sends its `.EVENTO` to the mission and its
 * explosion goes off (ProductorDanoDef `m8`, FUN_00501ad0: the event with any radius, the
 * explosion with one above 0 and a type), and the mission is told it is dead (its receptor's
 * method 2, FUN_00501680); its tiles are swapped for its ruins once; and the mission is told when
 * the fire is over (the receptor's method 4, FUN_005018f0).
 */
export function stepRuin(w: Sim, d: Destructible): void {
  const events = stepDestructible(d)
  if (events.started) {
    if (d.burst) w.sounds.push({ effect: d.burst, volume: BURST_VOLUME, at: d.soundAt })
    if (d.event) emitEvent(w, { type: 'code', code: d.event, alarm: false, from: d.id })
    if (d.blast && d.blast.radius > 0)
      explode(w, { x: d.x, y: d.y, z: d.z, sector: d.sector, ...d.blast, from: d.id })
    for (const { at, anim } of d.debris ?? []) {
      const [pieces, seed] = houseDebris(
        w.debrisSeed,
        at,
        anim,
        w.debrisSequences[anim] ?? [],
        HOUSE_DEBRIS.pieces,
        HOUSE_DEBRIS.height,
      )
      w.debrisSeed = seed
      throwDebris(w, d.id, pieces)
    }
    emitEvent(w, { type: 'dead', who: d.id })
  }
  if (events.swapped) w.tileSwaps.push(...d.swaps)
  if (d.state === RUIN.ruined) emitEvent(w, { type: 'destroyed', who: d.id })
}

/**
 * A vehicle blowing up, its tick (`stepWreck`): when it starts, its `.SONFIS` sounds (0.75, at
 * its place) and its explosion goes off; then it shows its wreck once, and its flames come out
 * round its volume, each playing its sequence once (OURS: as an effect, like a muzzle flash; the
 * game makes each one an element, `<name>_LL`, FUN_005020b0). Its fire's loop is its sound. The
 * mission is told as for a house (`stepRuin`); no vehicle of the game's data gives `.EVENTO`.
 */
export function stepWreckOf(w: Sim, o: WorldObject): void {
  const wreck = o.wreck!
  const events = stepWreck(wreck, {
    x: o.x,
    y: o.y,
    z: o.z,
    angle: o.angle,
    height: o.height,
    hull: o.craft?.vehicle.hull ?? [],
    radius: o.radius,
  })
  if (events.started) {
    if (wreck.burst) w.sounds.push({ effect: wreck.burst, volume: BURST_VOLUME, at: [o.x, o.y] })
    if (wreck.blast && wreck.blast.radius > 0)
      explode(w, { x: o.x, y: o.y, z: o.z, sector: o.sector, ...wreck.blast, from: o.id })
    emitEvent(w, { type: 'dead', who: o.id })
  }
  if (events.wrecked) {
    if (o.sequences[wreck.wreckSequence]) {
      o.sequence = wreck.wreckSequence
      o.frame = 0
      o.timePos = 0
      o.playback = 1
    }
    const [pieces, seed] = vehicleDebris(
      w.debrisSeed,
      [o.x, o.y, o.z],
      o.anim,
      (sequence) => sequence in o.sequences,
      DEBRIS.pieces,
      DEBRIS.height,
    )
    w.debrisSeed = seed
    throwDebris(w, o.id, pieces)
  }
  const ticks = o.sequences[wreck.flameSequence]?.duration ?? 0
  events.flames.forEach(([x, y, z], i) =>
    w.flashes.push({
      id: `${o.id}:LL:${w.tick}:${i}`,
      anim: wreck.flameAnim,
      sequence: wreck.flameSequence,
      x,
      y,
      z,
      angle: 0,
      tick: w.tick,
      ticks,
      element: true,
    }),
  )
  o.sound = wreck.sound
  if (wreck.state === RUIN.ruined) emitEvent(w, { type: 'destroyed', who: o.id })
}

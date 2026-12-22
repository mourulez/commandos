// The explosions (docs/motor/explosiones.md): who and what they reach, and the holes they leave.

import {
  type Blast,
  blastAround,
  blastReachesBody,
  blastReachesVolume,
  blastTouches,
} from '../../explosion'
import { DEEP_WATER } from '../../nav/navMesh'
import { addNoise, NOISE } from '../../noise'
import { type Body, CRATER, impactBarrel, impactBomb, lying, type WorldObject } from '../../objects'
import { BOMB_SHAKE, startShake } from '../../shake'
import { EXPLOSION_SOUND } from '../../sound'
import { inPhysics } from '../bodies'
import { SHALLOW_WATER } from '../ground'
import type { Sim } from '../internals'
import { hullOf } from '../vehicles/hulls'
import { impact } from './impact'
import { hitRuin, hitVehicle, impactNest, impactRaft } from './objectImpacts'

/** A hole an explosion left in the ground (FUN_004e4c10): BOQUETET.ANM, one frame. */
export interface Crater {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly z: number
  /** GRANDE, or NADA on water or when the bomb leaves none. */
  readonly sequence: string
}

/**
 * A bomb (FUN_004e5480) or a barrel (FUN_004e42f0) has exploded: XPLO sounds at its place, and
 * whoever is in reach hears it as a danger (FUN_005da680: the only explosions the ears hear; the
 * houses and the vehicles only sound); it leaves a hole (GRANDE; NADA on water, types 1 and 3, a barrel also on no sector, a bomb with
 * `.SINSOCAVON`), and its explosion goes off (`explode`); the bomb shakes the screen
 * (FUN_0062e540(10, 1.0)). The volume it is drawn with is `explosionSort`'s.
 */
export function blowUp(w: Sim, o: WorldObject): void {
  // Only the bomb shakes the screen (FUN_004e5480; the barrel's FUN_004e42f0 does not).
  if (o.kind === 'bomb') w.shake = startShake(BOMB_SHAKE.ticks, BOMB_SHAKE.amplitude)
  addNoise(w.noises, {
    kind: NOISE.danger,
    code: 'XPLO',
    by: o.id,
    at: [o.x, o.y, o.z],
    sector: o.sector,
  })
  w.sounds.push({ ...EXPLOSION_SOUND, at: [o.x, o.y] })
  const type = w.mesh.sectors[o.sector]?.typeId
  const water = type === SHALLOW_WATER || type === DEEP_WATER
  const none = o.kind === 'barrel' && o.sector < 0
  w.craters.push({
    id: `${o.id}:crater`,
    x: o.x,
    y: o.y,
    z: o.z,
    sequence: o.crater && !water && !none ? CRATER.big : CRATER.none,
  })
  explode(w, { x: o.x, y: o.y, z: o.z, sector: o.sector, ...o.blast, from: o.id })
}

/**
 * An explosion (FUN_00575670 → FUN_005754e0), from a bomb, a barrel or a house or tree being
 * destroyed:
 * - with a radius, every element of the physics' grid around it but its maker that it reaches
 *   (`blastReachesBody`, FUN_005750a0: its top less than 1 away, or the line) gets MSGA_IMPACTO
 *   of its type and power: a character with acMuerte (`impact`: it dies or is hurt, commandos
 *   too), a bomb (`impactBomb`: it explodes on its next tick), a barrel (`impactBarrel`, if the
 *   type explodes it), a vehicle that blows up (`hitVehicle`), the raft (`impactRaft`, which
 *   shares it out among those on board). Around it is `blastAround` (FUN_0043f300): by each
 *   one's volume, a cylinder of its radius and height. The grid only holds the physics' list
 *   (`inPhysics`): nobody in a vehicle, camouflaged, in a house, carried or a body.
 * - every house and tree (the explosion detectors, FUN_00598140) whose volume it touches
 *   (`blastTouches`) and reaches (`blastReachesVolume`) gets it too (`hitRuin`).
 * The push after it (FUN_005752c0) and the alarm's sensors of explosions (the world's `+0x147c`, which
 * FUN_00598140 tells before the detectors: SOL-03) are left out.
 */
export function explode(w: Sim, blast: Blast): void {
  const around = (b: Body) => blastAround(blast, b)
  const hit = { type: blast.type, power: blast.power, from: blast.from }
  if (blast.radius > 0) {
    for (const u of w.units) {
      if (u.id === blast.from || !inPhysics(u) || !around(u)) continue
      if (blastReachesBody(w.mesh, blast, u)) impact(w, u, hit)
    }
    for (const other of w.objects) {
      if (other.id === blast.from || other.holder !== null || other.removed) continue
      const raft = other.kind === 'raft'
      const nest = other.kind === 'nest'
      if (other.kind !== 'bomb' && other.kind !== 'barrel' && !other.wreck && !raft && !nest)
        continue
      if (raft && !lying(other)) continue
      if (other.exploded || !blastAround(blast, { ...other, polygon: hullOf(other) })) continue
      if (!blastReachesBody(w.mesh, blast, other)) continue
      if (raft) impactRaft(w, other, hit)
      else if (nest) impactNest(w, other, hit)
      else if (other.wreck) hitVehicle(w, other, blast.type, blast.from)
      else if (other.kind === 'bomb') impactBomb(other)
      else impactBarrel(other, blast.type)
    }
  }
  for (const d of w.destructibles)
    if (blastTouches(blast, d) && blastReachesVolume(w.mesh, blast, d))
      hitRuin(w, d, blast.type, blast.from)
}

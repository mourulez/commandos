// What any shot does to the world, whoever fires it (`resolveShot`, shot.ts).

import { locate } from '../../nav/navMesh'
import { addNoise } from '../../noise'
import { impactBarrel, impactBomb } from '../../objects'
import { MISS_DUST, type ShotSink } from '../../shot'
import type { Sim } from '../internals'
import { makeDust } from './dust'
import { impact } from './impact'
import { hitVehicle, impactNest } from './objectImpacts'

/** The last shot fired or refused, for the debug panel. */
export interface ShotReport {
  tick: number
  shooter: string
  /** The element aimed at; null for a point. */
  target: string | null
  /**
   * It reached the element, it missed, it started a burst (the submachine gun's bullets only
   * raise dust), or it was not fired: out of range, or no free line.
   */
  outcome: 'hit' | 'miss' | 'burst' | 'range' | 'line'
}

/**
 * What a shot does to the world (FUN_005d18b0): MSGA_IMPACTO to a character (`impact`: a body
 * or one dying takes nothing, nor the boat, which has no acMuerte); to a barrel, which explodes
 * (`impactBarrel`, a shot is type 0); to a bomb, which explodes on its next tick (`impactBomb`);
 * to a vehicle that blows up, one of its shots
 * (`hitVehicle`); to another object, nothing; the dust where it misses, as an element
 * (`makeDust`), its noises (`addNoise`) and its sound.
 */
export function shotSink(w: Sim): ShotSink {
  return {
    impact: (target, hit) => {
      const s = w.unit(target)
      if (s) {
        impact(w, s, hit)
        return
      }
      const o = w.object(target)
      if (o?.wreck) hitVehicle(w, o, hit.type, hit.from)
      else if (o?.nest) impactNest(w, o, hit)
      else if (o?.kind === 'bomb') impactBomb(o)
      else if (o) impactBarrel(o, hit.type)
    },
    effect: (anim, sequence, at, puff) => {
      w.flashes.push({
        id: `${anim}:${w.tick}:${w.flashes.length}`,
        anim,
        sequence,
        x: at[0],
        y: at[1],
        z: at[2],
        angle: 0,
        tick: w.tick,
        ticks: anim === MISS_DUST.anim ? MISS_DUST.ticks : 0,
      })
      if (anim === MISS_DUST.anim) makeDust(w, at, puff)
    },
    sound: (sound) => w.sounds.push(sound),
    noise: (noise, where) => {
      const shooter = where === 'muzzle' ? (w.unit(noise.by) ?? w.object(noise.by)) : undefined
      addNoise(w.noises, { ...noise, sector: shooter?.sector ?? locate(w.mesh, ...noise.at) })
    },
  }
}

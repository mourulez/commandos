// What the noises' debug layer shows (noiseOverlay.ts): each noise of the last ticks, with who has
// heard it. A noise lives two ticks, so it is kept here for a while after it goes. Only painting:
// the simulation knows nothing of it. No Pixi.

import { NOISE_RADIUS } from '@/sim/hearing'
import { heardNoises, type Noise, type NoiseCode, type OneShotNoise } from '@/sim/noise'

/** Ticks a noise stays on screen after it stops sounding: two seconds. */
export const NOISE_SHOWN_TICKS = 40

export interface NoiseMark {
  code: NoiseCode
  by: string
  at: readonly [number, number, number]
  radius: number
  /** Who has heard it, in the order of `units`. */
  heardBy: string[]
  /** The last tick it sounded in. */
  tick: number
}

/** The part of the world it reads. */
export interface NoisyWorld {
  readonly tick: number
  readonly noises: readonly OneShotNoise[]
  readonly lastingNoises: readonly Noise[]
  readonly units: readonly { readonly id: string; readonly heard: readonly Noise[] | null }[]
}

export class NoiseMarks {
  private readonly marks = new Map<string, NoiseMark>()

  /** After a tick: the noises that sound and who hears each; the old marks go. */
  record(w: NoisyWorld): void {
    for (const [key, mark] of this.marks)
      if (w.tick - mark.tick > NOISE_SHOWN_TICKS) this.marks.delete(key)
    for (const noise of heardNoises(w)) this.add(noise, w.tick)
    // What is heard may have left the world's list in this tick already.
    for (const u of w.units)
      for (const noise of u.heard ?? []) {
        const mark = this.marks.get(key(noise))
        if (mark && !mark.heardBy.includes(u.id)) mark.heardBy.push(u.id)
      }
  }

  private add(noise: Noise, tick: number): void {
    const known = this.marks.get(key(noise))
    // The same maker and code again: the same mark while it goes on, a new one after a silence.
    const goesOn = known !== undefined && tick - known.tick <= 1
    this.marks.set(key(noise), {
      code: noise.code,
      by: noise.by,
      at: noise.at,
      radius: NOISE_RADIUS[noise.code],
      heardBy: goesOn ? known.heardBy : [],
      tick,
    })
  }

  list(): NoiseMark[] {
    return [...this.marks.values()]
  }

  clear(): void {
    this.marks.clear()
  }
}

const key = (noise: Noise) => `${noise.by}:${noise.code}`

/** The most names a label writes. */
const NAMES = 3

/** `PIPA COMANDO → VIGI_COM0, VIGI_COM1 +2`. */
export function noiseLabel(mark: NoiseMark): string {
  const more = mark.heardBy.length - NAMES
  const names = mark.heardBy.slice(0, NAMES).join(', ') + (more > 0 ? ` +${more}` : '')
  return `${mark.code} ${mark.by} → ${names || 'nadie'}`
}

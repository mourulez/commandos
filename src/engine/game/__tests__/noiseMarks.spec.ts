import { describe, expect, it } from 'vitest'

import type { Noise, OneShotNoise } from '@/sim/noise'
import { noiseLabel, NoiseMarks, NOISE_SHOWN_TICKS } from '../noiseMarks'

const shot: Noise = { kind: 3, code: 'PIPA', by: 'A', at: [1, 2, 3], sector: 0 }
const world = (tick: number, noises: OneShotNoise[], heard: Record<string, Noise[]> = {}) => ({
  tick,
  noises,
  lastingNoises: [],
  units: Object.entries(heard).map(([id, list]) => ({ id, heard: list })),
})

describe("the noises' debug marks", () => {
  it('keeps a noise for a while, with whoever has heard it in either tick', () => {
    const marks = new NoiseMarks()
    marks.record(world(1, [{ ...shot, age: 1 }], { S: [shot], T: [] }))
    // Its second tick: gone from the list, still in the ears.
    marks.record(world(2, [], { S: [shot], T: [shot] }))
    expect(marks.list()).toMatchObject([{ code: 'PIPA', radius: 600, heardBy: ['S', 'T'] }])
    marks.record(world(1 + NOISE_SHOWN_TICKS, []))
    expect(marks.list()).toHaveLength(1)
    marks.record(world(2 + NOISE_SHOWN_TICKS, []))
    expect(marks.list()).toEqual([])
  })

  it('the same noise after a silence starts anew', () => {
    const marks = new NoiseMarks()
    marks.record(world(1, [{ ...shot, age: 1 }], { S: [shot] }))
    marks.record(world(10, [{ ...shot, age: 1 }], { S: [] }))
    expect(marks.list()[0]!.heardBy).toEqual([])
  })

  it('writes the code, the maker and who hears it', () => {
    const mark = { code: 'PIPA', by: 'A', at: [0, 0, 0], radius: 600, tick: 0 } as const
    expect(noiseLabel({ ...mark, heardBy: [] })).toBe('PIPA A → nadie')
    expect(noiseLabel({ ...mark, heardBy: ['B', 'C', 'D', 'E', 'F'] })).toBe('PIPA A → B, C, D +2')
  })
})

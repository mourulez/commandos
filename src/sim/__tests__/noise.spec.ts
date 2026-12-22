import { describe, expect, it } from 'vitest'

import {
  addNoise,
  ageNoises,
  heardNoises,
  MAX_LASTING_NOISES,
  MAX_NOISES,
  NOISE,
  startNoise,
  stopNoise,
  type Noise,
  type OneShotNoise,
} from '../noise'

const noise = (by: string, extra: Partial<Noise> = {}): Noise => ({
  kind: NOISE.danger,
  code: 'PIPA',
  by,
  at: [10, 20, 0],
  sector: 3,
  ...extra,
})
const makers = (list: readonly Noise[]) => list.map((n) => n.by).join('')

describe('the noises made once', () => {
  it('are heard in their tick and in the next one, in the order they were made', () => {
    const list: OneShotNoise[] = []
    addNoise(list, noise('A'))
    addNoise(list, noise('B'))
    expect(list[0]).toEqual({ ...noise('A'), age: 0 })
    expect(makers(list)).toBe('AB')
    ageNoises(list)
    expect(makers(list)).toBe('AB')
    ageNoises(list)
    expect(list).toEqual([])
  })

  it("the last one takes the place of the one that goes (the game's order)", () => {
    const list: OneShotNoise[] = []
    for (const by of 'ab') addNoise(list, noise(by))
    ageNoises(list)
    for (const by of 'XYZ') addNoise(list, noise(by))
    expect(makers(list)).toBe('abXYZ')
    ageNoises(list)
    // b goes and Z takes its place; a goes and Y takes it.
    expect(makers(list)).toBe('YZX')
  })

  it('no more than 128: the next one is lost, and the next tick there is room again', () => {
    const list: OneShotNoise[] = []
    for (let i = 0; i <= MAX_NOISES; i++) addNoise(list, noise(`${i}`))
    expect(list).toHaveLength(128)
    expect(list.some((n) => n.by === '128')).toBe(false)
    ageNoises(list)
    addNoise(list, noise('LATE'))
    expect(list).toHaveLength(128)
    ageNoises(list)
    addNoise(list, noise('IN'))
    expect(makers(list)).toBe('IN')
  })
})

describe('the noises that last', () => {
  it('are there until they stop, after the ones made once', () => {
    const w = { noises: [] as OneShotNoise[], lastingNoises: [] as Noise[] }
    startNoise(w.lastingNoises, noise('D', { kind: NOISE.attention, code: 'DCOY' }))
    addNoise(w.noises, noise('A'))
    expect(makers(heardNoises(w))).toBe('AD')
    for (let i = 0; i < 5; i++) ageNoises(w.noises)
    expect(makers(heardNoises(w))).toBe('D')
    stopNoise(w.lastingNoises, 'D', 'DCOY')
    expect(heardNoises(w)).toEqual([])
  })

  it('starting one that is on leaves it as it was; stopping one that is not does nothing', () => {
    const list: Noise[] = []
    startNoise(list, noise('A'))
    startNoise(list, noise('A', { at: [99, 99, 0] }))
    stopNoise(list, 'A', 'DCOY')
    stopNoise(list, 'B', 'PIPA')
    expect(list).toEqual([noise('A')])
  })

  it('no more than 32; the last one takes the place of the one that stops', () => {
    const list: Noise[] = []
    for (let i = 0; i <= MAX_LASTING_NOISES; i++) startNoise(list, noise(`${i}`))
    expect(list).toHaveLength(32)
    stopNoise(list, '1', 'PIPA')
    expect(list.slice(0, 3).map((n) => n.by)).toEqual(['0', '31', '2'])
    expect(list).toHaveLength(31)
  })
})

import { describe, expect, it } from 'vitest'

import { canHear, hear, NOISE_RADIUS } from '../hearing'
import { addVoice, holdNoise, type Noise, type NoiseCode, type OneShotNoise } from '../noise'

/** The table of the executable (`0x7712e0`), radius by radius. */
const TABLE: [number, NoiseCode[]][] = [
  [1200, ['XPLO', 'XGRA', 'TNKS']],
  [800, ['SIRN', 'TELF']],
  [600, ['PIPA']],
  [500, ['MET1', 'METL', 'METT']],
  [400, ['FUSL', 'MET0', 'DIS1']],
  [300, ['ALRM', 'DCOY', 'TKTK', 'SOLD', 'ESPI', 'LADR', 'CLXN', 'CLBA', 'FTRN']],
  [150, ['VMUE', 'QIEN']],
  [125, ['PING']],
  [80, ['ALTO', 'DETE', 'ATAK']],
  [0, ['MXPL']],
]

const noise = (code: NoiseCode, extra: Partial<Noise> = {}): Noise => ({
  kind: 3,
  code,
  by: 'S',
  at: [1000, 1000, 0],
  sector: 7,
  ...extra,
})

describe('the radius of each code', () => {
  it('has the 28 of the table, and no other', () => {
    const codes = TABLE.flatMap(([, c]) => c)
    expect(codes).toHaveLength(28)
    expect(Object.keys(NOISE_RADIUS).sort()).toEqual([...codes].sort())
  })

  it.each(TABLE.filter(([r]) => r > 0).flatMap(([r, codes]) => codes.map((c) => [c, r] as const)))(
    '%s is heard just inside %i and not just outside',
    (code, radius) => {
      const at = (dx: number, dy: number) => ({ id: 'L', x: 1000 + dx, y: 1000 + dy })
      expect(canHear(at(radius - 0.5, 0), noise(code))).toBe(true)
      expect(canHear(at(0, -(radius - 0.5)), noise(code))).toBe(true)
      expect(canHear(at(radius + 0.5, 0), noise(code))).toBe(false)
      // Strictly: at the radius, not heard.
      expect(canHear(at(radius, 0), noise(code))).toBe(false)
    },
  )

  it('is a circle in plan: the height does not count', () => {
    const ear = { id: 'L', x: 1000, y: 1000 }
    expect(canHear(ear, noise('PIPA', { at: [1000, 1599, 900] }))).toBe(true)
    expect(canHear(ear, noise('PIPA', { at: [1425, 1425, 0] }))).toBe(false)
  })

  it('MXPL is never heard', () => {
    expect(canHear({ id: 'L', x: 1000, y: 1000 }, noise('MXPL'))).toBe(false)
  })
})

describe('what a listener hears', () => {
  const ear = { id: 'L', x: 1000, y: 1000 }

  it('nobody hears its own', () => {
    expect(canHear(ear, noise('XPLO', { by: 'L' }))).toBe(false)
  })

  it('keeps the order, twice the same if there are two, and only the fields of a noise', () => {
    const once: OneShotNoise = { ...noise('PING', { by: 'A' }), age: 1 }
    const heard = hear(ear, [once, noise('PIPA', { by: 'L' }), noise('PING', { by: 'B' }), once])
    expect(heard.map((n) => `${n.code} ${n.by}`)).toEqual(['PING A', 'PING B', 'PING A'])
    expect(heard[0]).toEqual(noise('PING', { by: 'A' }))
    expect(heard[0]!.at).not.toBe(once.at)
  })
})

describe('making noises', () => {
  const who = { id: 'S', x: 1, y: 2, z: 3, sector: 4 }

  it('a voice is a noise, another sound is not', () => {
    const list: OneShotNoise[] = []
    for (const effect of ['ALTO', 'ATAK', 'QIEN', 'VMUE', 'ALRM', 'CAFU'])
      addVoice(list, who, effect)
    expect(list.map((n) => `${n.code} ${n.kind}`)).toEqual([
      'ALTO 2',
      'ATAK 2',
      'QIEN 2',
      'VMUE 2',
      'ALRM 3',
    ])
    expect(list[0]).toMatchObject({ by: 'S', at: [1, 2, 3], sector: 4, age: 0 })
  })

  it('a held noise starts once, goes with its maker and stops', () => {
    const lasting: Noise[] = []
    holdNoise(lasting, noise('METL'), true)
    holdNoise(lasting, noise('METL', { at: [5, 6, 7] }), true)
    expect(lasting).toEqual([noise('METL', { at: [5, 6, 7] })])
    holdNoise(lasting, noise('METL'), false)
    expect(lasting).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'

import { gunMarkHolds, shotMarks, TapMarks, type TapMark } from '../tapMarks'

describe('tap marks', () => {
  it('stay while some of their commandos go on, and go when none does', () => {
    const marks = new TapMarks()
    marks.add('USAR', 10, 20, ['A', 'B'], 'BALSA', 0, 5)
    const going = new Set(['A', 'B'])
    const holds = (u: string, m: TapMark) => m.target === 'BALSA' && going.has(u)
    marks.prune(6, holds)
    expect(marks.marks).toHaveLength(1)
    expect(marks.has('A')).toBe(true)
    going.delete('A')
    marks.prune(7, holds)
    expect(marks.has('A')).toBe(false)
    expect(marks.has('B')).toBe(true)
    going.delete('B')
    marks.prune(8, holds)
    expect(marks.marks).toHaveLength(0)
  })

  it('wait for the tick after their tap: the orders take effect then', () => {
    const marks = new TapMarks()
    marks.add('PIOLET', 0, 0, ['A'], null, 0, 5)
    marks.prune(5, () => false)
    expect(marks.has('A')).toBe(true)
    marks.prune(6, () => false)
    expect(marks.has('A')).toBe(false)
  })

  it('a new tap for a commando takes it from its old mark', () => {
    const marks = new TapMarks()
    marks.add('USAR', 0, 0, ['A'], 'BALSA', 0, 1)
    marks.add('USAR', 5, 5, ['A', 'B'], 'CAMION', 0, 2)
    expect(marks.marks.map((m) => m.target)).toEqual(['CAMION'])
    marks.release(['B'])
    expect(marks.has('B')).toBe(false)
    expect(marks.has('A')).toBe(true)
  })
})

describe("the weapons' marks (OURS)", () => {
  const shooters = [
    { unit: 'A', verb: 'PISTOLA' as const },
    { unit: 'D', verb: 'METRALLETA' as const },
  ]

  it("each one's weapon: its no where it cannot shoot, its yes where the tap is a shot, none cooling", () => {
    expect([
      ...shotMarks(
        shooters,
        () => false,
        () => true,
      ),
    ]).toEqual([
      ['PISTOLA', ['A']],
      ['PTOMIRA', ['D']],
    ])
    expect([
      ...shotMarks(
        shooters,
        () => true,
        () => true,
      ),
    ]).toEqual([
      ['NPISTOLA', ['A']],
      ['NPTOMIRA', ['D']],
    ])
    expect([
      ...shotMarks(
        shooters,
        (u) => u === 'D',
        () => false,
      ),
    ]).toEqual([['NPTOMIRA', ['D']]])
  })

  it('the yes holds while that shot goes on; the no while it is selected; neither with another weapon', () => {
    expect(gunMarkHolds('PTOMIRA', 'METRALLETA', true, true)).toBe(true)
    expect(gunMarkHolds('PTOMIRA', 'METRALLETA', true, false)).toBe(false)
    expect(gunMarkHolds('NPTOMIRA', 'METRALLETA', true, false)).toBe(true)
    expect(gunMarkHolds('NPTOMIRA', 'METRALLETA', false, false)).toBe(false)
    expect(gunMarkHolds('PISTOLA', 'PISTOLA', true, true)).toBe(true)
    expect(gunMarkHolds('NPISTOLA', null, true, false)).toBe(false)
    expect(gunMarkHolds('PISTOLA', 'METRALLETA', true, true)).toBe(false)
    expect(gunMarkHolds('USAR', null, true, false)).toBeNull()
  })
})

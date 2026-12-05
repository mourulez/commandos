import { describe, expect, it } from 'vitest'

import type { SequenceInfo } from '../animation'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { banpe2Calm, SMOKE_TICKS, SoldierBrains } from '../soldiers'
import { World, type UnitInit } from '../world'

/** ALEMAN2.ANM: REPOSO plays 3 frames once in 6 ticks, FUMAR loops 20 frames in 80 ticks. */
const ALEMAN2: Record<string, SequenceInfo> = {
  REPOSO: { name: 'REPOSO', frames: 3, directions: 8, distance: 0, duration: 6, loop: false },
  FUMAR: { name: 'FUMAR', frames: 20, directions: 8, distance: 0, duration: 80, loop: true },
}

const mesh = () =>
  buildNavMesh(
    gridSec(
      Array.from({ length: 10 }, (_, c) => ({ c, r: 0, typeId: 0 })),
      10,
      1,
    ),
  )

function soldiers(brains: SoldierBrains, count: number) {
  const inits: UnitInit[] = Array.from({ length: count }, (_, i) => ({
    id: `S${i}`,
    anim: 'ALEMAN2',
    x: 50 + 100 * i,
    y: 50,
    angle: 30,
    sequences: ALEMAN2,
    behaviour: banpe2Calm(brains),
  }))
  return new World(mesh(), inits)
}

describe('SoldierBrains', () => {
  it('hands out the waits of the table, from its second factor', () => {
    const brains = new SoldierBrains()
    const waits = Array.from({ length: 6 }, () => brains.nextWait())
    // 0.3, 0.7, 0.4, 0.2, 0.9, 1.0 → trunc(f · 700 + 300); 0.7 as a float is a hair under.
    expect(waits).toEqual([510, 789, 580, 440, 929, 1000])
  })

  it('wraps after 40 waits', () => {
    const brains = new SoldierBrains()
    for (let i = 0; i < 39; i++) brains.nextWait()
    expect(brains.nextWait()).toBe(370)
    expect(brains.nextWait()).toBe(510)
  })
})

describe('A BANPE2 soldier at ease', () => {
  it('smokes for 500 ticks after its first wait, then stands at REPOSO and waits again', () => {
    const brains = new SoldierBrains()
    const w = soldiers(brains, 1)
    const s = w.unit('S0')!
    const seen: string[] = []
    let firstSmoke = -1
    let lastSmoke = -1
    for (let tick = 1; tick <= 2400; tick++) {
      w.step()
      if (s.sequence === 'FUMAR') {
        if (firstSmoke < 0) firstSmoke = tick
        lastSmoke = tick
      }
      if (seen[seen.length - 1] !== s.sequence) seen.push(s.sequence)
    }
    // Settles on tick 1 with a wait of 510; the countdown runs from tick 2.
    expect(firstSmoke).toBe(511)
    expect(seen.slice(0, 3)).toEqual(['REPOSO', 'FUMAR', 'REPOSO'])
    // The next wait is 789, so it smokes again from tick 511 + 500 + 789.
    expect(lastSmoke).toBe(511 + SMOKE_TICKS + 789 + SMOKE_TICKS - 1)
    expect(brains.waits).toBe(3)
  })

  it('loops FUMAR at 4 ticks per frame and plays REPOSO again from its first frame', () => {
    const w = soldiers(new SoldierBrains(), 1)
    const s = w.unit('S0')!
    for (let i = 0; i < 510; i++) w.step()
    const frames: number[] = []
    for (let i = 0; i < 84; i++) {
      w.step()
      frames.push(s.frame)
    }
    expect(frames.slice(0, 9)).toEqual([0, 0, 0, 1, 1, 1, 1, 2, 2])
    expect(frames[80]).toBe(0)
    // Smoking from tick 511 to 1010: REPOSO again on tick 1011.
    for (let i = 0; i < SMOKE_TICKS - 83; i++) w.step()
    expect(s.sequence).toBe('REPOSO')
    expect(s.frame).toBe(0)
  })

  it('takes its first wait in the order of the units, from the shared counter', () => {
    const brains = new SoldierBrains()
    const w = soldiers(brains, 3)
    const starts = new Map<string, number>()
    for (let tick = 1; tick <= 800; tick++) {
      w.step()
      for (const u of w.units)
        if (u.sequence === 'FUMAR' && !starts.has(u.id)) starts.set(u.id, tick)
    }
    expect(Object.fromEntries(starts)).toEqual({ S0: 511, S1: 790, S2: 581 })
    expect(brains.smoking).toBe(3)
  })

  it('does not start while more than 14 are smoking, and waits again', () => {
    const brains = new SoldierBrains()
    brains.smoking = 15
    const w = soldiers(brains, 1)
    for (let i = 0; i < 520; i++) w.step()
    expect(w.unit('S0')!.sequence).toBe('REPOSO')
    expect(brains.waits).toBe(2)
  })
})

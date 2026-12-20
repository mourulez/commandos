import { describe, expect, it } from 'vitest'

import {
  createSparks,
  dustColor,
  dustSparks,
  sparkColors,
  SPARKS,
  stepSparks,
  type Sparks,
} from '../sparks'

const live = (s: Sparks) => s.sparks.filter((p) => p.live).length
const make = (angleRand = 30, gravity = 0.4) => createSparks({ angleRand, gravity }, 0)[0]
const AT: [number, number] = [1000.7, 800.2]

describe("a piece's sparks (ClassAcPSChispas, ClassFireBolt)", () => {
  it('colour from [255 200 96] to twice it in sixteenths, up to the middle and back (FUN_00480020)', () => {
    const table = sparkColors(SPARKS.color)
    expect(table).toHaveLength(16)
    // RGB565: 255 → 248, 200 → 200, 96 → 96.
    expect(table[0]).toBe(0xf8c860)
    // The 8th: green 200 + 8 · 3.4375 = 227.5 → 224, blue 96 + 8 · 6 = 144.
    expect(table[8]).toBe(0xf8e090)
    for (let i = 1; i < 8; i++) expect(table[16 - i]).toBe(table[i])
  })

  it('are made free and stopped, each with its factor: 0.8, a bit more on the even ones', () => {
    const [s, counter] = createSparks({ angleRand: 30, gravity: 0.4 }, 7)
    expect(counter).toBe(7 + SPARKS.count)
    expect(s).toMatchObject({ free: 32, stopped: true, on: true, done: false })
    expect(s.box).toEqual([-100, -100, 200, 200])
    expect(s.sparks[0]!.k).toBeCloseTo(0.8, 6)
    expect(s.sparks[1]!.k).toBeCloseTo(0.8, 6)
    expect(s.sparks[2]!.k).toBeCloseTo(0.81, 4)
    // Each takes the next of the game's count as its colour phase.
    expect(s.sparks.map((p) => p.phase).slice(0, 3)).toEqual([8, 9, 10])
  })

  it('go to the piece on their first tick and give birth from the second, 5 a tick, 4 ticks of 5', () => {
    const s = make()
    stepSparks(s, AT)
    expect(live(s)).toBe(0)
    expect([s.x, s.y]).toEqual([1000, 800])
    expect(s.countdown).toBe(5)
    const counts: number[] = []
    for (let t = 0; t < 7; t++) {
      stepSparks(s, AT)
      counts.push(live(s))
    }
    // The box went with it: −100 + 1000, −100 + 800.
    expect(s.box).toEqual([900, 700, 200, 200])
    // The 5th tick after it stopped gives no birth.
    expect(counts).toEqual([5, 10, 15, 20, 20, 25, 30])
  })

  it('are born round it, going up at −90° give or take ANGRAND, at 4 times their factor', () => {
    const s = make()
    stepSparks(s, AT)
    stepSparks(s, AT)
    for (const p of s.sparks.filter((q) => q.live)) {
      expect(Math.abs(p.x - 1000)).toBeLessThanOrEqual(1 + Math.abs(p.vx) + 0.001)
      expect(p.vy).toBeLessThan(0)
      // At most 30° off: |vx| ≤ sin 30° of the speed.
      expect(Math.abs(p.vx)).toBeLessThanOrEqual(4 * p.k * 0.5 + 1e-4)
      expect(p.xi).toBe(Math.trunc(p.x * 256))
      expect(p.yi).toBe(Math.trunc(p.y * 256))
    }
  })

  it('fall with their gravity by their factor, and change colour every tick', () => {
    const s = make(10, 0.4)
    stepSparks(s, AT)
    stepSparks(s, AT)
    stepSparks(s, AT)
    const p = s.sparks.find((q) => q.live && q.age > 0)!
    const { vy, phase } = p
    stepSparks(s, AT)
    expect(p.vy).toBeCloseTo(vy + 0.4 * p.k, 5)
    expect(p.phase).toBe((phase + 1) & 0xff)
    expect(p.color).toBe(s.colors[p.phase & 15])
  })

  it('live 32 ticks; once off, it stops giving birth and ends a tick after the last one dies', () => {
    const s = make()
    stepSparks(s, AT)
    stepSparks(s, AT)
    s.on = false
    // Off, it still gives birth in the tick it is told (it stops after its sparks' turn).
    stepSparks(s, null)
    expect(s.stopped).toBe(true)
    expect(live(s)).toBe(10)
    let ticks = 1
    while (!s.done && ticks < 100) {
      stepSparks(s, null)
      ticks++
      expect(live(s)).toBeLessThanOrEqual(10)
    }
    // The last ones, born then, die in their 32nd tick; the system sees none left a tick later.
    expect(ticks).toBe(34)
    expect(live(s)).toBe(0)
  })

  it('die the tick after they leave their box, 100 round where it is', () => {
    const s = make(0, 0)
    stepSparks(s, AT)
    // Straight up at 3.2 to 4.3 a tick, the first ones leave the box (700 on) before their 32nd.
    let out = -1
    for (let t = 0; t < 40 && out < 0; t++) {
      stepSparks(s, AT)
      out = s.sparks.findIndex((p) => p.live && p.yi < 700 * 256)
    }
    expect(out).toBeGreaterThanOrEqual(0)
    const p = s.sparks[out]!
    expect(p.age).toBeLessThan(32)
    stepSparks(s, AT)
    // Born again where the system is, or free.
    expect(!p.live || p.age === 0).toBe(true)
  })
})

describe("a shot's dust sparks (FUN_005d1380)", () => {
  it('take the colour of the ground: water, snow (or sand without .SNOW), the rest', () => {
    expect(dustColor(1, true)).toEqual([0, 150, 160])
    expect(dustColor(3, false)).toEqual([0, 150, 160])
    expect(dustColor(2, true)).toEqual([200, 190, 210])
    expect(dustColor(2, false)).toEqual([176, 148, 104])
    expect(dustColor(0, true)).toEqual([196, 93, 0])
    expect(dustColor(undefined, true)).toEqual([196, 93, 0])
  })

  it('are 16 of life 32 up (−90), with a gravity of 0.2 to 0.6 and ANGRAND 10–69, 10–19 on water', () => {
    let seed = 1
    for (let i = 0; i < 200; i++) {
      const [ground, s1] = dustSparks(0, true, seed)
      const [water, s2] = dustSparks(3, true, s1)
      seed = s2
      expect(ground).toMatchObject({ count: 16, life: 32, angle: -90, posRand: 1 })
      expect(ground.gravity).toBeGreaterThanOrEqual(0.2)
      expect(ground.gravity).toBeLessThan(0.6)
      expect(ground.angleRand).toBeGreaterThanOrEqual(10)
      expect(ground.angleRand).toBeLessThan(70)
      expect(water.angleRand).toBeGreaterThanOrEqual(10)
      expect(water.angleRand).toBeLessThan(20)
    }
  })
})

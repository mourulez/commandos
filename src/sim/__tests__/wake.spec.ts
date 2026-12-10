// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  createWake,
  foldDegrees,
  forEachWakeDot,
  hoseRamp,
  rgb565ToRgb,
  stepWake,
  WAKE_LIFE,
  WAKE_SPAWNS_PER_TICK,
  wakeAngle,
  type WakeParams,
  type WakeState,
} from '../wake'

/** The patrol boat's AcPSTail (MAPA0001.MIS, LANCHA). */
const BOAT: WakeParams = {
  particles: 800,
  fixedAngles: [
    [-15, 15, 40],
    [15, 45, 45],
    [45, 75, 50],
    [-75, 105, 110],
    [105, 135, 115],
    [135, 165, 120],
    [165, 195, 240],
    [195, 225, 245],
    [225, 255, 250],
    [255, 285, -70],
    [285, 315, -65],
    [315, 345, -60],
  ],
  hoses: [
    { x: -35, y: 30, forceMod: 1, forceAngle: 135, color: [0, 127, 127] },
    { x: -40, y: -15, forceMod: 1, forceAngle: -135, color: [0, 127, 127] },
  ],
}

const dots = (w: WakeState) => {
  const out: [number, number, number][] = []
  forEachWakeDot(w, (x, y, c) => out.push([x, y, c]))
  return out
}

describe('the wake (AcPSTail, ClassWaterTail)', () => {
  it('folds angles as FUN_004e5750: 360 added once to a negative one, then C % on the degrees', () => {
    expect(foldDegrees(-15)).toBe(345)
    expect(foldDegrees(359.5)).toBe(359.5)
    expect(foldDegrees(360)).toBe(0)
    expect(foldDegrees(400.25)).toBe(40.25)
    expect(foldDegrees(-400)).toBe(-40)
  })

  it('turns the boat angle with the first .FIXEDANGLES range that holds it, folded at load', () => {
    const { fixedAngles } = createWake(BOAT)
    expect(fixedAngles[0]).toEqual([345, 15, 40])
    expect(fixedAngles[3]).toEqual([285, 105, 110])
    expect(fixedAngles[9]).toEqual([255, 285, 290])
    const angle = (a: number) => wakeAngle(fixedAngles, a)
    expect([angle(0), angle(350), angle(370), angle(15), angle(80), angle(200)]).toEqual([
      40, 40, 40, 45, 110, 245,
    ])
    // [−75 105] wraps once folded, and comes before [285 315] and [315 345]: they never match.
    expect([angle(300), angle(330), angle(270)]).toEqual([110, 110, 290])
    // No range: the angle itself, folded.
    expect(wakeAngle([], -90)).toBe(270)
  })

  it('builds a hose ramp halfway to white and back, in RGB565 (FUN_0047fe20)', () => {
    const ramp = hoseRamp([0, 127, 127])
    expect(Array.from(ramp)).toEqual([
      0x03ef, 0x0c30, 0x1c71, 0x2cb2, 0x3cf3, 0x4d34, 0x5d75, 0x6db6, 0x7df7, 0x6db6, 0x5d75,
      0x4d34, 0x3cf3, 0x2cb2, 0x1c71, 0x0c30,
    ])
    expect(rgb565ToRgb(0x7df7)).toBe(0x7bbebd)
    expect(rgb565ToRgb(0xffff)).toBe(0xffffff)
    expect(rgb565ToRgb(0)).toBe(0)
  })

  it('keeps the particles in a box that the last hose sizes on its own (FUN_00485350)', () => {
    const w = createWake(BOAT)
    // Real extremes would give ±190 × ±180; the last hose (−40, −15) overwrites them: ±165.
    expect([w.boxX, w.boxY, w.boxW, w.boxH]).toEqual([-190, -165, 380, 330])
  })

  it('throws nothing while the emitter is still, and 5 a tick once it moves, after a frame', () => {
    const w = createWake(BOAT)
    // On its first tick the system takes its place: the jump from (0, 0) is a move.
    stepWake(w, [500, 400], 235)
    stepWake(w, [500, 400], 235)
    expect(w.moving).toBe(true)
    expect(dots(w)).toHaveLength(0)
    for (let t = 0; t < 10; t++) stepWake(w, [500, 400], 235)
    expect(w.moving).toBe(false)
    expect(dots(w)).toHaveLength(0)
    // Moving: from the next update on, WAKE_SPAWNS_PER_TICK a tick until the first ones die.
    let x = 500
    const alive: number[] = []
    for (let t = 0; t < 60; t++) {
      stepWake(w, [--x, 400], 235)
      alive.push(dots(w).length)
    }
    expect(alive.slice(0, 4)).toEqual([0, 5, 10, 15])
    expect(Math.max(...alive)).toBe(WAKE_SPAWNS_PER_TICK * WAKE_LIFE)
    // Stopped: the update sees the last move one tick late, then the last ones live their life.
    for (let t = 0; t < WAKE_LIFE; t++) stepWake(w, [x, 400], 235)
    expect(dots(w)).toHaveLength(WAKE_SPAWNS_PER_TICK)
    stepWake(w, [x, 400], 235)
    expect(dots(w)).toHaveLength(0)
  })

  it('throws from each hose in turn, turned by the system angle, with the fan alternating', () => {
    const w = createWake({
      particles: 4,
      fixedAngles: [],
      hoses: [
        { x: 10, y: 0, forceMod: 2, forceAngle: 0, color: [255, 255, 255] },
        { x: 0, y: 10, forceMod: 2, forceAngle: 0, color: [255, 255, 255] },
      ],
    })
    stepWake(w, [100, 100], 90)
    stepWake(w, [101, 100], 90)
    stepWake(w, [102, 100], 90)
    // The emitter the update ran with: (101, 100). The first particle comes out of hose 1 (polar
    // 90° + 90°), the second out of hose 0 (0° + 90°, its height squashed by 0.64).
    expect(w.px[0]).toBeCloseTo(91, 4)
    expect(w.py[0]).toBeCloseTo(100, 4)
    expect(w.px[1]).toBeCloseTo(101, 4)
    expect(w.py[1]).toBeCloseTo(106.4, 4)
    // Speed share 0.4 for both (index 0 and an odd one); the second wrapped the hoses: fan +1°.
    expect(w.vx[0]).toBeCloseTo(0, 5)
    expect(w.vy[0]).toBeCloseTo(0.8, 5)
    const thrown = (91 * Math.PI) / 180
    expect(w.vx[1]).toBeCloseTo(0.8 * Math.cos(thrown), 5)
    expect(w.vy[1]).toBeCloseTo(0.8 * Math.sin(thrown), 5)
    expect(dots(w).map(([x, y]) => [x, y])).toEqual([
      [91, 100],
      [101, 106],
      [91, 100],
      [101, 106],
    ])
  })

  it('frees a particle that leaves the box before its life ends', () => {
    const w = createWake({
      particles: 2,
      fixedAngles: [],
      hoses: [{ x: 0, y: 0, forceMod: 100, forceAngle: 0, color: [0, 0, 0] }],
    })
    stepWake(w, [0, 1], 0)
    stepWake(w, [0, 2], 0)
    stepWake(w, [0, 2], 0)
    expect(dots(w)).toHaveLength(2)
    // 40 px a tick (100 × 0.4): past the ±150 box after the fourth move, freed on the next tick.
    const counts: number[] = []
    for (let t = 0; t < 5; t++) {
      stepWake(w, [0, 2], 0)
      counts.push(dots(w).length)
    }
    expect(counts).toEqual([2, 2, 2, 2, 0])
  })
})

import { describe, expect, it } from 'vitest'

import {
  DEFAULT_BURN_TIME,
  FADE_STEP,
  FIRE_LOOP,
  FLAME,
  HOUSE_IMPACTS,
  LOOP_VOLUME,
  RUIN,
  STATIC_IMPACTS,
  SWAP_DELAY,
  createDestructible,
  hitDestructible,
  houseSound,
  impactCounts,
  stepDestructible,
  type DestructibleInit,
} from '../destructible'
import { IMPACT, IMPACT_TYPE_NAMES } from '../explosion'

function init(overrides: Partial<DestructibleInit> = {}): DestructibleInit {
  return {
    id: 'CASA01A',
    kind: 'house',
    x: 0,
    y: 0,
    z: 0,
    volume: { kind: 'cylinder', radius: 20, height: 60 },
    counts: impactCounts(HOUSE_IMPACTS),
    burnTime: DEFAULT_BURN_TIME,
    swaps: [{ poly: 'CASA01A', pairs: [] }],
    flamePoly: 'CASA01EXP1',
    flameCount: 3,
    blast: { type: 0x11, radius: 100, power: 0 },
    burst: 'XCA0',
    loop: FIRE_LOOP,
    soundAt: [0, 0],
    ...overrides,
  }
}

describe('the receptor of impacts (ReceptorImpactosPorNumero)', () => {
  it('counts the types it is given and none of the others', () => {
    const counts = impactCounts(HOUSE_IMPACTS)
    expect(counts).toHaveLength(IMPACT_TYPE_NAMES.length)
    expect(counts.filter((c) => c !== -1)).toEqual([1, 1, 1])
    expect(counts[IMPACT.bomb]).toBe(1)
    expect(counts[IMPACT.minorBlast]).toBe(1)
    expect(counts[IMPACT.tankShell]).toBe(1)
    expect(impactCounts(STATIC_IMPACTS)[IMPACT.fire]).toBe(8)
    expect(impactCounts(HOUSE_IMPACTS, { BOMBA: 3, EXPLOTAVEH: -1 })[IMPACT.bomb]).toBe(3)
  })

  it('a house gives way to a minor explosion; not to a shot, its own blast or once it burns', () => {
    const d = createDestructible(init(), 0)
    expect(hitDestructible(d, IMPACT.shot, null)).toBe(false)
    expect(hitDestructible(d, IMPACT.minorBlast, 'CASA01A')).toBe(false)
    expect(d.state).toBe(RUIN.standing)
    expect(hitDestructible(d, IMPACT.minorBlast, 'BARRIL1')).toBe(true)
    expect(d).toMatchObject({ state: RUIN.burning, step: 1 })
    expect(hitDestructible(d, IMPACT.bomb, 'BOMBA1')).toBe(false)
  })

  it('a tree takes eight fires; electricity does not blow anything up', () => {
    const d = createDestructible(
      init({
        id: 'ARBOL01',
        kind: 'static',
        counts: impactCounts(STATIC_IMPACTS, { ELECTRICO: 1 }),
      }),
      0,
    )
    expect(hitDestructible(d, IMPACT.electric, null)).toBe(false)
    for (let i = 0; i < 7; i++) expect(hitDestructible(d, IMPACT.fire, null)).toBe(false)
    expect(hitDestructible(d, IMPACT.fire, null)).toBe(true)
  })
})

describe('a house burning (ClassAcExplotaBase, AnimLlamaradasTiles)', () => {
  it('sounds by the radius of its volume when it has no .SONFIS', () => {
    expect(houseSound(70)).toBe('XCA0')
    expect(houseSound(71)).toBe('XCA1')
    expect(houseSound(140)).toBe('XCA1')
    expect(houseSound(141)).toBe('XCA2')
  })

  it('starts, swaps its tiles 4 ticks into the fire, burns .TIEMPO ticks and is left in ruins', () => {
    const d = createDestructible(init({ flameCount: 0 }), 0)
    hitDestructible(d, IMPACT.minorBlast, null)
    expect(stepDestructible(d)).toEqual({ started: true, swapped: false })
    expect(d).toMatchObject({ step: 2, counter: DEFAULT_BURN_TIME })
    expect(d.sound).toEqual({ effect: FIRE_LOOP, volume: LOOP_VOLUME })
    const swaps: number[] = []
    for (let tick = 1; tick <= DEFAULT_BURN_TIME; tick++) {
      if (stepDestructible(d).swapped) swaps.push(tick)
    }
    expect(swaps).toEqual([SWAP_DELAY + 1])
    expect(d).toMatchObject({ step: 3, counter: 0, state: RUIN.burning, swapped: true })
    // The last tick of the fire, the counter at 1.
    expect(d.sound!.volume).toBe(FADE_STEP)
    expect(stepDestructible(d)).toEqual({ started: false, swapped: false })
    expect(d).toMatchObject({ state: RUIN.ruined, sound: null })
    // Ruined, nothing more.
    expect(stepDestructible(d)).toEqual({ started: false, swapped: false })
    expect(hitDestructible(d, IMPACT.bomb, null)).toBe(false)
  })

  it('its loop fades in the last 9 ticks of the fire, 0.09375 a tick', () => {
    const d = createDestructible(init({ flameCount: 0, burnTime: 10 }), 0)
    hitDestructible(d, IMPACT.minorBlast, null)
    stepDestructible(d)
    const volumes: number[] = []
    for (let i = 0; i < 10; i++) {
      stepDestructible(d)
      volumes.push(d.sound!.volume)
    }
    expect(volumes).toEqual(
      [0.75, 0.75, 8, 7, 6, 5, 4, 3, 2, 1].map((n, i) => (i < 2 ? n : n * FADE_STEP)),
    )
  })

  it('its flames run through the 11 frames, light again while it burns and go out after', () => {
    const d = createDestructible(init({ flameCount: 6 }), 0)
    hitDestructible(d, IMPACT.minorBlast, null)
    stepDestructible(d)
    // Started on random frames, alight, not drawn until the fire's first tick.
    expect(d.flameAlight).toEqual(Array(6).fill(true))
    expect(d.flames).toEqual(Array(6).fill(-1))
    const seen = new Set<number>()
    const jumps: number[][] = []
    let ticks = 0
    while (d.state === RUIN.burning && ticks < 200) {
      const before = [...d.flames]
      stepDestructible(d)
      d.flames.forEach((f, i) => {
        // A frame follows the one before it, or a flame lights again on frame 0.
        if (f > 0 && before[i]! >= 0 && f !== before[i]! + 1) jumps.push([before[i]!, f])
        seen.add(f)
      })
      ticks++
    }
    expect(d.state).toBe(RUIN.ruined)
    expect(jumps).toEqual([])
    expect(d.flames).toEqual(Array(6).fill(-1))
    // Every frame of the flame, and nothing else: -1 is not drawn.
    expect([...seen].sort((a, b) => a - b)).toEqual(
      Array.from({ length: FLAME.frames + 1 }, (_, i) => i - 1),
    )
    // At most 11 ticks of flames after the fire.
    expect(ticks).toBeLessThanOrEqual(DEFAULT_BURN_TIME + 12)
  })

  it('burns the same way every time: its random numbers are seeded by its name', () => {
    const run = () => {
      const d = createDestructible(init({ flameCount: 5 }), 0)
      hitDestructible(d, IMPACT.minorBlast, null)
      const frames: number[][] = []
      while (d.state === RUIN.burning) {
        stepDestructible(d)
        frames.push([...d.flames])
      }
      return frames
    }
    expect(run()).toEqual(run())
  })
})

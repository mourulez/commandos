import { describe, expect, it } from 'vitest'

import type { SequenceInfo } from '../animation'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec, ringSec } from '../nav/__tests__/fixtures'
import { World, type UnitInit } from '../world'

const seq = (name: string, frames: number, distance: number, duration: number, loop = true) =>
  ({ name, frames, directions: 8, distance, duration, loop }) satisfies SequenceInfo

/** The commando's sequences, as in COMANDO.ANM. */
const COMANDO_SEQUENCES: Record<string, SequenceInfo> = {
  ANDAR: seq('ANDAR', 8, 33, 0),
  CORRE: seq('CORRE', 8, 75, 0),
  ARRASTRARSE: { ...seq('ARRASTRARSE', 8, 30, 0), directions: 16 },
  REPOSO: seq('REPOSO', 1, 0, 2, false),
  AGACHARSE: { ...seq('AGACHARSE', 3, 0, 6, false), directions: 16 },
}

/** A long strip of ground (x 0..1000), with shallow water from x 500 if asked. */
function strip(water = false) {
  const cells = Array.from({ length: 10 }, (_, c) => ({ c, r: 0, typeId: water && c >= 5 ? 1 : 0 }))
  return buildNavMesh(gridSec(cells, 10, 1))
}

function world(mesh = strip(), init: Partial<UnitInit> = {}) {
  return new World(mesh, [
    { id: 'C', anim: 'COMANDO', x: 50, y: 50, angle: 135, sequences: COMANDO_SEQUENCES, ...init },
  ])
}

function run(w: World, ticks: number) {
  for (let i = 0; i < ticks; i++) w.step()
}

describe('World movement', () => {
  it('walks 2.5 world units per tick', () => {
    const w = world()
    w.command({ type: 'moveTo', unit: 'C', x: 950, y: 50, run: false })
    run(w, 10)
    const c = w.unit('C')!
    expect(c.x).toBeCloseTo(75)
    expect(c.stepDistance).toBeCloseTo(2.5)
    expect(World.mode(c)).toBe('walk')
    expect(c.angle).toBeCloseTo(0)
  })

  it('runs 6 world units per tick (COMANDO)', () => {
    const w = world()
    w.command({ type: 'moveTo', unit: 'C', x: 950, y: 50, run: true })
    run(w, 10)
    expect(w.unit('C')!.x).toBeCloseTo(110)
    expect(World.mode(w.unit('C')!)).toBe('run')
  })

  it('crawls at the walking speed and ignores a run order while crouched', () => {
    const w = world()
    w.command({ type: 'crouch', unit: 'C', crouched: true })
    run(w, 6) // AGACHARSE: 6 ticks, no movement
    w.command({ type: 'moveTo', unit: 'C', x: 950, y: 50, run: true })
    run(w, 10)
    const c = w.unit('C')!
    expect(c.x).toBeCloseTo(75)
    expect(World.mode(c)).toBe('crawl')
    expect(c.sequence).toBe('ARRASTRARSE')
  })

  it('moves at half speed in water', () => {
    const w = world(strip(true), { x: 520 })
    w.command({ type: 'moveTo', unit: 'C', x: 950, y: 50, run: false })
    run(w, 10)
    expect(w.unit('C')!.x).toBeCloseTo(532.5)
  })

  it('splits the last ticks into equal steps and stops exactly on the target', () => {
    const w = world()
    w.command({ type: 'moveTo', unit: 'C', x: 59, y: 50, run: false })
    // 9 units at 2.5: 4 ticks of 2.25, not 2.5 + 2.5 + 2.5 + 1.5.
    const steps: number[] = []
    for (let i = 0; i < 6; i++) {
      w.step()
      steps.push(w.unit('C')!.stepDistance)
    }
    expect(steps.slice(0, 4).every((s) => Math.abs(s - 2.25) < 1e-9)).toBe(true)
    expect(steps.slice(4)).toEqual([0, 0])
    expect(w.unit('C')!.x).toBe(59)
    expect(w.unit('C')!.sequence).toBe('REPOSO')
  })

  it('ignores an order closer than 2 units', () => {
    const w = world()
    w.command({ type: 'moveTo', unit: 'C', x: 51, y: 50, run: false })
    w.step()
    expect(w.unit('C')!.x).toBe(50)
    expect(w.unit('C')!.path).toEqual([])
  })

  it('takes a second order into a rock after reaching the point the first one corrected to', () => {
    // Both orders resolve to the same nearest walkable point, where the commando already stands.
    const w = world(buildNavMesh(ringSec()))
    w.command({ type: 'moveTo', unit: 'C', x: 150, y: 120, run: false })
    run(w, 100)
    const c = w.unit('C')!
    const at = [c.x, c.y]
    w.command({ type: 'moveTo', unit: 'C', x: 150, y: 130, run: false })
    expect(() => w.step()).not.toThrow()
    expect([c.x, c.y]).toEqual(at)
    w.command({ type: 'moveTo', unit: 'C', x: 50, y: 50, run: false })
    run(w, 100)
    expect([c.x, c.y]).toEqual([50, 50])
  })

  it('keeps the previous position for the render to interpolate', () => {
    const w = world()
    w.command({ type: 'moveTo', unit: 'C', x: 950, y: 50, run: false })
    run(w, 3)
    const c = w.unit('C')!
    expect(c.prevX).toBeCloseTo(55)
    expect(c.x).toBeCloseTo(57.5)
  })

  it('is deterministic', () => {
    const a = world()
    const b = world()
    for (const w of [a, b]) {
      w.command({ type: 'moveTo', unit: 'C', x: 700, y: 70, run: true })
      run(w, 13)
      w.command({ type: 'crouch', unit: 'C', crouched: true })
      run(w, 40)
    }
    expect(JSON.stringify(a.units)).toBe(JSON.stringify(b.units))
  })
})

describe('World animation', () => {
  it('advances the walking frames with the distance walked (33 units per 8 frames)', () => {
    const w = world()
    w.command({ type: 'moveTo', unit: 'C', x: 950, y: 50, run: false })
    const frames: number[] = []
    for (let i = 0; i < 14; i++) {
      w.step()
      frames.push(w.unit('C')!.frame)
    }
    // Frame = trunc(2.5·t / 33 · 8): 1.65 ticks per frame, the cycle wraps after 13.2 ticks.
    expect(frames).toEqual([0, 1, 1, 2, 3, 3, 4, 4, 5, 6, 6, 7, 7, 0])
    expect(w.unit('C')!.sequence).toBe('ANDAR')
  })

  it('plays AGACHARSE (2 ticks per frame) before crawling, and backwards to stand up', () => {
    const w = world()
    w.command({ type: 'crouch', unit: 'C', crouched: true })
    const down: [string, number][] = []
    for (let i = 0; i < 7; i++) {
      w.step()
      down.push([w.unit('C')!.sequence, w.unit('C')!.frame])
    }
    expect(down).toEqual([
      ['AGACHARSE', 0],
      ['AGACHARSE', 1],
      ['AGACHARSE', 1],
      ['AGACHARSE', 2],
      ['AGACHARSE', 2],
      ['ARRASTRARSE', 0],
      ['ARRASTRARSE', 0],
    ])
    w.command({ type: 'crouch', unit: 'C', crouched: false })
    w.step()
    expect([w.unit('C')!.sequence, w.unit('C')!.frame]).toEqual(['AGACHARSE', 2])
    run(w, 6)
    expect(w.unit('C')!.sequence).toBe('REPOSO')
  })
})

describe('World obstacles (CHOQ)', () => {
  const TRUNK = { x: 300, y: 50, z: 0, height: 159, polygon: null, radius: 5 }

  function withTrunk() {
    return new World(
      strip(),
      [{ id: 'C', anim: 'COMANDO', x: 50, y: 50, angle: 0, sequences: COMANDO_SEQUENCES }],
      { obstacles: [TRUNK] },
    )
  }

  it('walks around a trunk in the way and arrives', () => {
    const w = withTrunk()
    w.command({ type: 'moveTo', unit: 'C', x: 550, y: 50, run: false })
    const c = w.unit('C')!
    for (let i = 0; i < 400 && (i === 0 || c.path.length > 0); i++) {
      w.step()
      expect(Math.hypot(c.x - 300, c.y - 50)).toBeGreaterThanOrEqual(15 - 1e-6)
    }
    expect([c.x, c.y]).toEqual([550, 50])
  })

  it('slides out of a trunk on a stale route and searches again when stuck', () => {
    const w = withTrunk()
    w.command({ type: 'moveTo', unit: 'C', x: 550, y: 50, run: false })
    w.step()
    const c = w.unit('C')!
    // A route straight through the trunk, as if it had been computed without it.
    c.path = [[550, 50]]
    for (let i = 0; i < 400 && c.path.length > 0; i++) {
      w.step()
      expect(Math.hypot(c.x - 300, c.y - 50)).toBeGreaterThanOrEqual(15 - 1e-6)
    }
    expect([c.x, c.y]).toEqual([550, 50])
  })

  it('collides with the cylinder given by the MIS', () => {
    const w = new World(
      strip(),
      [
        {
          id: 'C',
          anim: 'COMANDO',
          x: 50,
          y: 50,
          angle: 0,
          sequences: COMANDO_SEQUENCES,
          radius: 20,
          height: 40,
        },
      ],
      { obstacles: [TRUNK] },
    )
    w.command({ type: 'moveTo', unit: 'C', x: 550, y: 50, run: true })
    const c = w.unit('C')!
    for (let i = 0; i < 200 && (i === 0 || c.path.length > 0); i++) {
      w.step()
      expect(Math.hypot(c.x - 300, c.y - 50)).toBeGreaterThanOrEqual(25 - 1e-6)
    }
    expect([c.x, c.y]).toEqual([550, 50])
  })
})

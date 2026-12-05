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
    run(w, 4)
    expect(w.unit('C')!.x).toBeCloseTo(74)
    expect(World.mode(w.unit('C')!)).toBe('run')
  })

  it('lands on each route point in equal steps and stands still there for a tick', () => {
    // The first route point is where the line meets the edge at x = 100, one unit past it.
    const w = world()
    w.command({ type: 'moveTo', unit: 'C', x: 950, y: 50, run: true })
    const c = w.unit('C')!
    const xs: number[] = []
    for (let i = 0; i < 11; i++) {
      w.step()
      xs.push(Math.round(c.x * 100) / 100)
    }
    // 51 to go: four steps of 6, then 21 left (under four steps) split into 5.25 each.
    expect(xs).toEqual([56, 62, 68, 74, 80, 85.25, 90.5, 95.75, 101, 101, 107])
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

  it('turns to the point at once and keeps the facing when the point is near', () => {
    const far = world()
    far.command({ type: 'moveTo', unit: 'C', x: 950, y: 50, run: false })
    far.step()
    expect(far.unit('C')!.angle).toBeCloseTo(0)
    // 9 away is within √1.5 · 10: the facing stays at the MIS angle while it walks east.
    const near = world()
    near.command({ type: 'moveTo', unit: 'C', x: 59, y: 50, run: false })
    near.step()
    const c = near.unit('C')!
    expect(c.x).toBeCloseTo(52.25)
    expect(c.angle).toBeCloseTo(135)
    // The walking clock goes by the step projected on that facing: backwards.
    expect(c.distancePos).toBeCloseTo(2.25 * Math.cos((135 * Math.PI) / 180))
  })

  it('turns half of the way each tick in water', () => {
    const w = world(strip(true), { x: 520 })
    w.command({ type: 'moveTo', unit: 'C', x: 950, y: 50, run: false })
    const angles: number[] = []
    for (let i = 0; i < 3; i++) {
      w.step()
      angles.push(w.unit('C')!.angle)
    }
    expect(angles[0]).toBeCloseTo(67.5)
    expect(angles[1]).toBeCloseTo(33.75)
    expect(angles[2]).toBeCloseTo(16.875)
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

  function withTrunk(init: Partial<UnitInit> = {}) {
    return new World(
      strip(),
      [{ id: 'C', anim: 'COMANDO', x: 50, y: 50, angle: 0, sequences: COMANDO_SEQUENCES, ...init }],
      { obstacles: [TRUNK] },
    )
  }

  /** Steps until the order is over, checking the unit never gets inside the trunk. */
  function walkOut(w: World, clearance: number, ticks = 600) {
    const c = w.unit('C')!
    let grid = false
    for (let i = 0; i < ticks && (i === 0 || c.path.length > 0); i++) {
      w.step()
      grid ||= c.grid !== null
      expect(Math.hypot(c.x - 300, c.y - 50)).toBeGreaterThanOrEqual(clearance - 1e-6)
    }
    return { c, grid }
  }

  it('bumps into a trunk, goes round it through a local search and arrives', () => {
    const w = withTrunk()
    w.command({ type: 'moveTo', unit: 'C', x: 550, y: 50, run: false })
    const { c, grid } = walkOut(w, 15)
    expect(grid).toBe(true)
    expect(c.grid).toBeNull()
    expect(c.x).toBeCloseTo(550)
    expect(c.y).toBeCloseTo(50)
  })

  it('keeps the speed of the step while going round (an orbit, not a stop)', () => {
    const w = withTrunk({ x: 270, y: 52 })
    w.command({ type: 'moveTo', unit: 'C', x: 550, y: 50, run: false })
    const c = w.unit('C')!
    for (let i = 0; i < 10; i++) {
      w.step()
      expect(c.stepDistance).toBeCloseTo(2.5)
    }
  })

  it('ends the order on touching a trunk that stands on the destination', () => {
    const w = withTrunk({ x: 250, y: 50 })
    w.command({ type: 'moveTo', unit: 'C', x: 303, y: 50, run: false })
    const { c } = walkOut(w, 15, 100)
    expect(c.path).toEqual([])
    expect(Math.hypot(c.x - 300, c.y - 50)).toBeLessThan(18)
  })

  it('collides with the cylinder given by the MIS', () => {
    const w = withTrunk({ radius: 20 })
    w.command({ type: 'moveTo', unit: 'C', x: 550, y: 50, run: true })
    const { c } = walkOut(w, 25)
    expect(c.x).toBeCloseTo(550)
    expect(c.y).toBeCloseTo(50)
  })
})

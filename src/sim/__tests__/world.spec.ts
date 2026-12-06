import { describe, expect, it } from 'vitest'

import type { SecFile, SecSector } from '@/formats/sec'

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

/**
 * A 100 × 100 room (sector 0) with a dead end to the east (sector 1): 30 wide where it meets the
 * room, 12 wide at its far end, x = 160.
 */
function deadEnd(): SecFile {
  const vertices: [number, number][] = [
    [0, 0],
    [100, 0],
    [100, 35],
    [100, 65],
    [100, 100],
    [0, 100],
    [160, 44],
    [160, 56],
  ]
  const sector = (points: number[]): SecSector => ({
    points,
    kx: 0,
    ky: 0,
    bz: 0,
    typeId: 0,
    type: 'ground',
    height: 0,
    offset: 0,
    flags: 384,
    rampOrStairs: false,
    bridge: false,
    notWalkable: false,
    occluder: false,
    climbableWall: false,
  })
  return {
    vertices,
    sectors: [sector([0, 1, 2, 3, 4, 5]), sector([2, 6, 7, 3])],
    bridgeSectors: [],
    areas: [],
    connections: [],
  }
}

function world(mesh = strip(), init: Partial<UnitInit> = {}) {
  return new World(mesh, [
    {
      id: 'C',
      name: 'COMANDO',
      anim: 'COMANDO',
      x: 50,
      y: 50,
      angle: 135,
      sequences: COMANDO_SEQUENCES,
      ...init,
    },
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

  it('looks the commando up by its name, not its ANM: the driver runs at 6', () => {
    const w = world(strip(), { id: 'D', name: 'CONDUC', anim: 'MECANIC' })
    expect(w.unit('D')!.runSpeed).toBe(6)
    expect(world(strip(), { name: 'LANCHERO', anim: 'LANCHIST' }).unit('C')!.runSpeed).toBe(5)
    expect(world(strip(), { name: 'SOLDADO', anim: 'COMANDO' }).unit('C')!.runSpeed).toBe(5)
  })

  it('starts a commando with the energy of the game table, full', () => {
    expect(world().unit('C')!.energy).toEqual({ current: 200, max: 200 })
    expect(world(strip(), { name: 'CONDUC' }).unit('C')!.energy).toEqual({ current: 130, max: 130 })
    expect(world(strip(), { name: 'PATR_NORTE_0001' }).unit('C')!.energy).toBeNull()
  })

  it('crosses into each sector at full speed and stands still there for a tick', () => {
    // The first route point is where the line meets the edge at x = 100, one unit past it. The
    // motor only has to get into the next sector (sub-state 3): no equal steps before it.
    const w = world()
    w.command({ type: 'moveTo', unit: 'C', x: 950, y: 50, run: true })
    const c = w.unit('C')!
    const xs: number[] = []
    for (let i = 0; i < 11; i++) {
      w.step()
      xs.push(Math.round(c.x * 100) / 100)
    }
    // In sector 1 at x = 104: the next tick it reports it and stands still.
    expect(xs).toEqual([56, 62, 68, 74, 80, 86, 92, 98, 104, 104, 110])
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

  it('turns towards the point at most 45° a tick (SimPeaton method 16)', () => {
    // From 135° (south-west) to 0° (east): the motor asks for the whole turn, the simulator
    // clamps it.
    const far = world()
    far.command({ type: 'moveTo', unit: 'C', x: 950, y: 50, run: false })
    const angles: number[] = []
    for (let i = 0; i < 4; i++) {
      far.step()
      angles.push(far.unit('C')!.angle)
    }
    expect(angles.map((a) => Math.round(a))).toEqual([90, 45, 0, 0])
    // The step goes straight to the point all the same; the walking clock counts it along the
    // facing, which still looks south on the first tick.
    const near = world()
    near.command({ type: 'moveTo', unit: 'C', x: 59, y: 50, run: false })
    near.step()
    const c = near.unit('C')!
    expect(c.x).toBeCloseTo(52.25)
    expect(c.angle).toBeCloseTo(90)
    expect(c.distancePos).toBeCloseTo(0)
  })

  it('asks for half of the turn in water, still clamped to 45° a tick', () => {
    const w = world(strip(true), { x: 520 })
    w.command({ type: 'moveTo', unit: 'C', x: 950, y: 50, run: false })
    const angles: number[] = []
    for (let i = 0; i < 3; i++) {
      w.step()
      angles.push(w.unit('C')!.angle)
    }
    // −135 · 0.5 → −45 (clamped); −90 · 0.5 = −45; −45 · 0.5 = −22.5.
    expect(angles[0]).toBeCloseTo(90)
    expect(angles[1]).toBeCloseTo(45)
    expect(angles[2]).toBeCloseTo(22.5)
  })

  it('ignores an order closer than 2 units', () => {
    const w = world()
    w.command({ type: 'moveTo', unit: 'C', x: 51, y: 50, run: false })
    w.step()
    expect(w.unit('C')!.x).toBe(50)
    expect(w.unit('C')!.path).toEqual([])
  })

  it('takes an order into a rock to where the body fits against it, then the next order', () => {
    // The order is moved to (150, 92), 8 off the rock; the body (radius 10) is sent to 10.6 off.
    const w = world(buildNavMesh(ringSec()))
    w.command({ type: 'moveTo', unit: 'C', x: 150, y: 120, run: false })
    const c = w.unit('C')!
    let ticks = 0
    let maxStuck = 0
    while (ticks < 400 && (ticks === 0 || c.path.length > 0)) {
      w.step()
      ticks++
      maxStuck = Math.max(maxStuck, c.stall.stuck)
    }
    expect(c.path).toEqual([])
    expect(maxStuck).toBe(0)
    expect(c.x).toBeCloseTo(150)
    expect(c.y).toBeCloseTo(89.4)
    w.command({ type: 'moveTo', unit: 'C', x: 50, y: 50, run: false })
    run(w, 200)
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
    // Facing the way it walks, so that all the distance counts from the first tick.
    const w = world(strip(), { angle: 0 })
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

describe('World walls (phase 4)', () => {
  it('slides along a wall with the body and stops where it fits by a point next to the wall', () => {
    // The point is 3 from the border of the strip: the body goes to 10.6 off it.
    const w = world()
    w.command({ type: 'moveTo', unit: 'C', x: 400, y: 3, run: false })
    const c = w.unit('C')!
    let minY = Infinity
    let ticks = 0
    while (ticks < 600 && (ticks === 0 || c.path.length > 0)) {
      w.step()
      ticks++
      minY = Math.min(minY, c.y)
    }
    // A body closer than the radius + 0.01 touches the wall and is put back at the radius + 0.1.
    expect(minY).toBeGreaterThan(10.01)
    expect(c.path).toEqual([])
    expect(c.x).toBeCloseTo(400)
    expect(c.y).toBeCloseTo(10.6)
  })

  it('gives up after 17 stuck ticks where the body does not fit, and the order ends', () => {
    // A room with a dead end that narrows below the body's width: 30 at its mouth, 12 at the end.
    const w = new World(buildNavMesh(deadEnd()), [
      { id: 'C', anim: 'COMANDO', x: 50, y: 50, angle: 0, sequences: COMANDO_SEQUENCES },
    ])
    w.command({ type: 'moveTo', unit: 'C', x: 150, y: 50, run: false })
    const c = w.unit('C')!
    let maxStuck = 0
    let ticks = 0
    while (ticks < 600 && (ticks === 0 || c.path.length > 0)) {
      w.step()
      ticks++
      maxStuck = Math.max(maxStuck, c.stall.stuck)
    }
    // 16 stuck ticks are kept; the 17th makes the motor give up and the count starts again.
    expect(maxStuck).toBe(16)
    expect(c.path).toEqual([])
    // It got as far in as the body fits: where the dead end is 20.2 wide.
    expect(c.x).toBeGreaterThan(125)
    expect(c.x).toBeLessThan(135)
  })

  it('goes round the corner of a rock instead of cutting it', () => {
    const w = world(buildNavMesh(ringSec()), { x: 50, y: 150 })
    w.command({ type: 'moveTo', unit: 'C', x: 250, y: 150, run: false })
    const c = w.unit('C')!
    for (let i = 0; i < 400 && (i === 0 || c.path.length > 0); i++) {
      w.step()
      // The rock is 100..200 × 100..200: the body keeps 10 off it.
      const dx = Math.max(100 - c.x, 0, c.x - 200)
      const dy = Math.max(100 - c.y, 0, c.y - 200)
      expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(10 - 1e-6)
    }
    expect([c.x, c.y]).toEqual([250, 150])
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

  it('keeps the destination of the order while the follower walks the cells of a search', () => {
    const w = withTrunk()
    w.command({ type: 'moveTo', unit: 'C', x: 550, y: 50, run: false })
    const c = w.unit('C')!
    const seen = new Set<string>()
    let ends = 0
    for (let i = 0; i < 600 && (i === 0 || c.path.length > 0); i++) {
      w.step()
      if (c.destination) seen.add(c.destination.join(','))
      if (c.grid) ends++
    }
    // During the search the path ends elsewhere; the destination does not move.
    expect(ends).toBeGreaterThan(0)
    expect([...seen]).toEqual(['550,50'])
    expect(c.destination).toBeNull()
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
    // Three rows, so that the walls stay out of reach of a body of radius 20.
    const cells = []
    for (let r = 0; r < 3; r++) for (let c = 0; c < 10; c++) cells.push({ c, r })
    const w = new World(
      buildNavMesh(gridSec(cells, 10, 3)),
      [
        {
          id: 'C',
          anim: 'COMANDO',
          x: 50,
          y: 150,
          angle: 0,
          sequences: COMANDO_SEQUENCES,
          radius: 20,
        },
      ],
      { obstacles: [{ ...TRUNK, y: 150 }] },
    )
    w.command({ type: 'moveTo', unit: 'C', x: 550, y: 150, run: true })
    const c = w.unit('C')!
    for (let i = 0; i < 600 && (i === 0 || c.path.length > 0); i++) {
      w.step()
      expect(Math.hypot(c.x - 300, c.y - 150)).toBeGreaterThanOrEqual(25 - 1e-6)
    }
    expect(c.x).toBeCloseTo(550)
    expect(c.y).toBeCloseTo(150)
  })
})

describe('World characters against each other (phase 0x10)', () => {
  const unit = (id: string, x: number, y: number): UnitInit => ({
    id,
    anim: 'COMANDO',
    x,
    y,
    angle: 0,
    sequences: COMANDO_SEQUENCES,
  })

  it('walks through another pedestrian: its simulator priority is 1 (SimPeaton)', () => {
    const w = new World(strip(), [unit('C', 50, 50), unit('S', 300, 50)])
    w.command({ type: 'moveTo', unit: 'C', x: 550, y: 50, run: false })
    const c = w.unit('C')!
    let grid = false
    let closest = Infinity
    for (let i = 0; i < 600 && (i === 0 || c.path.length > 0); i++) {
      w.step()
      grid ||= c.grid !== null
      closest = Math.min(closest, Math.hypot(c.x - 300, c.y - 50))
    }
    expect(grid).toBe(false)
    expect(closest).toBeLessThan(2)
    expect(c.x).toBeCloseTo(550)
  })

  it('goes round a character of higher priority through a local search', () => {
    const w = new World(strip(), [unit('C', 50, 50), { ...unit('S', 300, 50), priority: 5 }])
    w.command({ type: 'moveTo', unit: 'C', x: 550, y: 50, run: false })
    const c = w.unit('C')!
    const s = w.unit('S')!
    let grid = false
    let closest = Infinity
    for (let i = 0; i < 600 && (i === 0 || c.path.length > 0); i++) {
      w.step()
      grid ||= c.grid?.obstacle === 'unit:S'
      closest = Math.min(closest, Math.hypot(c.x - s.x, c.y - s.y))
    }
    expect(grid).toBe(true)
    // The physics does not keep them apart: only the follower reacts, after touching.
    expect(closest).toBeLessThan(20)
    expect(c.x).toBeCloseTo(550)
    expect(c.y).toBeCloseTo(50)
  })

  it('ignores a character it touches behind it', () => {
    const w = new World(strip(), [unit('C', 312, 50), { ...unit('S', 300, 50), priority: 5 }])
    w.command({ type: 'moveTo', unit: 'C', x: 550, y: 50, run: false })
    const c = w.unit('C')!
    for (let i = 0; i < 4; i++) {
      w.step()
      expect(c.grid).toBeNull()
    }
    expect(c.x).toBeCloseTo(322)
  })

  it('lets a behaviour give orders that act in the same tick', () => {
    let ticks = 0
    const w = new World(strip(), [
      {
        ...unit('P', 50, 50),
        behaviour: {
          tick(u, world) {
            if (ticks++ === 0)
              world.order({ type: 'moveTo', unit: u.id, x: 150, y: 50, run: false })
          },
        },
      },
    ])
    w.step()
    expect(w.unit('P')!.x).toBeCloseTo(52.5)
    expect(ticks).toBe(1)
  })
})

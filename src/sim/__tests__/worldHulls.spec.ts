// The characters against the vehicles in the contacts' pass (contacts.ts): the truck's hull and the
// raft's cylinder are solid to them, go-rounds and shoves included. See docs/motor/obstaculos-choq.md.

import { describe, expect, it } from 'vitest'

import { CRAFT_TYPE, CRAFT_USE, type CraftParams } from '../craft'
import type { ObjectInit } from '../objects'
import type { VehicleParams } from '../vehicle'
import type { Unit, UnitInit, World } from '../world'
import type { Sim } from '../world/internals'
import { touchVehicle, vehicleBodies } from '../world/vehicles/hulls'
import { touchOthers } from '../world/walking/contacts'
import { closePhysics, update } from '../world/walking/walkers'
import { beret, barrel, run, seq, soldier, until, world } from './fixtures'

const HULL: [number, number][] = [
  [70, 30],
  [-90, 30],
  [-90, -30],
  [70, -30],
]

const craft = (motor: VehicleParams): CraftParams => ({
  type: motor.kind === 'raft' ? CRAFT_TYPE.raft : CRAFT_TYPE.land,
  normalSpeed: 5,
  fastSpeed: 10,
  canShoot: false,
  toLand: false,
  seats: [{ entry: [0, 0, 0], drawn: false, animation: null, angle: 0, exitAngle: 0 }],
  sharesImpact: false,
  takesSide: false,
  givesSideBack: false,
  runsOver: motor.kind !== 'raft',
  force: motor.kind === 'raft' ? 0 : 150,
  open: false,
  motor,
})

/** A truck facing east at (x, y): its hull from x − 90 to x + 70, 30 to each side. */
const truck = (x: number, y = 150): ObjectInit => ({
  id: 'CAMION',
  kind: 'vehicle',
  macro: 'CAMION_V',
  anim: 'CAMION',
  sequences: { ANDAR: seq('ANDAR', 1, 0, 0) },
  radius: Math.hypot(90, 30),
  height: 41,
  holder: null,
  x,
  y,
  angle: 0,
  craft: craft({
    kind: 'car',
    maxSpeed: 5,
    radius: Math.hypot(90, 30),
    hull: HULL,
    sequence: 'ANDAR',
    sound: null,
  }),
})

/** The driver, aboard: it starts in the truck. */
const driver: UnitInit = {
  ...beret(0, 150, 'D'),
  rider: { skills: CRAFT_TYPE.land, use: 0 },
  inside: 'CAMION',
}

/** How far a unit's centre is from the hull of the truck, which faces east; below 0, inside. */
function gap(w: World, u: Unit) {
  const t = w.object('CAMION')!
  const dx = Math.max(t.x - 90 - u.x, u.x - t.x - 70)
  const dy = Math.abs(u.y - t.y) - 30
  return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy)
}

const go = (w: World, id: string, x: number, y: number) =>
  w.order({ type: 'moveTo', unit: id, x, y, run: false, direct: true })

describe('a character against a parked truck', () => {
  it('a soldier on a direct order goes round it (method 34) and reaches its point', () => {
    const w = world([soldier('S', 380, 180)], [truck(600)])
    const s = w.unit('S')!
    let rounds = 0
    let nearest = Infinity
    for (let i = 0; i < 400 && s.goto.reached === null; i++) {
      go(w, 'S', 800, 200)
      w.step()
      if (s.goto.round.active) rounds++
      nearest = Math.min(nearest, gap(w, s))
    }
    expect(rounds).toBeGreaterThan(0)
    expect(s.goto.reached).toEqual([800, 200])
    expect(nearest).toBeGreaterThan(5)
  })

  it('with its point behind the face it touches, it goes to stand in front of it and stops', () => {
    const w = world([soldier('S', 380)], [truck(600)])
    const s = w.unit('S')!
    go(w, 'S', 800, 150)
    run(w, 150)
    expect(s.goto.pending).toBe(false)
    expect(s.goto.reached).toBeNull()
    expect(gap(w, s)).toBeGreaterThan(5)
  })

  it('a commando goes round it with a local search', () => {
    const w = world([beret(380)], [truck(600)])
    const a = w.unit('A')!
    w.command({ type: 'moveTo', unit: 'A', x: 800, y: 150, run: false })
    let searched = false
    let nearest = Infinity
    for (let i = 0; i < 500 && (i < 2 || a.path.length > 0); i++) {
      w.step()
      if (a.grid) searched = true
      nearest = Math.min(nearest, gap(w, a))
    }
    expect(searched).toBe(true)
    expect(nearest).toBeGreaterThan(5)
    expect(a.x).toBeGreaterThan(600)
  })

  it('walking along its side without touching it, nothing holds it back', () => {
    const w = world([beret(480, 109)], [truck(600)])
    const a = w.unit('A')!
    w.command({ type: 'moveTo', unit: 'A', x: 720, y: 109, run: false })
    run(w, 100)
    expect(Math.hypot(a.x - 720, a.y - 109)).toBeLessThan(2)
  })

  it('whoever stands overlapping it is pushed out, and rests there', () => {
    for (const [x, y] of [
      [600, 112],
      [600, 130],
      [674, 184],
      [600, 150],
    ] as const) {
      const w = world([beret(x, y)], [truck(600)])
      const a = w.unit('A')!
      run(w, 60)
      expect(gap(w, a)).toBeGreaterThanOrEqual(9.99)
      expect(gap(w, a)).toBeLessThan(25)
      const at = [a.x, a.y]
      run(w, 20)
      expect([a.x, a.y]).toEqual(at)
    }
  })

  it('only if their heights meet', () => {
    const w = world([], [truck(600)])
    const [hull] = vehicleBodies(w as unknown as Sim)
    const at = { x: 600, y: 112, radius: 10, height: 40 }
    expect(touchVehicle({ ...at, z: 0 }, hull!)).toMatchObject({ kind: 'edge', ny: -1 })
    expect(touchVehicle({ ...at, z: 40 }, hull!)).not.toBeNull()
    expect(touchVehicle({ ...at, z: 41 }, hull!)).toBeNull()
    expect(touchVehicle({ ...at, z: -41 }, hull!)).toBeNull()
  })
})

describe('a truck under way', () => {
  it('pushes a commando in its way along with it, and does not hurt it', () => {
    const w = world([driver, beret(500, 160)], [truck(300)])
    const a = w.unit('A')!
    const t = w.object('CAMION')!
    const energy = a.energy?.current
    w.command({ type: 'moveTo', unit: 'D', x: 700, y: 150, run: false })
    let deepest = Infinity
    for (let i = 0; i < 200; i++) {
      w.step()
      deepest = Math.min(deepest, gap(w, a))
    }
    expect(t.x).toBeGreaterThan(650)
    // It is not run over: ahead of the truck, or put aside.
    expect(deepest).toBeGreaterThan(0)
    expect(gap(w, a)).toBeGreaterThanOrEqual(9.9)
    expect(Math.hypot(a.x - 500, a.y - 160)).toBeGreaterThan(10)
    expect(a.death).toBeNull()
    expect(a.energy?.current).toBe(energy)
  })

  it('is not gone round: the motor is only told of what stands still', () => {
    const w = world([driver, soldier('S', 500)], [truck(300)])
    const s = w.unit('S')!
    w.command({ type: 'moveTo', unit: 'D', x: 700, y: 150, run: false })
    let touched = false
    for (let i = 0; i < 60; i++) {
      go(w, 'S', 100, 150)
      w.step()
      if (!w.object('CAMION')!.craft!.vehicle.moving) break
      if (gap(w, s) < 10) touched = true
      expect(s.goto.round.active).toBe(false)
    }
    expect(touched).toBe(true)
  })
})

/**
 * The physics alone, with a truck that starts at (100, 100) and goes straight east at `speed`, as
 * docs/motor/atropellos.md counts it (§8): where the commando at (100 + x, 100 + y) is after each
 * tick, from there, and the ticks in which they touch.
 */
function ahead(x: number, y: number, speed: number, unitsBefore: number, ticks: number) {
  const w = world([beret(100 + x, 100 + y)], [{ ...truck(100, 100), unitsBefore }])
  const sim = w as unknown as Sim
  const a = w.unit('A')!
  const o = w.object('CAMION')!
  const at: [number, number][] = [[x, y]]
  const touched: number[] = []
  for (let tick = 1; tick <= ticks; tick++) {
    update(sim, a)
    o.x += speed
    Object.assign(o.craft!.vehicle, { lastStep: { dx: speed, dy: 0 }, moving: true })
    if (touchVehicle(a, vehicleBodies(sim)[0]!)) touched.push(tick)
    touchOthers(sim, [a])
    closePhysics(sim, [a])
    at.push([a.x - 100, a.y - 100])
  }
  return { at, touched, end: at[ticks]!, last: touched[touched.length - 1] }
}

describe('a truck that meets who stands, by their order in the list', () => {
  it.each([
    [90, 0, 26, 212.9, 44],
    [90, 20, 12, 141.5, 43.7],
    [90, 25, 8, 120, 44.5],
  ])('before it: from (%d, %d) it steps aside, tick by tick', (x, y, last, endX, endY) => {
    const met = ahead(x, y, 5, 0, 60)
    expect([met.touched[0], met.last]).toEqual([2, last])
    expect(met.end[0]).toBeCloseTo(endX, 0)
    expect(met.end[1]).toBeCloseTo(endY, 0)
  })

  it('before it: the first steps', () => {
    const { at } = ahead(90, 0, 5, 0, 5)
    const steps = [
      [94.008, 1.6],
      [99.837, 3.499],
      [105.231, 5.383],
    ]
    steps.forEach(([x, y], i) => {
      expect(at[3 + i]![0]).toBeCloseTo(x!, 2)
      expect(at[3 + i]![1]).toBeCloseTo(y!, 2)
    })
  })

  it('after it: the shove it has had is longer, and it is taken along', () => {
    const met = ahead(90, 0, 5, 1, 120)
    expect(met.last).toBe(120)
    expect(met.end[0]).toBeGreaterThan(660)
    expect(met.end[1]).toBe(0)
  })

  it('driven, and hurting nobody', () => {
    const w = world([driver, beret(500, 150)], [{ ...truck(300), unitsBefore: 1 }])
    const a = w.unit('A')!
    w.command({ type: 'moveTo', unit: 'D', x: 700, y: 150, run: false })
    run(w, 200)
    expect(w.object('CAMION')!.x).toBeGreaterThan(650)
    expect(Math.abs(a.y - 150)).toBeGreaterThan(40)
    expect(a.x).toBeLessThan(660)
    expect(a.death).toBeNull()
  })
})

describe('the list of the physics', () => {
  const order = (w: World) => (w as unknown as Sim).physicsOrder

  it('is the order of the mission, with a gap for who starts in a vehicle', () => {
    const w = world(
      [beret(300), driver, soldier('S', 700)],
      [
        { ...truck(500), unitsBefore: 1 },
        barrel('X', 900),
        { ...barrel('Y', 940), unitsBefore: 0 },
      ],
    )
    expect(order(w)).toEqual(['obj:Y', 'unit:A', 'obj:CAMION', null, 'unit:S', 'obj:X'])
    run(w, 5)
    expect(order(w)).toEqual(['obj:Y', 'unit:A', 'obj:CAMION', null, 'unit:S', 'obj:X'])
  })

  it('who leaves it leaves a gap, and who comes back takes the first', () => {
    const w = world([beret(200), driver, soldier('S', 700)], [{ ...truck(450), unitsBefore: 1 }])
    const a = w.unit('A')!
    a.camouflaged = true
    run(w, 1)
    expect(order(w)).toEqual([null, 'obj:CAMION', null, 'unit:S'])
    w.command({ type: 'verb', unit: 'D', verb: 'CAMION' })
    until(w, () => !w.unit('D')!.aboard)
    run(w, 1)
    expect(order(w)).toEqual(['unit:D', 'obj:CAMION', null, 'unit:S'])
    a.camouflaged = false
    run(w, 1)
    expect(order(w)).toEqual(['unit:D', 'obj:CAMION', 'unit:A', 'unit:S'])
  })
})

describe('getting into a vehicle', () => {
  it('happens as he touches it, wherever he was walking to', () => {
    const w = world(
      [
        {
          ...driver,
          rider: { skills: CRAFT_TYPE.land, use: CRAFT_USE.land },
          inside: null,
          x: 480,
          y: 80,
        },
      ],
      [truck(600)],
    )
    const d = w.unit('D')!
    w.command({ type: 'use', unit: 'D', object: 'CAMION' })
    run(w, 1)
    // Sent past it, along the hull: before, he boarded only at the end of his walk.
    d.path = [[640, 116]]
    d.use!.board = [900, 280]
    until(w, () => d.aboard !== null, 100)
    expect(d.aboard).toMatchObject({ craft: 'CAMION', pilot: true })
    expect(d.use).toBeNull()
    expect(w.takeSaid().filter((s) => s.line === 'NM')).toEqual([])
  })
})

describe('a character against the raft and a barrel', () => {
  it('the raft afloat is a cylinder: it pushes whoever overlaps it out to both radii', () => {
    const raft: ObjectInit = {
      id: 'BALSA',
      kind: 'raft',
      actions: ['acZodiac'],
      macro: 'ZODIAC',
      anim: 'BARCA',
      radius: 30,
      height: 40,
      holder: null,
      x: 500,
      y: 150,
      craft: craft({
        kind: 'raft',
        maxSpeed: 5,
        radius: 30,
        hull: [],
        sequence: 'ANDAR',
        sound: null,
      }),
    }
    const w = world([beret(470)], [raft], (c) => (c >= 4 ? 1 : 0))
    const a = w.unit('A')!
    run(w, 40)
    expect(500 - a.x).toBeGreaterThanOrEqual(39.99)
    expect(500 - a.x).toBeLessThan(50)
  })

  it('a barrel does not leave a commando that stands on it', () => {
    const w = world([beret(300)], [barrel('X', 305)])
    const a = w.unit('A')!
    run(w, 40)
    expect(Math.hypot(a.x - 305, a.y - 150)).toBeGreaterThanOrEqual(19.99)
    expect(Math.hypot(a.x - 305, a.y - 150)).toBeLessThan(30)
  })

  it('no wall is crossed by a shove', () => {
    // Only the first four columns are ground: the edge of the map is at x = 400.
    const w = world([beret(395)], [barrel('X', 390)], (c) => (c < 4 ? 0 : 3))
    const a = w.unit('A')!
    for (let i = 0; i < 60; i++) {
      w.step()
      expect(a.x).toBeLessThanOrEqual(400)
    }
  })
})

describe('a stuck body (FUN_00435d80)', () => {
  it('turns round what the contacts had asked of its next tick', () => {
    const w = world([soldier('S', 200)])
    const s = w.unit('S')!
    go(w, 'S', 500, 150)
    w.step()
    Object.assign(s, { blocked: true, stall: { stuck: 16, free: 0 } })
    Object.assign(s.sim, { pushX: 1.5, pushY: -2 })
    closePhysics(w as unknown as Sim, [s])
    expect(s.goto.pending).toBe(false)
    expect([s.sim.vx, s.sim.vy]).toEqual([0, 0])
    expect([s.sim.pushX, s.sim.pushY]).toEqual([-1.5, 2])
  })
})

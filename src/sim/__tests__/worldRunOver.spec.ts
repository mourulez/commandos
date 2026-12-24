// A vehicle that runs over whoever it hits (acPilotaje's `.ATROPELLA` and `.FUERZA`), with the
// numbers of docs/motor/atropellos.md, §8.

import { describe, expect, it } from 'vitest'

import { CRAFT_TYPE, CRAFT_USE, type CraftParams, runsOver } from '../craft'
import type { ObjectInit } from '../objects'
import type { UnitInit, World } from '../world'
import { beret, lines, marine, run, seq, soldier, world } from './fixtures'

const HULL: [number, number][] = [
  [70, 30],
  [-90, 30],
  [-90, -30],
  [70, -30],
]
const RADIUS = Math.hypot(90, 30)

const seat = { entry: [0, 0, 0] as const, drawn: false, animation: null, angle: 0, exitAngle: 0 }
const TRUCK: CraftParams = {
  type: CRAFT_TYPE.land,
  normalSpeed: 5,
  fastSpeed: 10,
  canShoot: false,
  toLand: false,
  sharesImpact: false,
  takesSide: true,
  givesSideBack: false,
  runsOver: true,
  force: 150,
  seats: [seat, seat],
  open: false,
  motor: {
    kind: 'car',
    maxSpeed: 5,
    radius: RADIUS,
    hull: HULL,
    sequence: 'ANDAR',
    sound: null,
    reverseAngle: 110,
  },
}

/** Where the truck starts, facing east. */
const X = 200

const truck = (craft: Partial<CraftParams> = {}): ObjectInit => ({
  id: 'CAMION',
  kind: 'vehicle',
  macro: 'CAMION_V',
  anim: 'CAMION',
  sequences: { ANDAR: seq('ANDAR', 1, 0, 0) },
  radius: RADIUS,
  height: 41,
  holder: null,
  x: X,
  y: 150,
  angle: 0,
  craft: { ...TRUCK, ...craft },
})

const inside = (id: string, skills: number): UnitInit => ({
  ...beret(X, 150, id),
  rider: { skills, use: 0 },
  inside: 'CAMION',
})
const driver = inside('D', CRAFT_TYPE.land)

/** The two that take the first blow. */
const COMANDO: Partial<UnitInit> = { name: 'COMANDO' }
const LANCHERO: Partial<UnitInit> = { name: 'LANCHERO' }

/** The truck from standing, sent to `x` at a run (the double tap) or not. */
function drives(others: UnitInit[], fast = true, craft: Partial<CraftParams> = {}, x = 900) {
  const w = world([driver, ...others], [truck(craft)])
  w.command({ type: 'moveTo', unit: 'D', x, y: 150, run: fast })
  return w
}

/** Its energy after each of the first `ticks` ticks. */
function energies(w: World, id: string, ticks: number) {
  return Array.from({ length: ticks }, () => {
    w.step()
    return w.unit(id)!.energy!.current
  })
}

describe('whether it runs over what it touches (runsOver)', () => {
  it('at the middle of its two speeds, along the normal, either way', () => {
    expect(runsOver(TRUCK, 7.5, 0, -1, 0)).toBe(true)
    expect(runsOver(TRUCK, -7.5, 0, -1, 0)).toBe(true)
    expect(runsOver(TRUCK, 7.49, 0, 1, 0)).toBe(false)
    expect(runsOver(TRUCK, 5, 0, 1, 0)).toBe(false)
    expect(runsOver({ ...TRUCK, normalSpeed: 3, fastSpeed: 3 }, 3, 0, 1, 0)).toBe(true)
  })

  it('not with its side, and at 10, up to 41.4° from its way', () => {
    const at = (deg: number) => {
      const a = (deg * Math.PI) / 180
      return runsOver(TRUCK, 10, 0, 30 * Math.cos(a), 30 * Math.sin(a))
    }
    expect([0, 41, 42, 90, 138, 139, 180].map(at)).toEqual([
      true,
      true,
      false,
      false,
      false,
      true,
      true,
    ])
  })

  it('not without .ATROPELLA, nor on the very spot, with no normal', () => {
    expect(runsOver({ ...TRUCK, runsOver: false }, 10, 0, 1, 0)).toBe(false)
    expect(runsOver(TRUCK, 10, 0, 0, 0)).toBe(false)
  })
})

describe('a truck at a run', () => {
  it.each([
    [90, 4],
    [105, 5],
    [112, 6],
  ])('kills a soldier %d ahead of where it starts, on tick %d', (ahead, tick) => {
    const w = drives([soldier('S', X + ahead)])
    const was = energies(w, 'S', tick)
    expect(was).toEqual([...Array(tick - 1).fill(100), 0])
    run(w, 40)
    expect(w.unit('S')!.death?.phase).toBe('body')
    expect(w.bloodPools).toHaveLength(1)
  })

  it('and nothing of it sounds; a commando says DI', () => {
    const w = drives([soldier('S', X + 105)])
    const sounds: string[] = []
    for (let i = 0; i < 40; i++) {
      w.step()
      sounds.push(...w.takeSounds().map((s) => s.effect))
    }
    expect(sounds).toEqual([])
    const c = drives([beret(X + 105, 150, 'A')])
    lines(c)
    run(c, 6)
    expect(lines(c)).toEqual(['DI'])
  })

  it.each([
    ['the marine', { ...marine(X + 112), ...LANCHERO, id: 'A' }, [160, 10, 0]],
    ['the green beret', { ...beret(X + 112), ...COMANDO }, [200, 50, 0]],
  ])('%s takes the first blow and dies of the second', (_who, unit, left) => {
    const w = drives([unit])
    expect(energies(w, 'A', 5)).toEqual(Array(5).fill(left[0]))
    lines(w)
    w.step()
    expect(w.unit('A')!.energy!.current).toBe(left[1])
    expect(w.unit('A')!.death).toBeNull()
    expect(lines(w)).toEqual(['SD'])
    w.step()
    expect(w.unit('A')!.energy!.current).toBe(left[2])
    expect(lines(w)).toEqual(['DI'])
  })

  it('hits him on each tick while he falls, and he dies only once; the body, no more', () => {
    // Before the truck in the list, he is taken along by it.
    const he: UnitInit = { ...beret(X + 112), ...COMANDO, side: 2 }
    const w = world([driver, he], [{ ...truck(), unitsBefore: 2 }])
    const a = w.unit('A')!
    w.command({ type: 'moveTo', unit: 'D', x: 900, y: 150, run: true })
    lines(w)
    const phases: string[] = []
    const said: string[] = []
    let blows = 0
    let late = 0
    let sounds = 0
    for (let i = 0; i < 60; i++) {
      w.step()
      const lost = w.events.filter((e) => e.type === 'energy').length
      if (a.death?.phase === 'body') late += lost
      blows += lost
      said.push(...lines(w))
      sounds += w.takeSounds().length
      const phase = a.death?.phase ?? 'alive'
      if (phase !== phases[phases.length - 1]) phases.push(phase)
    }
    // The game counts them all as energy lost (FUN_005135c0, before it looks at how he is).
    expect(blows).toBeGreaterThan(10)
    expect(late).toBe(0)
    expect(phases).toEqual(['alive', 'dying', 'falling', 'dead', 'body'])
    expect(said).toEqual(['SD', 'DI'])
    expect(sounds).toBe(0)
    expect(a.energy!.current).toBe(0)
    expect(w.bloodPools).toHaveLength(1)
  })

  it('backwards too', () => {
    const w = world([driver, soldier('S', 700 - 101)], [{ ...truck(), x: 700 }])
    w.command({ type: 'moveTo', unit: 'D', x: 150, y: 150, run: true })
    expect(energies(w, 'S', 4)).toEqual([100, 100, 100, 0])
    expect(w.object('CAMION')!.angle).toBe(0)
  })

  it('its own side as well, and who crouches; not who is camouflaged', () => {
    const down = drives([{ ...soldier('S', X + 105), side: 2 }])
    down.unit('S')!.crouched = true
    run(down, 6)
    expect(down.unit('S')!.death).not.toBeNull()
    const hidden = drives([beret(X + 105)])
    hidden.unit('A')!.camouflaged = true
    run(hidden, 60)
    expect(hidden.unit('A')!.energy!.current).toBe(100)
  })

  it('who is in it gets nothing', () => {
    const w = drives([inside('P', 0), soldier('S', X + 105), soldier('T', X + 300)])
    run(w, 60)
    expect(['S', 'T'].map((id) => w.unit(id)!.energy!.current)).toEqual([0, 0])
    for (const id of ['D', 'P']) {
      expect(w.unit(id)!.aboard).not.toBeNull()
      expect(w.unit(id)!.energy!.current).toBe(100)
    }
  })

  it('with .FUERZA 100 and a green beret, half', () => {
    const w = drives([{ ...beret(X + 105), ...COMANDO }], true, { force: 100 })
    run(w, 5)
    expect(w.unit('A')!.energy!.current).toBe(100)
  })
})

describe('what does not hurt', () => {
  it('a truck at 5: it pushes', () => {
    const w = drives([soldier('S', X + 105)], false)
    run(w, 200)
    expect(w.object('CAMION')!.x).toBeGreaterThan(850)
    expect(w.unit('S')!.energy!.current).toBe(100)
    expect(Math.hypot(w.unit('S')!.x - X - 105, w.unit('S')!.y - 150)).toBeGreaterThan(10)
  })

  it('a vehicle with .ATROPELLA 0, at any speed', () => {
    const w = drives([soldier('S', X + 105)], true, { runsOver: false })
    run(w, 100)
    expect(w.unit('S')!.energy!.current).toBe(100)
  })

  it.each([
    ['walks into it', false],
    ['gets into it', true],
  ])('a truck that a trunk has stopped, its run still asked for, when he %s', (_how, boards) => {
    const he = { ...beret(620, 170), rider: { skills: 0, use: CRAFT_USE.seat } }
    const trunk = { id: 'TRONCO', x: 510, y: 130, z: 0, radius: 10, height: 40, polygon: null }
    const w = world([driver, he], [truck()], undefined, { obstacles: [trunk] })
    const a = w.unit('A')!
    const t = w.object('CAMION')!
    w.command({ type: 'moveTo', unit: 'D', x: 900, y: 150, run: true })
    run(w, 60)
    const at = t.x
    // Its front, at the trunk's side.
    expect(at + 70).toBeGreaterThan(485)
    expect(at + 70).toBeLessThanOrEqual(500)
    if (boards) w.command({ type: 'use', unit: 'A', object: 'CAMION' })
    else w.command({ type: 'moveTo', unit: 'A', x: 400, y: 170, run: false })
    let nearest = Infinity
    for (let i = 0; i < 80 && !a.aboard; i++) {
      w.step()
      nearest = Math.min(nearest, a.x - (t.x + 70))
    }
    expect(nearest).toBeLessThan(11)
    expect(t.craft!.order).toMatchObject({ x: 900, speed: 10 })
    expect(t.x).toBeCloseTo(at, 0)
    expect(a.energy!.current).toBe(100)
    expect(a.aboard !== null).toBe(boards)
    // Nothing is left of its step (the bumper's answer 2, FUN_004356b0).
    expect(t.craft!.vehicle.lastStep).toEqual({ dx: 0, dy: 0 })
  })

  it('a truck that stands, or goes by without touching', () => {
    const w = drives([soldier('S', X + 300, 150 + 41)])
    run(w, 100)
    expect(w.object('CAMION')!.x).toBeGreaterThan(850)
    expect(w.unit('S')!.energy!.current).toBe(100)
    const still = world([soldier('S', X + 75)], [truck()])
    run(still, 40)
    expect(still.unit('S')!.energy!.current).toBe(100)
  })
})

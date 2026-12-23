import { describe, expect, it } from 'vitest'

import type { SequenceInfo } from '../animation'
import { CRAFT_TYPE, CRAFT_USE, type CraftParams } from '../craft'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { verbStack, type KitInput } from '../verbs'
import { World, type Unit, type UnitInit } from '../world'

const seq = (name: string, frames: number, distance: number, duration: number, loop = true) =>
  ({ name, frames, directions: 8, distance, duration, loop }) satisfies SequenceInfo

const SEQUENCES: Record<string, SequenceInfo> = {
  ANDAR: seq('ANDAR', 8, 33, 0),
  CORRE: seq('CORRE', 8, 75, 0),
  REPOSO: seq('REPOSO', 1, 0, 2, false),
}

/** The truck's hull (`.VOLCOLISION POLY`, CAMION_V.MAC): 160 × 60 round its point. */
const HULL: [number, number][] = [
  [70, 30],
  [-90, 30],
  [-90, -30],
  [70, -30],
]

/**
 * CAMION_V.MAC's acPilotaje (`.TIPOVEH TIERRA`, the cab's two seats and the back's) and MotorAuto
 * (`.VELMAX 5`, `.ANGREV 110`): a closed vehicle, without acVehDescubierto.
 */
const TRUCK: CraftParams = {
  type: CRAFT_TYPE.land,
  normalSpeed: 5,
  fastSpeed: 10,
  canShoot: false,
  toLand: false,
  seats: [
    { entry: [35, -30, 0], drawn: false, animation: null, angle: 0, exitAngle: 0 },
    { entry: [35, 30, 0], drawn: false, animation: null, angle: 0, exitAngle: 0 },
    { entry: [-55, 0, 0], drawn: false, animation: null, angle: 0, exitAngle: 0 },
  ],
  sharesImpact: false,
  takesSide: false,
  givesSideBack: false,
  runsOver: true,
  force: 150,
  open: false,
  motor: {
    kind: 'car',
    maxSpeed: 5,
    radius: Math.hypot(90, 30),
    hull: HULL,
    sequence: 'ANDAR',
    sound: 'CAMN',
    reverseAngle: 110,
  },
}

const kit = (items: string[], actions: string[]): KitInput => ({
  items: items.map((token) => ({ token, available: true })),
  actions: actions.map((name) => ({ name, charisma: 200 })),
})
const ACTIONS = ['auGoto', 'auUsar', 'auUsarVehiculo']
/** The driver: acUsaHab `.HABILIDAD TIERRA`, auUsarVehiculo `.VEHICULOS TIERRA`. */
const DRIVER = kit(['IT_PISTOLA', 'IT_MANO'], ACTIONS)
const BERET = kit(['IT_PISTOLA', 'IT_MANO', 'IT_CUCHILLO'], ACTIONS)

/** Twenty cells of 100 × 100 by six rows of ground; the truck at (1000, 300), facing east. */
function world() {
  const cells = Array.from({ length: 120 }, (_, i) => ({ c: i % 20, r: Math.floor(i / 20) }))
  const mesh = buildNavMesh(gridSec(cells, 20, 6))
  const unit = (id: string, x: number, k: KitInput, skills: number): UnitInit => ({
    id,
    name: id,
    anim: 'CONDUC',
    x,
    y: 300,
    angle: 0,
    sequences: SEQUENCES,
    leavesFootprints: false,
    kit: k,
    rider: { skills, use: skills ? CRAFT_USE.land : 0 },
  })
  return new World(
    mesh,
    [unit('CONDUC', 600, DRIVER, CRAFT_TYPE.land), unit('COMANDO', 550, BERET, 0)],
    {
      objects: [
        {
          id: 'CAMION',
          kind: 'vehicle',
          macro: 'CAMION_V',
          anim: 'CAMION',
          sequences: { ANDAR: seq('ANDAR', 1, 0, 0) },
          radius: Math.hypot(90, 30),
          height: 41,
          holder: null,
          x: 1000,
          y: 300,
          angle: 0,
          craft: TRUCK,
        },
      ],
    },
  )
}

function until(w: World, done: () => boolean, max = 800) {
  let ticks = 0
  while (!done() && ticks < max) {
    w.step()
    ticks++
  }
  return ticks
}
const stack = (...units: Unit[]) => verbStack(units.map((u) => u.kit!)).map((e) => e.id)

/** Whether (x, y) is inside the truck's hull where it is. */
function inHull(w: World, x: number, y: number) {
  const t = w.object('CAMION')!
  const a = (-t.angle * Math.PI) / 180
  const lx = (x - t.x) * Math.cos(a) - (y - t.y) * Math.sin(a)
  const ly = (x - t.x) * Math.sin(a) + (y - t.y) * Math.cos(a)
  return lx > -90 && lx < 70 && ly > -30 && ly < 30
}

describe('the truck: getting in, driving it and getting out', () => {
  it('the driver walks to its side and gets in at the wheel; hidden, unseen, its stack CAMION', () => {
    const w = world()
    const d = w.unit('CONDUC')!
    const truck = w.object('CAMION')!
    expect(w.canUse('CONDUC', 'CAMION')).toBe(true)
    w.command({ type: 'use', unit: 'CONDUC', object: 'CAMION' })
    until(w, () => d.aboard !== null)
    expect(d.aboard).toEqual({ craft: 'CAMION', seat: 0, pilot: true })
    expect(truck.craft!.pilot).toBe('CONDUC')
    expect(d.unlisted).toBe(true)
    expect(stack(d)).toEqual(['CAMION'])
  })

  it('a passenger rides in the back, and both share CAMION', () => {
    const w = world()
    const d = w.unit('CONDUC')!
    const b = w.unit('COMANDO')!
    w.command({ type: 'use', unit: 'CONDUC', object: 'CAMION' })
    until(w, () => d.aboard !== null)
    w.command({ type: 'use', unit: 'COMANDO', object: 'CAMION' })
    until(w, () => b.aboard !== null)
    expect(b.aboard).toMatchObject({ craft: 'CAMION', pilot: false })
    expect(b.unlisted).toBe(true)
    expect(stack(d, b)).toEqual(['CAMION'])
  })

  it('the driver drives it where the tap is, its engine sounding, and the riders go with it', () => {
    const w = world()
    const d = w.unit('CONDUC')!
    const truck = w.object('CAMION')!
    w.command({ type: 'use', unit: 'CONDUC', object: 'CAMION' })
    until(w, () => d.aboard !== null)
    w.command({ type: 'moveTo', unit: 'CONDUC', x: 1700, y: 300, run: false })
    for (let i = 0; i < 4; i++) w.step()
    expect(truck.sound).toEqual({ effect: 'CAMN', volume: expect.any(Number) })
    until(w, () => truck.craft!.order === null)
    expect(Math.hypot(1700 - truck.x, 300 - truck.y)).toBeLessThan(15)
    expect([d.x, d.y]).toEqual([truck.x, truck.y])
  })

  it('a walker bumps into the parked truck and goes round it, not through it', () => {
    const w = world()
    const b = w.unit('COMANDO')!
    w.command({ type: 'moveTo', unit: 'COMANDO', x: 1500, y: 300, run: false })
    let through = false
    w.step()
    until(
      w,
      () => {
        if (inHull(w, b.x, b.y)) through = true
        return b.path.length === 0 && b.destination === null
      },
      2000,
    )
    expect(through).toBe(false)
    // Its local search takes it along the hull; stalled on its cells, the follower takes the
    // destination as unreachable and the order ends there, as with any CHOQ volume.
    expect(b.x).toBeGreaterThan(1000)
    expect(Math.abs(b.y - 300)).toBeGreaterThan(30)
  })

  it('CAMION gets the driver out past the hull, seen again, on foot', () => {
    const w = world()
    const d = w.unit('CONDUC')!
    const truck = w.object('CAMION')!
    w.command({ type: 'use', unit: 'CONDUC', object: 'CAMION' })
    until(w, () => d.aboard !== null)
    w.command({ type: 'verb', unit: 'CONDUC', verb: 'CAMION' })
    until(w, () => d.aboard === null)
    expect(d.aboard).toBeNull()
    expect(d.unlisted).toBe(false)
    expect(truck.craft!.pilot).toBeNull()
    expect(inHull(w, d.x, d.y)).toBe(false)
    expect(stack(d)).not.toContain('CAMION')
    expect(w.canUse('CONDUC', 'CAMION')).toBe(true)
  })
})

// The truck and the barrels of the first mission as solid bodies, simulated as the game session
// does it (no Pixi): the examples 2 and 4 of docs/motor/obstaculos-choq.md.

import { describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { isWalkableSector, locate } from '@/sim/nav/navMesh'
import type { Unit, World } from '@/sim/world'
import { createMissionWorld, missionCast } from '../missionWorld'

const files = import.meta.glob<unknown>(
  '@assets/missions/*/{entities,interface,anims,sec,vol,choq}.json',
  { eager: true, import: 'default' },
)
function load<T>(name: string): T {
  const found = Object.entries(files).find(([path]) => path.endsWith(`/0000/${name}.json`))
  if (!found) throw new Error(`0000/${name}.json not found`)
  return found[1] as T
}

/** The mission, with nobody doing anything on their own. */
function mission(): World {
  const anims = load<Record<string, AnmFile>>('anims')
  const cast = missionCast(
    load<EntitiesFile>('entities').entities,
    anims,
    load<MissionInterface>('interface'),
  )
  const { sim } = createMissionWorld({
    sec: load<SecFile>('sec'),
    polygons: load<VolFile>('vol').polys,
    obstacles: load<VolFile>('choq').polys,
    anims,
    commandos: cast.commandos,
    kits: cast.kits,
    objects: cast.objects,
    houses: cast.houses,
    characters: cast.characters,
  })
  for (const u of sim.units) Object.assign(u, { behaviour: null, brain: null })
  return sim
}

const put = (sim: World, u: Unit, x: number, y: number) =>
  Object.assign(u, { x, y, prevX: x, prevY: y, sector: locate(sim.mesh, x, y), path: [] })

/** A soldier sent straight to a point on each tick, as his orders do; how it goes. */
function direct(from: readonly [number, number], to: readonly [number, number], ticks: number) {
  const sim = mission()
  const u = sim.unit('pat_cond0#1')!
  put(sim, u, ...from)
  let rounds = 0
  let was = false
  for (let t = 1; t <= ticks; t++) {
    sim.order({
      type: 'moveTo',
      unit: u.id,
      x: to[0],
      y: to[1],
      run: false,
      speed: 2.5,
      direct: true,
    })
    sim.step()
    if (u.goto.round.active && !was) rounds++
    was = u.goto.round.active
    if (Math.hypot(u.x - to[0], u.y - to[1]) < 2.5) return { u, rounds, arrived: t }
  }
  return { u, rounds, arrived: null }
}

/** Distance from the parked truck's hull, negative inside (outside, from the lines of its sides). */
const HULL = [
  [1105.661, 2937.024],
  [1228.228, 3039.87],
  [1189.66, 3085.832],
  [1067.093, 2982.986],
] as const
const outside = (u: Unit) =>
  Math.max(
    ...HULL.map(([ax, ay], i) => {
      const [bx, by] = HULL[(i + 1) % HULL.length]!
      return ((u.x - ax) * (by - ay) - (u.y - ay) * (bx - ax)) / Math.hypot(bx - ax, by - ay)
    }),
  )

describe('the parked truck of the mission 0000 in the way', () => {
  it.each([
    [
      [1085, 2880],
      [1200, 3110],
    ],
    [
      [1100, 2900],
      [1287, 3140],
    ],
    [
      [1100, 2900],
      [1180, 3110],
    ],
    [
      [1200, 3110],
      [1085, 2880],
    ],
  ] as const)('a soldier goes round it, from %j to %j', (from, to) => {
    const { arrived, rounds } = direct(from, to, 200)
    expect(rounds).toBeGreaterThan(0)
    expect(arrived).toBeGreaterThan(110)
    expect(arrived).toBeLessThan(140)
  })

  it('a commando goes past it and never gets into it', () => {
    const sim = mission()
    const u = sim.unit('COMANDO')!
    put(sim, u, 1100, 2900)
    sim.command({ type: 'moveTo', unit: u.id, x: 1180, y: 3110, run: true })
    let nearest = Infinity
    for (let t = 0; t < 300 && (t < 3 || u.path.length > 0); t++) {
      sim.step()
      nearest = Math.min(nearest, outside(u))
      expect(isWalkableSector(sim.mesh.sectors[u.sector]!)).toBe(true)
    }
    expect(nearest).toBeGreaterThan(0)
    expect(nearest).toBeLessThan(12)
    expect(Math.hypot(u.x - 1180, u.y - 3110)).toBeLessThan(2)
  })

  it('the driver boards it, and gets out clear of it', () => {
    const sim = mission()
    const u = sim.unit('CONDUC')!
    put(sim, u, 1240, 2950)
    sim.command({ type: 'use', unit: u.id, object: 'CAMION' })
    for (let t = 0; t < 300 && !u.aboard; t++) sim.step()
    expect(u.aboard).not.toBeNull()
    sim.command({ type: 'verb', unit: u.id, verb: 'CAMION' })
    for (let t = 0; t < 100 && u.aboard; t++) sim.step()
    expect(u.aboard).toBeNull()
    const out = [u.x, u.y] as const
    expect(outside(u)).toBeGreaterThan(u.radius)
    for (let t = 0; t < 40; t++) sim.step()
    expect([u.x, u.y]).toEqual(out)
  })
})

describe('BARRIL5 of the mission 0000, between a soldier and his place', () => {
  // The game jams too: the wall leaves 11.5 beside the barrel, and the soldier picks that side.
  it('jams him at about (497, 244)', () => {
    const { u, arrived } = direct([470, 260], [626, 217], 600)
    expect(arrived).toBeNull()
    expect(Math.hypot(u.x - 497, u.y - 244)).toBeLessThan(8)
  })
})

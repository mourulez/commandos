// The truck and the barrels of the first mission as solid bodies, simulated as the game session
// does it (no Pixi): the examples of docs/motor/obstaculos-choq.md.

import { describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { isWalkableSector, locate } from '@/sim/nav/navMesh'
import type { RouteMemory } from '@/sim/patrol'
import type { CorporalMemory, PlaceMemory } from '@/sim/squad'
import {
  freshWalk,
  tickWalk,
  WALK_MODE,
  walkFailed,
  walkGo,
  type WalkMemory,
} from '@/sim/walkOrder'
import type { Behaviour, Unit, World } from '@/sim/world'
import type { Sim } from '@/sim/world/internals'
import { board } from '@/sim/world/vehicles/boarding'
import { leaveCraft } from '@/sim/world/vehicles/exits'
import { createMissionWorld, missionCast } from '../missionWorld'

const files = import.meta.glob<unknown>(
  '@assets/missions/*/{entities,interface,anims,sec,vol,choq}.json',
  { eager: true, import: 'default' },
)
function load<T>(name: string, id: string): T {
  const found = Object.entries(files).find(([path]) => path.endsWith(`/${id}/${name}.json`))
  if (!found) throw new Error(`${id}/${name}.json not found`)
  return found[1] as T
}

/** The mission, with nobody doing anything on their own but `alive`. */
function mission(id = '0000', alive: readonly string[] = []): World {
  const anims = load<Record<string, AnmFile>>('anims', id)
  const cast = missionCast(
    load<EntitiesFile>('entities', id).entities,
    anims,
    load<MissionInterface>('interface', id),
  )
  const { sim } = createMissionWorld({
    sec: load<SecFile>('sec', id),
    polygons: load<VolFile>('vol', id).polys,
    obstacles: load<VolFile>('choq', id).polys,
    anims,
    commandos: cast.commandos,
    kits: cast.kits,
    objects: cast.objects,
    houses: cast.houses,
    characters: cast.characters,
  })
  for (const u of sim.units)
    if (!alive.includes(u.id)) Object.assign(u, { behaviour: null, brain: null })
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

/** The unit, with nothing on its mind but its AcpAndar, which `order` tells where to go. */
function walks(sim: World, u: Unit, order: (w: WalkMemory) => void): WalkMemory {
  const memory = freshWalk()
  const behaviour: Behaviour = {
    tick: () => tickWalk(memory, u, sim.walkHost()),
    motorFailed: (failure) => walkFailed(memory, failure),
  }
  Object.assign(u, { behaviour })
  order(memory)
  return memory
}

describe('AcpAndar, where the straight way jams', () => {
  it('behind the parked truck, a crisis, and it goes round along a route (example 1)', () => {
    const sim = mission()
    const u = sim.unit('pat_cond0#1')!
    put(sim, u, 1040, 2925)
    const w = walks(sim, u, (it) => walkGo(it, u, [1287, 3140, 0], false, sim.walkHost()))
    expect(w.mode).toBe(WALK_MODE.go)
    const modes: number[] = []
    for (let t = 0; t < 400 && w.news === null; t++) {
      sim.step()
      if (w.mode !== modes[modes.length - 1]) modes.push(w.mode)
    }
    expect(modes).toContain(WALK_MODE.crisis)
    expect(w.news).toBe('arrived')
    expect(Math.hypot(u.x - 1287, u.y - 3140)).toBeLessThan(10)
  })

  it.each([
    ['pat_cond0', [1428.3, 2881.5]],
    ['PATR_NORTE', [956.1, 476.8]],
  ] as const)(
    'a soldier of %s goes back to his place with a wall in between (example 5)',
    (patrol, from) => {
      const members = [0, 1, 2].map((n) => `${patrol}#${n}`)
      const sim = mission('0000', members)
      for (let t = 0; t < 300; t++) sim.step()
      const u = sim.unit(members[1]!)!
      const place = u.behaviour!.memory as PlaceMemory
      expect(place.walk.mode).toBe(WALK_MODE.follow)
      put(sim, u, from[0], from[1])
      // As with any change of state of his corporal's.
      place.flagged = true
      sim.step()
      expect(place.walk.mode).toBe(WALK_MODE.followRoute)
      for (let t = 0; t < 800; t++) sim.step()
      expect(place.walk.mode).toBe(WALK_MODE.follow)
      const [x, y] = place.walk.point
      expect(Math.hypot(u.x - x, u.y - y)).toBeLessThan(5)
    },
    30_000,
  )
})

describe('a truck parked across a route of the mission 0000 (example 6)', () => {
  it('turns its corporal round, to the other point', () => {
    const sim = mission(
      '0000',
      [0, 1, 2, 3, 4].map((n) => `pat_cond0#${n}`),
    )
    const corporal = sim.unit('pat_cond0#0')!
    const m = (corporal.behaviour!.memory as CorporalMemory).route as RouteMemory
    // On his way to (862, 2938).
    for (let t = 0; t < 2000 && !(m.index === 0 && m.step === -1); t++) sim.step()
    for (let t = 0; t < 30; t++) sim.step()
    Object.assign(sim.object('CAMION')!, { x: 1005, y: 3031, angle: 143.9 })
    let nearest = Infinity
    const legs: number[] = []
    for (let t = 0; t < 3000; t++) {
      sim.step()
      nearest = Math.min(nearest, Math.hypot(corporal.x - 980.7, corporal.y - 3100.7))
      if (m.index !== legs[legs.length - 1]) legs.push(m.index)
    }
    expect(nearest).toBeLessThan(25)
    expect(legs.length).toBeGreaterThan(5)
  }, 30_000)
})

describe('BARRIL5 of the mission 0000, between a soldier and his place', () => {
  // The game jams too: the wall leaves 11.5 beside the barrel, and the soldier picks that side.
  it('jams him at about (497, 244)', () => {
    const { u, arrived } = direct([470, 260], [626, 217], 600)
    expect(arrived).toBeNull()
    expect(Math.hypot(u.x - 497, u.y - 244)).toBeLessThan(8)
  })
})

describe('the raft of the mission 0000, solid now', () => {
  it.each(['LANCHERO', 'COMANDO', 'CONDUC'])(
    '%s gets into it as he brushes it, from the side his way goes round',
    (who) => {
      const sim = mission()
      const u = sim.unit(who)!
      put(sim, u, 933, 1286)
      sim.command({ type: 'use', unit: who, object: 'BALSA' })
      for (let t = 0; t < 200 && !u.aboard; t++) sim.step()
      expect(u.aboard).toMatchObject({ craft: 'BALSA' })
      expect(sim.takeSaid().filter((s) => s.line === 'NM')).toEqual([])
    },
  )
})

describe('the truck of the 0001 with the driver at the wheel, on the road', () => {
  /**
   * It has come some of its way with its German, who gets out; the driver and the sniper take it,
   * towards who stands 200 ahead, on its axis. `fast`, the double tap.
   */
  function onTheRoad(who: string, fast: boolean) {
    const sim = mission('0001', ['COND_CAMION'])
    const truck = sim.object('CAMION')!
    const start = [truck.x, truck.y] as const
    const gone = () => Math.hypot(truck.x - start[0], truck.y - start[1])
    for (let t = 0; t < 600 && gone() < 300; t++) sim.step()
    const w = sim as unknown as Sim
    const german = sim.unit('COND_CAMION')!
    leaveCraft(w, german, german.aboard!, true)
    Object.assign(german, { behaviour: null })
    truck.craft!.order = null
    for (const id of ['CONDUC', 'FRANCOT']) board(w, sim.unit(id)!, truck, truck.craft!)
    const a = (truck.angle * Math.PI) / 180
    const ahead = (d: number) => [truck.x + d * Math.cos(a), truck.y + d * Math.sin(a)] as const
    const u = sim.unit(who)!
    put(sim, u, ...ahead(200))
    const [x, y] = ahead(400)
    sim.command({ type: 'moveTo', unit: 'CONDUC', x, y, run: fast })
    const energy = [u.energy!.current]
    for (let t = 0; t < 80; t++) {
      sim.step()
      if (u.energy!.current !== energy[energy.length - 1]) energy.push(u.energy!.current)
    }
    expect(Math.hypot(truck.x - x, truck.y - y)).toBeLessThan(150)
    // Nothing happens to who is in it.
    expect(['CONDUC', 'FRANCOT'].map((id) => sim.unit(id)!.energy!.current)).toEqual([130, 100])
    return { u, energy }
  }

  const soldier = () => mission('0001').units.find((u) => u.side === 1 && !u.aboard && u.energy)!.id

  it('at a run it kills a soldier; at 5 it only pushes him', () => {
    const id = soldier()
    const { u, energy } = onTheRoad(id, true)
    expect(energy).toEqual([100, 0])
    expect(u.death?.phase).toBe('body')
    const slow = onTheRoad(id, false)
    expect(slow.energy).toEqual([100])
    expect(slow.u.death).toBeNull()
  }, 30_000)

  it.each([
    ['COMANDO', [200, 50, 0]],
    ['LANCHERO', [160, 10, 0]],
    ['ARTIFIC', [130, 0]],
  ] as const)(
    '%s: %j',
    (id, left) => {
      expect(onTheRoad(id, true).energy).toEqual(left)
      expect(onTheRoad(id, false).energy).toEqual([left[0]])
    },
    30_000,
  )
})

describe('who comes first in the list of the physics (.ELEMENTOS)', () => {
  const place = (sim: World, id: string) => (sim as unknown as Sim).physicsOrder.indexOf(id)

  it('in the 0000 the commandos before the truck and the patrols after; in the 0001 all after', () => {
    const first = mission('0000')
    for (const id of ['LANCHERO', 'CONDUC', 'COMANDO'])
      expect(place(first, `unit:${id}`)).toBeLessThan(place(first, 'obj:CAMION'))
    expect(place(first, 'unit:pat_cond0#1')).toBeGreaterThan(place(first, 'obj:CAMION'))
    const second = mission('0001')
    expect(place(second, 'unit:LANCHA')).toBe(0)
    for (const { id } of second.units.filter((u) => u.kit))
      expect(place(second, `unit:${id}`)).toBeGreaterThan(place(second, 'obj:CAMION'))
    // The German driver, in his truck.
    expect(place(second, 'unit:COND_CAMION')).toBe(-1)
  })

  it.each([0, 8, 20])('the truck of the 0001 puts aside who stands %d off its axis', (off) => {
    const sim = mission('0001', ['COND_CAMION'])
    const truck = sim.object('CAMION')!
    const u = sim.unit('CONDUC')!
    let was = [truck.x, truck.y] as [number, number]
    let run = 0
    while (run < 300) {
      was = [truck.x, truck.y]
      sim.step()
      run += Math.hypot(truck.x - was[0], truck.y - was[1])
    }
    const a = (truck.angle * Math.PI) / 180
    const [cos, sin] = [Math.cos(a), Math.sin(a)]
    put(sim, u, truck.x + 260 * cos - off * sin, truck.y + 260 * sin + off * cos)
    const from = [u.x, u.y] as const
    for (let t = 0; t < 300; t++) {
      sim.step()
      expect(isWalkableSector(sim.mesh.sectors[u.sector]!)).toBe(true)
    }
    const moved = Math.hypot(u.x - from[0], u.y - from[1])
    expect(moved).toBeGreaterThan(5)
    expect(moved).toBeLessThan(200)
    expect(u.death).toBeNull()
  })
})

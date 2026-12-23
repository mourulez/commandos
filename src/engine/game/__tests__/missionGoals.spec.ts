// How missions 1 and 2 are won and lost, with their data and through `createMissionWorld`: the
// examples of docs/motor/mision.md §8.1 and §8.2. T is the tick in which something happens.

import { describe, expect, it, vi } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { MissionHouseExplosions } from '@/formats/mis'
import type { MissionGoals } from '@/formats/mission'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { hitDestructible, RUIN } from '@/sim/destructible'
import { IMPACT } from '@/sim/explosion'
import { locate } from '@/sim/nav/navMesh'
import type { World } from '@/sim/world'
import { hitRuin, hitVehicle } from '@/sim/world/impacts/objectImpacts'
import type { Sim } from '@/sim/world/internals'
import { board } from '@/sim/world/vehicles/boarding'
import { leaveCraft } from '@/sim/world/vehicles/exits'
import { LEVELS } from '../../map/missionAssets'
import { missionRuins } from '../missionRuins'
import { createMissionWorld, missionCast } from '../missionWorld'

const files = import.meta.glob<unknown>(
  '@assets/missions/*/{entities,interface,anims,sec,vol,choq,mission}.json',
  { eager: true, import: 'default' },
)
function load<T>(id: string, name: string): T {
  const found = Object.entries(files).find(([path]) => path.endsWith(`/${id}/${name}.json`))
  if (!found) throw new Error(`${id}/${name}.json not found`)
  return found[1] as T
}

const manifest = (id: string) =>
  load<{ houseExplosions: MissionHouseExplosions; goals: MissionGoals }>(id, 'mission')

function mission(id: string, over: Partial<MissionGoals> = {}): World {
  const entities = load<EntitiesFile>(id, 'entities').entities
  const anims = load<Record<string, AnmFile>>(id, 'anims')
  const polygons = load<VolFile>(id, 'vol').polys
  const header = manifest(id)
  return createMissionWorld({
    ...missionCast(entities, anims, load<MissionInterface>(id, 'interface')),
    sec: load<SecFile>(id, 'sec'),
    polygons,
    obstacles: load<VolFile>(id, 'choq').polys,
    anims,
    destructibles: missionRuins(polygons, entities, header.houseExplosions),
    goals: { ...header.goals, ...over },
  }).sim
}

/** The world `w` was saved as, in a new one. */
function reloaded(id: string, w: World): World {
  const other = mission(id)
  other.restore(JSON.parse(JSON.stringify(w.dump())))
  return other
}

type Told = [tick: number, code: number, result: string]

/** Runs `ticks`, and returns what the mission announces, and in which tick. */
function run(w: World, ticks: number): Told[] {
  const told: Told[] = []
  for (let i = 0; i < ticks; i++) {
    w.step()
    for (const { code, result } of w.takeNotices()) told.push([w.tick - 1, code, result])
  }
  return told
}

/** Steps until it gets the event, and returns the tick it did in; nothing is announced till then. */
function untilTold(w: World, type: 'dead' | 'destroyed', who: string): number {
  for (let i = 0; i < 400; i++) {
    w.step()
    if (w.events.some((e) => e.type === type && e.who === who)) return w.tick - 1
    expect(w.takeNotices()).toEqual([])
  }
  throw new Error(`${who} is not ${type}`)
}

/** An objective of the map starts to burn in this tick: T. */
function blow(w: World, id: string): number {
  hitDestructible(
    w.destructibles.find((d) => d.id === id)!,
    IMPACT.bomb,
    null,
  )
  return untilTold(w, 'dead', id)
}
/** They are hit to death between two ticks, and start to fall in the next one: T. */
function kill(w: World, ...ids: string[]): number {
  for (const id of ids) w.impact(w.unit(id)!, { type: IMPACT.bomb, power: 200, from: null })
  return w.tick
}

function put(w: World, id: string, x: number, y: number): void {
  const it = (w.unit(id) ?? w.object(id))!
  Object.assign(it, { x, y, prevX: x, prevY: y, sector: locate(w.mesh, x, y) })
}

describe("the goals' names", () => {
  it.each([...LEVELS])('level %s (mission %s): all of them are in its world', (_level, id) => {
    const w = mission(id)
    expect(w.missingGoals(manifest(id).goals)).toEqual([])
    expect(w.mission).not.toBeNull()
  })

  it('one that is not there does not stop the map: no mission, and a warning that names it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const w = mission('0001', { vehicles: ['CAMION_HUIDA'] })
      expect(w.mission).toBeNull()
      expect(warn).toHaveBeenCalledTimes(1)
      expect(warn.mock.calls[0]![0]).toMatch(/CAMION_HUIDA/)
    } finally {
      warn.mockRestore()
    }
  })
})

describe('mission 1 (§8.1)', () => {
  const begun = () => {
    const w = mission('0000')
    expect(run(w, 3)).toEqual([])
    return w
  }

  it('asks for the radio, with no way out, against 3100 ticks', () => {
    const m = begun().mission!
    expect(m.objectives.map((o) => o.id)).toEqual(['RADIOEXP'])
    expect(m.commandos.map((c) => c.id)).toEqual(['COMANDO', 'LANCHERO', 'CONDUC'])
    expect(m).toMatchObject({ script: 0, vehicles: [], exit: -1, parTicks: 3100 })
  })

  it('the radio burns with the three alive: 1, decided in T+1 and told once the fire is out', () => {
    const w = begun()
    blow(w, 'RADIOEXP')
    expect(w.mission).toMatchObject({ on: true, held: null })
    expect(run(w, 1)).toEqual([])
    expect(w.mission).toMatchObject({ on: false, held: 1 })
    const out = untilTold(w, 'destroyed', 'RADIOEXP')
    expect(w.destructibles.find((d) => d.id === 'RADIOEXP')!.state).toBe(RUIN.ruined)
    expect(run(w, 300)).toEqual([[out + 1, 1, 'won']])
  })

  it('a commando dies between T+2 and the end of the fire: still 1', () => {
    const w = begun()
    blow(w, 'RADIOEXP')
    run(w, 2)
    kill(w, 'COMANDO')
    const out = untilTold(w, 'destroyed', 'RADIOEXP')
    expect(run(w, 300)).toEqual([[out + 1, 1, 'won']])
  })

  it("the radio's explosion kills one in the same T: 1, as it does not fall until T+1", () => {
    const w = begun()
    put(w, 'CONDUC', 330, 420)
    const T = blow(w, 'RADIOEXP')
    expect(w.tick - 1).toBe(T)
    expect(w.unit('CONDUC')!.death?.phase).toBe('dying')
    run(w, 1)
    expect(w.unit('CONDUC')!.death?.phase).toBe('falling')
    expect(w.mission!.held).toBe(1)
    const out = untilTold(w, 'destroyed', 'RADIOEXP')
    expect(run(w, 300)).toEqual([[out + 1, 1, 'won']])
  })

  it('one dies before: warning 8 in the tick after, and it goes on; the radio, then, is 2', () => {
    const w = begun()
    kill(w, 'LANCHERO')
    const dead = untilTold(w, 'dead', 'LANCHERO')
    expect(run(w, 50)).toEqual([[dead + 1, 8, 'warning']])
    blow(w, 'RADIOEXP')
    const out = untilTold(w, 'destroyed', 'RADIOEXP')
    expect(run(w, 300)).toEqual([[out + 1, 2, 'lost']])
  })

  it.each([false, true])(
    'the three die before, the last one in T: 4 in T+102 (the radio in the wait: %s)',
    (radio) => {
      const w = begun()
      kill(w, 'LANCHERO', 'CONDUC')
      untilTold(w, 'dead', 'CONDUC')
      expect(run(w, 5).map(([, code]) => code)).toEqual([8])
      const T = kill(w, 'COMANDO')
      run(w, 2)
      expect(w.mission).toMatchObject({ waiting: true, pending: 4 })
      if (radio) blow(w, 'RADIOEXP')
      expect(run(w, 400)).toEqual([[T + 102, 4, 'lost']])
    },
  )

  it('counts what is destroyed of each class, and what there was', () => {
    const w = begun()
    // RADIOEXP and the houses of the map; the truck; every German, the patrols' and the gunner.
    expect(w.mission!.total).toEqual({
      soldiers: w.units.filter((u) => u.side === 1).length,
      vehicles: 1,
      buildings: w.destructibles.filter((d) => d.kind === 'house' && !d.forwardTo).length,
    })
    expect(w.mission!.total.soldiers).toBe(13)
    kill(w, 'VIGI_COM0', 'COMANDO')
    blow(w, 'CASA02A')
    hitVehicle(w as Sim, w.object('CAMION')!, IMPACT.bomb, null)
    blow(w, 'ARBOL01')
    blow(w, 'RADIOEXP')
    expect(run(w, 200).map(([, code]) => code)).toEqual([2])
    expect(w.mission).toMatchObject({
      destroyed: {
        // The explosions kill some more.
        soldiers: w.units.filter((u) => u.side === 1 && u.death?.phase === 'body').length,
        vehicles: 1,
        buildings: 2,
      },
      lost: 200,
    })
  })
})

describe('mission 2 (§8.2)', () => {
  const ALL = ['COMANDO', 'FRANCOT', 'LANCHERO', 'ARTIFIC', 'CONDUC']
  /** The truck has come and its driver has gone into the bunker. */
  let arrived: World | null = null
  const parked = () => {
    if (!arrived) {
      arrived = mission('0001')
      const driver = arrived.unit('COND_CAMION')!
      for (let i = 0; i < 3000 && driver.house === null; i++) arrived.step()
      if (driver.house !== 'BUNKER') throw new Error('The driver is not in the bunker')
    }
    return reloaded('0001', arrived)
  }
  const getIn = (w: World, ...ids: string[]) => {
    const truck = w.object('CAMION')!
    for (const id of ids) board(w as Sim, w.unit(id)!, truck, truck.craft!)
    expect(ids.map((id) => w.unit(id)!.aboard?.craft)).toEqual(ids.map(() => 'CAMION'))
  }
  const getOut = (w: World, id: string) => {
    const u = w.unit(id)!
    leaveCraft(w as Sim, u, u.aboard!, true)
    expect(u.aboard).toBeNull()
  }
  /** In sector 83, `PUNTOHUIDA`'s, but not on its point. */
  const toExit = (w: World) => put(w, 'CAMION', 1790, 1740)
  const burnDown = (w: World, id: string) => {
    blow(w, id)
    untilTold(w, 'destroyed', id)
  }

  it('asks for the depot, with the truck in sector 83, against 6980 ticks', () => {
    const w = mission('0001')
    const m = w.mission!
    expect(m).toMatchObject({ script: 1, exit: 83, parTicks: 6980 })
    expect([...m.objectives, ...m.vehicles].map((x) => x.id)).toEqual(['DEPOSITO', 'CAMION'])
    expect(m.commandos.map((c) => c.id)).toEqual(ALL)
    toExit(w)
    expect(w.object('CAMION')!.sector).toBe(83)
  })

  it('the depot burnt and the five in the truck, 1 as soon as it is in the sector, no wait', () => {
    const w = parked()
    burnDown(w, 'DEPOSITO')
    getIn(w, ...ALL.slice(1))
    toExit(w)
    // One of the five has not got in.
    expect(run(w, 50)).toEqual([])
    getIn(w, 'COMANDO')
    // The truck is somewhere else.
    put(w, 'CAMION', 730, 900)
    expect(run(w, 50)).toEqual([])
    toExit(w)
    const T = w.tick
    expect(run(w, 300)).toEqual([[T, 1, 'won']])
  })

  it('the five there without the depot: 3 each time they get in; and it blows up: 1', () => {
    const w = parked()
    toExit(w)
    getIn(w, ...ALL)
    let T = w.tick
    expect(run(w, 50)).toEqual([[T, 3, 'warning']])
    getOut(w, 'FRANCOT')
    expect(run(w, 5)).toEqual([])
    getIn(w, 'FRANCOT')
    T = w.tick
    expect(run(w, 50)).toEqual([[T, 3, 'warning']])
    T = blow(w, 'DEPOSITO')
    expect(run(w, 300)).toEqual([[T + 1, 1, 'won']])
  })

  it('one dead (8), the depot burnt and the four in the truck: 2 at once, wherever it is', () => {
    const w = parked()
    kill(w, 'ARTIFIC')
    const dead = untilTold(w, 'dead', 'ARTIFIC')
    expect(run(w, 20)).toEqual([[dead + 1, 8, 'warning']])
    burnDown(w, 'DEPOSITO')
    expect(run(w, 20)).toEqual([])
    getIn(w, ...ALL.filter((id) => id !== 'ARTIFIC'))
    const T = w.tick
    expect(run(w, 300)).toEqual([[T, 2, 'lost']])
  })

  it('one dies in the truck: out of it as it stops being alive, so the 3 does not repeat', () => {
    const w = parked()
    toExit(w)
    getIn(w, ...ALL)
    const T = w.tick
    expect(run(w, 5)).toEqual([[T, 3, 'warning']])
    kill(w, 'FRANCOT')
    expect(w.unit('FRANCOT')!.aboard).not.toBeNull()
    run(w, 1)
    expect(w.unit('FRANCOT')!).toMatchObject({ aboard: null, death: { phase: 'falling' } })
    // Nor does the 8 come out: the 3 was the last warning, and nothing has rearmed them.
    expect(run(w, 300)).toEqual([])
    expect(w.mission).toMatchObject({ rearmed: false, toldDead: true })
  })

  it('all of them die: 4, 101 ticks after it is seen', () => {
    const w = parked()
    const T = kill(w, ...ALL)
    expect(run(w, 300)).toEqual([[T + 102, 4, 'lost']])
  })

  /** The truck blows up: its T. */
  const wreck = (w: World) => {
    hitVehicle(w as Sim, w.object('CAMION')!, IMPACT.bomb, null)
    return untilTold(w, 'dead', 'CAMION')
  }

  it('the truck blows up with the depot standing: 5 in T+102; the depot burnt down, 7', () => {
    const w = parked()
    const T = wreck(w)
    expect(run(w, 200)).toEqual([[T + 102, 5, 'warning']])
    burnDown(w, 'DEPOSITO')
    const out = w.tick - 1
    expect(run(w, 300)).toEqual([[out + 102, 7, 'lost']])
  })

  it('the truck blows up with the depot burnt down: 6 in T+102', () => {
    const w = parked()
    burnDown(w, 'DEPOSITO')
    const T = wreck(w)
    expect(run(w, 300)).toEqual([[T + 102, 6, 'lost']])
  })

  it('the truck blows up with the depot still burning: 5, and then 7', () => {
    const w = parked()
    blow(w, 'DEPOSITO')
    const T = wreck(w)
    expect(run(w, 400)).toEqual([
      [T + 102, 5, 'warning'],
      [T + 204, 7, 'lost'],
    ])
  })

  it('a house that falls with another, and burns too, is told dead twice and counted once', () => {
    const w = parked()
    for (const id of ['CASA_CARCEL', 'CARCEL01'])
      hitRuin(
        w as Sim,
        w.destructibles.find((d) => d.id === id)!,
        IMPACT.bomb,
        null,
      )
    let told = w.events.filter((e) => e.type === 'dead' && e.who === 'CASA_CARCEL').length
    for (let i = 0; i < 200; i++) {
      w.step()
      told += w.events.filter((e) => e.type === 'dead' && e.who === 'CASA_CARCEL').length
    }
    expect(told).toBe(2)
    expect(w.mission!.destroyed.buildings).toBe(
      w.destructibles.filter((d) => d.kind === 'house' && d.state !== RUIN.standing).length,
    )
  })
})

describe('a save of the mission', () => {
  /** Saved and restored now, it goes on as the one saved. */
  const same = (id: string, w: World, ticks: number) => {
    const other = reloaded(id, w)
    expect(other.mission).toEqual(w.mission)
    const told = run(w, ticks)
    expect(run(other, ticks)).toEqual(told)
    expect(other.mission).toEqual(w.mission)
    return told
  }

  it('in the middle of the wait', () => {
    const w = mission('0001')
    const T = kill(w, 'COMANDO', 'FRANCOT', 'LANCHERO', 'ARTIFIC', 'CONDUC')
    run(w, 40)
    expect(w.mission).toMatchObject({ waiting: true, pending: 4, countdown: 62 })
    expect(same('0001', w, 100)).toEqual([[T + 102, 4, 'lost']])
  })

  it('with the end of mission 1 kept until the fire is out', () => {
    const w = mission('0000')
    blow(w, 'RADIOEXP')
    run(w, 10)
    expect(w.mission).toMatchObject({ on: false, held: 1 })
    expect(same('0000', w, 100).map(([, code]) => code)).toEqual([1])
  })

  it('with a notice the engine has not taken yet: it comes out once', () => {
    const w = mission('0000')
    blow(w, 'RADIOEXP')
    for (let i = 0; i < 200 && !w.mission!.over; i++) w.step()
    expect(w.mission!.notices).toHaveLength(1)
    const other = reloaded('0000', w)
    expect(other.takeNotices()).toEqual(w.takeNotices())
    expect([run(other, 50), other.takeNotices()]).toEqual([[], []])
  })
})

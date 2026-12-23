// The patrols of the converted missions and the commandos they see, simulated as the game session
// does it (no Pixi): docs/motor/patrullas-reaccion.md.

import { beforeEach, describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { IMPACT } from '@/sim/explosion'
import { locate } from '@/sim/nav/navMesh'
import { NOISE } from '@/sim/noise'
import { GUN_MODE } from '@/sim/soldierGun'
import {
  type CorporalMemory,
  type PlaceMemory,
  SOLDIER_MODE,
  SQUAD_STATE,
  TARGET_MODE,
} from '@/sim/squad'
import type { Unit, World } from '@/sim/world'
import { createMissionWorld, missionCast } from '../missionWorld'

const files = import.meta.glob<unknown>(
  '@assets/missions/*/{entities,interface,anims,sec,vol,choq}.json',
  { eager: true, import: 'default' },
)
function load<T>(id: string, name: string): T {
  const found = Object.entries(files).find(([path]) => path.endsWith(`/${id}/${name}.json`))
  if (!found) throw new Error(`${id}/${name}.json not found`)
  return found[1] as T
}

/**
 * The mission with only its patrols and the green beret, where nobody sees him; or `calm`, all of
 * it but the commandos.
 */
function mission(id: string, calm = false) {
  const anims = load<Record<string, AnmFile>>(id, 'anims')
  const cast = missionCast(
    load<EntitiesFile>(id, 'entities').entities,
    anims,
    load<MissionInterface>(id, 'interface'),
  )
  const { sim } = createMissionWorld({
    sec: load<SecFile>(id, 'sec'),
    polygons: load<VolFile>(id, 'vol').polys,
    obstacles: load<VolFile>(id, 'choq').polys,
    anims,
    commandos: calm ? [] : cast.commandos.filter((c) => c.token === 'COMANDO'),
    kits: cast.kits,
    objects: cast.objects.filter((o) => !o.holder),
    houses: cast.houses,
    characters: cast.characters.filter((c) =>
      calm ? !cast.commandos.includes(c) : c.formation || c.token === 'COMANDO',
    ),
  })
  const beret = sim.unit('COMANDO')!
  if (!calm) beret.energy!.current = 1e6
  return { sim, beret }
}

const put = (sim: World, u: Unit, x: number, y: number) =>
  Object.assign(u, { x, y, prevX: x, prevY: y, sector: locate(sim.mesh, x, y), path: [] })
const corporalOf = (u: Unit) => u.behaviour!.memory as CorporalMemory
const soldierOf = (u: Unit) => u.behaviour!.memory as PlaceMemory
const voices = (sim: World) =>
  sim
    .takeSounds()
    .map((s) => s.effect)
    .filter((e) => e === 'ALTO' || e === 'ATAK')

describe('PATR_NORTE of the mission 0000: two soldiers, and it arrests nobody', () => {
  let sim: World
  let beret: Unit
  let corporal: Unit
  let soldiers: Unit[]

  /**
   * The example of the document, with its distances: the corporal facing east and a commando
   * standing 133 in front of him. The example's own place, (267, 211), has water there: it is the
   * leg from (206, 530) to (431, 533), eastwards on open ground.
   */
  beforeEach(() => {
    ;({ sim, beret } = mission('0000'))
    corporal = sim.unit('PATR_NORTE#0')!
    soldiers = [sim.unit('PATR_NORTE#1')!, sim.unit('PATR_NORTE#2')!]
    while (corporal.x < 290 || corporal.y < 529) sim.step()
    sim.takeSounds()
  })
  const face = (away = 133) => put(sim, beret, corporal.x + away, corporal.y)
  const hide = () => put(sim, beret, 1000, 1500)
  const run = (ticks: number) => {
    for (let t = 0; t < ticks; t++) sim.step()
  }
  /** Until it is so, 1000 ticks at most; how many. */
  const until = (now: () => boolean) => {
    for (let t = 0; t < 1000; t++) {
      if (now()) return t
      sim.step()
    }
    throw new Error('Never')
  }

  it('sees him: ALTO and ATAK in the same tick, the corporal fires, the soldiers surround', () => {
    face()
    sim.step()
    expect(corporal.sight!.seen).toContain('COMANDO')
    expect(voices(sim)).toEqual(['ALTO', 'ATAK'])
    // The soldiers hear them: both are noises to pay attention to.
    expect(sim.noises.filter((n) => n.code === 'ALTO' || n.code === 'ATAK')).toMatchObject([
      { kind: NOISE.attention, code: 'ALTO', by: corporal.id },
      { kind: NOISE.attention, code: 'ATAK', by: corporal.id },
    ])
    const m = corporalOf(corporal)
    expect(m).toMatchObject({ state: SQUAD_STATE.conflict, speed: 1.5 })
    expect(m.targets).toMatchObject([{ id: 'COMANDO', mode: TARGET_MODE.attack }])
    expect(corporal.gun).toMatchObject({ mode: GUN_MODE.fire, target: 'COMANDO' })
    // At 135 and 225 degrees from him, 200 away.
    const offsets = soldiers.map((s) => soldierOf(s).offset).sort((p, q) => q[1] - p[1])
    for (const [x] of offsets) expect(x).toBeCloseTo(-141.4, 0)
    expect(offsets[0]![1]).toBeCloseTo(141.4, 0)
    expect(offsets[1]![1]).toBeCloseTo(-141.4, 0)
    for (const s of soldiers)
      expect(soldierOf(s)).toMatchObject({ mode: SOLDIER_MODE.going, order: { fireNow: false } })
    // A tick of the corporal later, leave to fire; with the next order, all three.
    sim.step()
    for (const s of soldiers)
      expect(soldierOf(s)).toMatchObject({ mode: SOLDIER_MODE.aiming, order: { fireNow: true } })
    sim.step()
    for (const s of [corporal, ...soldiers]) expect(s.gun!.mode).toBe(GUN_MODE.fire)
    for (const s of soldiers) expect(soldierOf(s).mode).toBe(SOLDIER_MODE.firing)
    run(40)
    // Each burst's dust hurts 30, and the voices do not come again.
    const lost = 1e6 - beret.energy!.current
    expect(lost).toBeGreaterThan(0)
    expect(lost % 30).toBe(0)
    expect(voices(sim)).toEqual([])
  })

  it('kills him, forms again and goes on with its route', () => {
    face()
    beret.energy!.current = 100
    until(() => beret.death !== null)
    until(() => corporalOf(corporal).state === SQUAD_STATE.gather)
    expect(corporalOf(corporal).targets).toEqual([])
    until(() => corporalOf(corporal).state === SQUAD_STATE.route)
    for (const s of [corporal, ...soldiers]) expect(s.gun!.mode).toBe(GUN_MODE.none)
  })

  it('loses him: runs to where he was, gives him up, forms, and goes back to its point', () => {
    // Its point is (431, 533): the commando stands well short of it.
    face(90)
    const at = [beret.x, beret.y] as const
    run(30)
    const pending = corporalOf(corporal).route!.index
    hide()
    run(10)
    // The corporal at 3 a tick, the soldiers at 4, running, with their weapons away.
    for (const u of [corporal, ...soldiers]) {
      expect(u.gun!.mode).toBe(GUN_MODE.none)
      expect(u.sequence).toBe('CORRE')
    }
    expect(corporal.stepDistance).toBeCloseTo(3, 1)
    for (const s of soldiers) {
      expect(s.stepDistance).toBeCloseTo(4, 1)
      expect(soldierOf(s).mode).toBe(SOLDIER_MODE.going)
    }
    until(() => corporalOf(corporal).targets.length === 0)
    const reached = [corporal, ...soldiers].map((u) => Math.hypot(u.x - at[0], u.y - at[1]))
    expect(Math.min(...reached)).toBeLessThan(10)
    sim.step()
    expect(corporalOf(corporal)).toMatchObject({ state: SQUAD_STATE.gather, speed: 1.25 })
    expect(until(() => corporalOf(corporal).state !== SQUAD_STATE.gather)).toBeLessThanOrEqual(81)
    // Its point is more than 10 away: back to it first, at 2.5, with the soldiers following.
    expect(corporalOf(corporal).state).toBe(SQUAD_STATE.back)
    for (const s of soldiers) expect(soldierOf(s).mode).toBe(SOLDIER_MODE.follow)
    until(() => corporalOf(corporal).state === SQUAD_STATE.route)
    const [x, y] = [431, 533]
    expect(Math.hypot(corporal.x - x, corporal.y - y)).toBeLessThan(10)
    expect(corporalOf(corporal).route!.index).toBe(pending)
    expect(corporalOf(corporal).strayed).toBe(false)
    // And round it goes, at the speed of its legs.
    until(() => corporalOf(corporal).route!.index !== pending)
    run(100)
    expect(corporal.stepDistance).toBeCloseTo(1.5, 1)
    expect(voices(sim)).toEqual(['ALTO', 'ATAK'])
  })

  it('goes on without a soldier; the corporal alone attacks at once, and follows his route', () => {
    face()
    run(20)
    const kill = (u: Unit) => sim.impact(u, { type: IMPACT.shot, power: 500, from: 'COMANDO' })
    kill(soldiers[0]!)
    run(20)
    expect(soldiers[0]!.death).not.toBeNull()
    expect(corporalOf(corporal)).toMatchObject({
      state: SQUAD_STATE.conflict,
      order: ['PATR_NORTE#2'],
    })
    expect(soldiers[1]!.gun!.mode).toBe(GUN_MODE.fire)
    kill(soldiers[1]!)
    run(5)
    expect(corporalOf(corporal).state).toBe(SQUAD_STATE.killing)
    expect(corporal.gun!.mode).toBe(GUN_MODE.fire)
    hide()
    until(() => corporalOf(corporal).state === SQUAD_STATE.route)
    voices(sim)
    face()
    until(() => corporalOf(corporal).state === SQUAD_STATE.killing)
    expect(voices(sim)).toEqual(['ALTO', 'ATAK'])
    hide()
    until(() => corporalOf(corporal).state === SQUAD_STATE.route)
  })

  it('stands without its corporal, with the weapons away', () => {
    face()
    run(20)
    sim.impact(corporal, { type: IMPACT.shot, power: 500, from: 'COMANDO' })
    run(30)
    const places = soldiers.map((s) => [s.x, s.y])
    run(50)
    for (const s of soldiers) {
      expect(s.gun!.mode).toBe(GUN_MODE.none)
      expect(soldierOf(s).mode).toBe(SOLDIER_MODE.idle)
    }
    expect(soldiers.map((s) => [s.x, s.y])).toEqual(places)
  })
})

it('the patrols of 0001 arrest: with a commando in front of them, they go on as before', () => {
  const [{ sim, beret }, alone] = [mission('0001'), mission('0001')]
  const corporal = sim.unit('PATR_ESTE#0')!
  let seen = 0
  for (let t = 0; t < 600; t++) {
    const a = (corporal.angle * Math.PI) / 180
    // In front of him and out of his way: nobody bumps into him.
    if (t > 150) put(sim, beret, corporal.x + 150 * Math.cos(a), corporal.y + 150 * Math.sin(a))
    sim.step()
    alone.sim.step()
    if (corporal.sight!.seen.includes('COMANDO')) seen++
    expect(corporal.gun!.mode).toBe(GUN_MODE.none)
  }
  expect(seen).toBeGreaterThan(50)
  expect(voices(sim)).toEqual([])
  const march = (w: World) =>
    w.units.filter((u) => u.id.includes('#')).map((u) => [u.id, u.x, u.y, u.angle])
  expect(march(sim)).toEqual(march(alone.sim))
})

/**
 * Where the patrols were at some ticks before they reacted to anything (commit 24c7818), with no
 * commando on the map: in calm, their march is the same.
 */
const MARCH: Record<string, Record<number, Record<string, [number, number]>>> = {
  '0000': {
    1000: {
      'PATR_NORTE#0': [198.092, 476.255],
      'PATR_NORTE#1': [173.501, 446.518],
      'PATR_NORTE#2': [213.075, 440.695],
      'pat_cond0#0': [1170.661, 3172.742],
      'pat_cond0#1': [1145.337, 3156.777],
    },
    3000: {
      'PATR_NORTE#0': [239.323, 232.917],
      'PATR_NORTE#1': [262.226, 201.432],
      'PATR_NORTE#2': [277.008, 238.678],
      'pat_cond0#0': [1168.559, 3171.144],
      'pat_cond0#1': [1144.489, 3157.239],
    },
  },
  '0001': {
    1000: {
      'PATR_NORTE#0': [807.522, 178.048],
      'PATR_NORTE#1': [843.844, 165.021],
      'PATR_NORTE#2': [812.781, 139.82],
      'PATR_ESTE#0': [1756.662, 1279.162],
      'PATR_ESTE#1': [1760.885, 1311.89],
      'PATR_ESTE#2': [1765.107, 1344.619],
      'PATR_ESTE#3': [1769.33, 1377.348],
      'PATR_BUNKER#0': [1082.297, 861.092],
      'PATR_BUNKER#1': [1108.738, 889.829],
      'PATR_BUNKER#2': [1069.235, 896.406],
      'PATR_BUNKER#3': [1110.124, 923.607],
      'PATR_BUNKER#4': [1052.164, 923.455],
    },
    3000: {
      'PATR_NORTE#0': [548.222, 43.792],
      'PATR_NORTE#1': [518.352, 68.222],
      'PATR_NORTE#2': [512.743, 28.617],
      'PATR_ESTE#0': [1686.993, 462.701],
      'PATR_ESTE#1': [1663.549, 485.535],
      'PATR_ESTE#2': [1652.285, 516.24],
      'PATR_ESTE#3': [1662.052, 547.652],
      'PATR_BUNKER#0': [873.076, 831.6],
      'PATR_BUNKER#1': [844.61, 805.547],
      'PATR_BUNKER#2': [883.0, 794.31],
      'PATR_BUNKER#3': [835.34, 773.876],
      'PATR_BUNKER#4': [873.729, 762.639],
    },
  },
}

it.each(Object.entries(MARCH))('in calm the patrols of %s march as always', (id, ticks) => {
  const { sim } = mission(id, true)
  for (const [tick, places] of Object.entries(ticks)) {
    while (sim.tick < Number(tick)) sim.step()
    for (const [member, [x, y]] of Object.entries(places)) {
      const u = sim.unit(member)!
      expect([member, Math.hypot(u.x - x, u.y - y) < 0.01]).toEqual([member, true])
    }
  }
})

// The patrols of the converted missions and the commandos they see, simulated as the game session
// does it (no Pixi): docs/motor/patrullas-reaccion.md.

import { beforeEach, describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { CUSTODY } from '@/sim/custody'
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
import { memberAttacking } from '@/sim/squadBrain'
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
 * it but the commandos. `uncut`: the patrols that arrest react too (`arrests`), which the game does
 * not do yet, as if they arrested nobody.
 */
function mission(id: string, { calm = false, uncut = false } = {}) {
  const anims = load<Record<string, AnmFile>>(id, 'anims')
  const cast = missionCast(
    load<EntitiesFile>(id, 'entities').entities.map((e) =>
      uncut && e.formation
        ? { ...e, formation: { ...e.formation, combat: { ...e.formation.combat, nonstop: true } } }
        : e,
    ),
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
    .filter((e) => ['ALTO', 'ATAK', 'VMUE', 'ALRM'].includes(e))
const kill = (sim: World, u: Unit) =>
  sim.impact(u, { type: IMPACT.shot, power: 500, from: 'COMANDO' })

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
    // The corporal at 3 a tick, the soldiers at twice the speed of their last order to follow (the
    // first of the march, 1.75), running, with their weapons away.
    for (const u of [corporal, ...soldiers]) {
      expect(u.gun!.mode).toBe(GUN_MODE.none)
      expect(u.sequence).toBe('CORRE')
    }
    expect(corporal.stepDistance).toBeCloseTo(3, 1)
    for (const s of soldiers) {
      expect(soldierOf(s).walk.speed).toBe(1.75)
      expect(s.stepDistance).toBeCloseTo(3.5, 1)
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
    // And round it goes, at the speed of its legs.
    until(() => corporalOf(corporal).route!.index !== pending)
    run(100)
    expect(corporal.stepDistance).toBeCloseTo(1.5, 1)
    expect(voices(sim)).toEqual(['ALTO', 'ATAK'])
  })

  it('goes on without a soldier; the corporal alone attacks at once, and leaves the map', () => {
    face()
    run(20)
    kill(sim, soldiers[0]!)
    run(20)
    expect(soldiers[0]!.death).not.toBeNull()
    expect(corporalOf(corporal)).toMatchObject({
      state: SQUAD_STATE.conflict,
      order: ['PATR_NORTE#2'],
      casualties: 1,
    })
    expect(soldiers[1]!.gun!.mode).toBe(GUN_MODE.fire)
    kill(sim, soldiers[1]!)
    run(5)
    expect(corporalOf(corporal).state).toBe(SQUAD_STATE.killing)
    expect(corporal.gun!.mode).toBe(GUN_MODE.fire)
    hide()
    until(() => corporalOf(corporal).state === SQUAD_STATE.leaving)
    voices(sim)
    run(30)
    const a = (corporal.angle * Math.PI) / 180
    put(sim, beret, corporal.x + 100 * Math.cos(a), corporal.y + 100 * Math.sin(a))
    until(() => corporalOf(corporal).state === SQUAD_STATE.killing)
    expect(voices(sim)).toEqual(expect.arrayContaining(['ALTO', 'ATAK']))
    hide()
    until(() => corporalOf(corporal).state === SQUAD_STATE.leaving)
  })

  it('a soldier shot by nobody they see: they look about, find the body and go on', () => {
    kill(sim, soldiers[0]!)
    expect(corporalOf(corporal).state).toBe(SQUAD_STATE.looking)
    const angle = corporal.angle
    const heard: string[] = []
    let ticks = 0
    while (corporalOf(corporal).state === SQUAD_STATE.looking) {
      sim.step()
      heard.push(...voices(sim))
      ticks++
    }
    expect(ticks).toBe(80)
    expect(Math.abs(((corporal.angle - angle + 540) % 360) - 180)).toBeLessThan(5)
    // The body is beside them: VMUE as soon as one sees it, and ALRM when he is done.
    expect(heard).toEqual(['VMUE', 'ALRM'])
    expect(corporalOf(corporal)).toMatchObject({
      state: SQUAD_STATE.gather,
      casualties: 1,
      order: [soldiers[1]!.id],
      body: 2,
    })
    until(() => corporalOf(corporal).state === SQUAD_STATE.route)
    // The one left walks right behind him, in a column.
    expect(soldierOf(soldiers[1]!).walk.follow).toMatchObject({
      ref: corporal.id,
      across: 0,
      along: 30,
    })
    expect(voices(sim)).toEqual([])
  })

  it('and the other one: the corporal alone goes out of the map, and is not there any more', () => {
    for (const s of soldiers) {
      kill(sim, s)
      until(() => corporalOf(corporal).state === SQUAD_STATE.looking)
      until(() => corporalOf(corporal).state !== SQUAD_STATE.looking)
    }
    expect(corporalOf(corporal)).toMatchObject({ state: SQUAD_STATE.leaving, casualties: 2 })
    const to = corporalOf(corporal).destination!
    for (let t = 0; t < 3000 && !corporal.gone; t++) sim.step()
    expect(corporal.gone).toBe(true)
    expect(Math.hypot(corporal.x - to[0], corporal.y - to[1])).toBeLessThan(10)
    expect(sim.sightTargets().map((t) => t.id)).not.toContain(corporal.id)
    const at = [corporal.x, corporal.y]
    put(sim, beret, corporal.x, corporal.y + 60)
    run(20)
    expect([corporal.x, corporal.y]).toEqual(at)
    expect(voices(sim)).not.toContain('ALTO')
  })

  it('the corporal dies: the first soldier takes over, and sees the body', () => {
    const next = corporal.behaviour!.squad!.nextPoint!()
    // The first of the formation, which is not the one they were made in: they gathered.
    const [heir, last] = corporalOf(corporal).order.map((id) => sim.unit(id)!) as [Unit, Unit]
    kill(sim, corporal)
    // He dies in the next tick, and it is at its end that he is replaced.
    sim.step()
    const m = corporalOf(corporal)
    expect(m).toMatchObject({ corporal: heir.id, casualties: 1, order: [last.id] })
    expect(corporal.watch).toBeNull()
    expect(heir.watch).not.toBeNull()
    // To the point that was next; his death alone makes nobody look about.
    expect(m.state).toBe(SQUAD_STATE.route)
    expect(heir.behaviour!.squad!.nextPoint!()).toEqual(next)
    // His body does, if anybody sees it.
    until(() => m.state === SQUAD_STATE.looking)
    until(() => m.state === SQUAD_STATE.route)
    expect(voices(sim)).toEqual(['VMUE', 'ALRM'])
    const index = m.route!.index
    until(() => m.route!.index !== index)
    run(100)
    expect(heir.stepDistance).toBeCloseTo(1.5, 1)
    expect(Math.hypot(heir.x - last.x, heir.y - last.y)).toBeLessThan(60)
  })

  it('the corporal dies with the first of them at 60: the other takes over', () => {
    const [first, second] = corporalOf(corporal).order
    sim.unit(first!)!.energy!.current = 60
    kill(sim, corporal)
    sim.step()
    expect(corporalOf(corporal)).toMatchObject({ corporal: second, order: [first] })
  })

  it('the corporal dies in a conflict: they go on firing, and end up with no mark of it', () => {
    face()
    run(20)
    for (const s of soldiers) expect(memberAttacking(s)).toBe(true)
    const heir = corporalOf(corporal).order[0]
    kill(sim, corporal)
    run(5)
    expect(corporalOf(corporal)).toMatchObject({
      corporal: heir,
      state: SQUAD_STATE.conflict,
      targets: [{ id: 'COMANDO', mode: TARGET_MODE.attack }],
    })
    for (const s of soldiers) expect(s.gun!.mode).toBe(GUN_MODE.fire)
    hide()
    until(() => corporalOf(corporal).state === SQUAD_STATE.route)
    for (const s of soldiers) {
      expect(s.gun!.mode).toBe(GUN_MODE.none)
      expect(memberAttacking(s)).toBe(false)
    }
  })
})

describe('the patrols of 0001, if they reacted', () => {
  it('PATR_ESTE loses a soldier: they look about and close up', () => {
    const { sim } = mission('0001', { uncut: true })
    const corporal = sim.unit('PATR_ESTE#0')!
    const m = corporalOf(corporal)
    while (m.state !== SQUAD_STATE.route) sim.step()
    kill(sim, sim.unit('PATR_ESTE#1')!)
    expect(m.state).toBe(SQUAD_STATE.looking)
    for (let t = 0; t < 80; t++) sim.step()
    expect(m).toMatchObject({
      state: SQUAD_STATE.gather,
      casualties: 1,
      order: ['PATR_ESTE#2', 'PATR_ESTE#3'],
    })
  })

  it('PATR_NORTE has a prisoner, whom the test detains, until a tap frees him', () => {
    const { sim, beret } = mission('0001', { uncut: true })
    const corporal = sim.unit('PATR_NORTE#0')!
    const members = [0, 1, 2].map((i) => sim.unit(`PATR_NORTE#${i}`)!)
    const m = corporalOf(corporal)
    while (m.state !== SQUAD_STATE.route) sim.step()
    const a = (corporal.angle * Math.PI) / 180
    put(sim, beret, corporal.x - 40 * Math.cos(a), corporal.y - 40 * Math.sin(a))
    m.targets.push({
      id: beret.id,
      mode: TARGET_MODE.watched,
      at: [beret.x, beret.y, beret.z],
      by: [corporal.x, corporal.y, corporal.z],
      unseen: 0,
      changed: false,
    })
    sim.setCustody(beret.id, CUSTODY.detained, corporal.id)
    const heard: string[] = []
    let worst = 0
    for (let t = 0; t < 150; t++) {
      sim.step()
      heard.push(...sim.takeSounds().map((s) => s.effect))
      if (t > 50) worst = Math.max(worst, Math.hypot(beret.x - corporal.x, beret.y - corporal.y))
    }
    expect(heard.filter((e) => ['ALTO', 'ATAK', 'DETE'].includes(e))).toEqual(['DETE'])
    expect(m.targets).toMatchObject([{ id: beret.id, mode: TARGET_MODE.arrested }])
    // 30 behind him, wherever he goes; and nobody has drawn.
    expect(worst).toBeLessThan(45)
    for (const u of members) expect(u.gun!.mode).toBe(GUN_MODE.none)
    while (m.targets[0]!.unseen > 1) sim.step()
    sim.command({ type: 'moveTo', unit: beret.id, x: corporal.x, y: corporal.y + 200, run: false })
    sim.step()
    expect(voices(sim)).toEqual(['ATAK'])
    expect(beret.custody).toMatchObject({ mode: CUSTODY.hostile, owner: corporal.id, held: false })
    expect(m.state).toBe(SQUAD_STATE.conflict)
    const drawn = new Set<string>()
    for (let t = 0; t < 40; t++) {
      sim.step()
      for (const u of members) if (u.gun!.mode !== GUN_MODE.none) drawn.add(u.id)
    }
    expect(drawn.size).toBe(3)
  })

  it('as they are, one that loses its corporal only changes who leads it', () => {
    const { sim } = mission('0001')
    const corporal = sim.unit('PATR_ESTE#0')!
    const m = corporalOf(corporal)
    while (m.state !== SQUAD_STATE.route) sim.step()
    kill(sim, corporal)
    for (let t = 0; t < 200; t++) sim.step()
    expect(m).toMatchObject({ corporal: 'PATR_ESTE#1', state: SQUAD_STATE.route, body: 0 })
    expect(voices(sim)).toEqual([])
    expect(sim.unit('PATR_ESTE#1')!.stepDistance).toBeGreaterThan(0)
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
 * Where the patrols are at some ticks, with no commando on the map, so that nothing changes their
 * march by accident. It is the game's from the start: gathering, the places go to whoever is
 * nearest every 10 ticks; their soldiers push the corporal more than 10 away from his first point,
 * and he goes back to it before his route (state 1); and the first orders are at 1.75 (1.25 plus
 * 0.5), not at the leg's speed. And back at that point, AcpAndar tells him, and he is on his route
 * the next tick (VEH-08.2).
 */
const MARCH: Record<string, Record<number, Record<string, [number, number]>>> = {
  '0000': {
    1000: {
      'PATR_NORTE#0': [200.494, 492.579],
      'PATR_NORTE#1': [175.903, 462.842],
      'PATR_NORTE#2': [215.477, 457.019],
      'pat_cond0#0': [1170.661, 3172.742],
      'pat_cond0#1': [1145.337, 3156.777],
    },
    3000: {
      'PATR_NORTE#0': [226.314, 243.067],
      'PATR_NORTE#1': [241.465, 206.023],
      'PATR_NORTE#2': [264.488, 238.318],
      'pat_cond0#0': [1169.706, 3172.016],
      'pat_cond0#1': [1145.336, 3156.777],
    },
  },
  '0001': {
    1000: {
      'PATR_NORTE#0': [806.577, 179.213],
      'PATR_NORTE#1': [812.1, 140.659],
      'PATR_NORTE#2': [842.899, 166.185],
      'PATR_ESTE#0': [1755.702, 1271.723],
      'PATR_ESTE#1': [1759.925, 1304.452],
      'PATR_ESTE#2': [1764.148, 1337.181],
      'PATR_ESTE#3': [1768.371, 1369.909],
      'PATR_BUNKER#0': [1070.8, 849.257],
      'PATR_BUNKER#1': [1071.003, 887.627],
      'PATR_BUNKER#2': [1105.436, 866.94],
      'PATR_BUNKER#3': [1059.917, 920.535],
      'PATR_BUNKER#4': [1112.257, 900.729],
    },
    3000: {
      'PATR_NORTE#0': [549.707, 43.582],
      'PATR_NORTE#1': [514.228, 28.407],
      'PATR_NORTE#2': [519.837, 68.012],
      'PATR_ESTE#0': [1693.992, 460.006],
      'PATR_ESTE#1': [1667.083, 478.918],
      'PATR_ESTE#2': [1651.098, 507.97],
      'PATR_ESTE#3': [1657.418, 540.473],
      'PATR_BUNKER#0': [878.975, 851.754],
      'PATR_BUNKER#1': [888.899, 814.464],
      'PATR_BUNKER#2': [850.51, 825.702],
      'PATR_BUNKER#3': [879.629, 782.793],
      'PATR_BUNKER#4': [841.24, 794.031],
    },
  },
}

it.each(Object.entries(MARCH))(
  'in calm the patrols of %s march as they should',
  (id, ticks) => {
    const { sim } = mission(id, { calm: true })
    for (const [tick, places] of Object.entries(ticks)) {
      while (sim.tick < Number(tick)) sim.step()
      for (const [member, [x, y]] of Object.entries(places)) {
        const u = sim.unit(member)!
        expect([member, Math.hypot(u.x - x, u.y - y) < 0.01]).toEqual([member, true])
      }
    }
  },
  60_000,
)

it('in calm a soldier looks at the one it follows with each order, loses it and sweeps again', () => {
  const { sim } = mission('0000')
  const [corporal, soldier] = [sim.unit('PATR_NORTE#0')!, sim.unit('PATR_NORTE#1')!]
  const on = new Set<string | null>()
  const seen = new Set<string>()
  let fixed = ''
  while (corporalOf(corporal).state === SQUAD_STATE.gather) {
    sim.step()
    const watch = soldier.watch!
    fixed += Number(watch.fixed)
    if (watch.fixed) on.add(watch.fixedOn)
    for (const id of soldier.sight!.seen) seen.add(id)
  }
  // The orders of ticks 1 and 2, and of 10, 20...: each lasts until the fourth tick unseen.
  expect(fixed.slice(0, 16)).toBe('1111100001111000')
  expect([...on]).toEqual(['PATR_NORTE#0'])
  // He does not attack: nobody sees him.
  expect([...seen]).not.toContain('PATR_NORTE#0')
})

/** The states each corporal goes through at the start, and how far from his first point. */
it.each([
  ['0000', 'PATR_NORTE'],
  ['0000', 'pat_cond0'],
  ['0001', 'PATR_NORTE'],
  ['0001', 'PATR_ESTE'],
  ['0001', 'PATR_BUNKER'],
])('in %s, %s gathers, goes to its point and then follows its route', (id, patrol) => {
  const { sim } = mission(id)
  const corporal = sim.unit(`${patrol}#0`)!
  const memory = corporalOf(corporal)
  const [x, y] = corporal.behaviour!.squad!.nextPoint!()
  const away = () => Math.hypot(corporal.x - x, corporal.y - y)
  /** To his next state; his speed is 1.25 in all of them. */
  const next = () => {
    const was = memory.state
    for (let t = 0; memory.state === was && t < 120; t++) sim.step()
    return [memory.state, memory.speed]
  }
  expect(next()).toEqual([SQUAD_STATE.back, 1.25])
  expect(away()).toBeGreaterThan(10)
  expect(next()).toEqual([SQUAD_STATE.route, 1.25])
  expect(away()).toBeLessThan(10)
  // At his first point, acPatrulla tells him the next leg, and its speed.
  for (let t = 0; memory.route!.index === 0 && t < 20; t++) sim.step()
  expect(memory).toMatchObject({ route: { index: 1 }, speed: 1.5 })
})

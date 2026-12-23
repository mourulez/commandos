// The ears on the converted missions 1 and 2: who has one, and that each noise the game has an
// action for reaches them (docs/motor/ruidos-eventos.md).

import { describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { BRAIN_EVENT, BRAIN_STATE } from '@/sim/brain'
import { NOISE_RADIUS } from '@/sim/hearing'
import type { Unit, World } from '@/sim/world'
import { locate } from '@/sim/nav/navMesh'
import { findPath } from '@/sim/nav/path'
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

function mission(id: string): World {
  const entities = load<EntitiesFile>(id, 'entities').entities
  const anims = load<Record<string, AnmFile>>(id, 'anims')
  const cast = missionCast(entities, anims, load<MissionInterface>(id, 'interface'))
  return createMissionWorld({
    sec: load<SecFile>(id, 'sec'),
    polygons: load<VolFile>(id, 'vol').polys,
    obstacles: load<VolFile>(id, 'choq').polys,
    anims,
    commandos: cast.commandos,
    kits: cast.kits,
    objects: cast.objects,
    houses: cast.houses,
    characters: cast.characters,
  }).sim
}

const listeners = (w: World) => w.units.filter((u) => u.heard !== null).map((u) => u.id)

/** Steps until `done`, at most `ticks`. */
function until(w: World, done: () => boolean, ticks = 200): void {
  for (let i = 0; i < ticks && !done(); i++) w.step()
  expect(done()).toBe(true)
}

/** The unit `from` ahead of (x, y), where it looks or points, on the ground under it. */
function ahead(w: World, unit: Unit, of: { x: number; y: number }, angle: number, from: number) {
  const a = (angle * Math.PI) / 180
  const [x, y] = [of.x + from * Math.cos(a), of.y + from * Math.sin(a)]
  Object.assign(unit, { x, y, prevX: x, prevY: y, sector: locate(w.mesh, x, y) })
}
/** A point 100 from the unit it can shoot at with the weapon it has out. */
function freeShot(w: World, unit: Unit) {
  for (let a = 0; a < 360; a += 15) {
    const x = unit.x + 100 * Math.cos((a * Math.PI) / 180)
    const y = unit.y + 100 * Math.sin((a * Math.PI) / 180)
    const target = { x, y, unit: null, object: null }
    if (!w.weaponBlocked(unit.id, target)) return target
  }
  throw new Error(`No free shot for ${unit.id}`)
}
/** Dead at once, and the tick after. */
function kill(w: World, unit: Unit) {
  w.impact(unit, { type: 0, power: 1e9, from: null })
  expect(unit.death).not.toBeNull()
  w.step()
}
const lasting = (w: World, code: string) => w.lastingNoises.filter((n) => n.code === code)

describe('who hears', () => {
  it('in mission 1, the soldiers, the patrol and the nest’s gunner', () => {
    const w = mission('0000')
    const ids = listeners(w)
    expect(ids).toEqual(
      expect.arrayContaining(['VIGI_COM0', 'VIGI_LANCH3', 'CUARTEL1', 'ART_AMETRALLADORA']),
    )
    // Every German and nobody else: not the commandos.
    expect(ids.sort()).toEqual(
      w.units
        .filter((u) => u.side === 1)
        .map((u) => u.id)
        .sort(),
    )
  })

  it('in mission 2, the same, and neither the patrol boat nor the commandos', () => {
    const w = mission('0001')
    const ids = listeners(w)
    expect(ids).toEqual(
      expect.arrayContaining(['BAP1_MURO', 'BANPE1_BARRERISTA', 'ART_METR_NORTE', 'ART_METR_ESTE']),
    )
    expect(ids).not.toContain('LANCHA')
    expect(w.units.filter((u) => u.kit && u.heard !== null)).toEqual([])
    // The patrols have no MIS organs: the game gives their soldiers an ear in code.
    expect(w.units.filter((u) => u.id.includes('#')).every((u) => u.heard !== null)).toBe(true)
  })

  it.each(['0000', '0001'])('nobody hears anything at the start of %s', (id) => {
    const w = mission(id)
    w.step()
    expect(w.units.flatMap((u) => u.heard ?? [])).toEqual([])
  })
})

describe('the noises of the missions', () => {
  it('a pistol shot reaches the soldiers within 600, and only them, two ticks running', () => {
    const w = mission('0000')
    const beret = w.unit('COMANDO')!
    // Behind a soldier's back: from where he starts, nobody is that near.
    const back = w.unit('VIGI_LANCH2')!
    ahead(w, beret, back, back.angle + 180, 300)
    w.command({ type: 'verb', unit: beret.id, verb: 'PISTOLA' })
    for (let i = 0; i < 20; i++) w.step()
    w.command({ type: 'verb', unit: beret.id, verb: 'PISTOLA', target: freeShot(w, beret) })
    until(w, () => w.noises.some((n) => n.code === 'PIPA'))
    const shot = w.noises.find((n) => n.code === 'PIPA')!
    const near = (u: { x: number; y: number }) =>
      Math.hypot(u.x - shot.at[0], u.y - shot.at[1]) < NOISE_RADIUS.PIPA
    const hearing = () =>
      w.units.filter((u) => u.heard?.some((n) => n.code === 'PIPA')).map((u) => u.id)
    const expected = w.units.filter((u) => u.heard !== null && near(u)).map((u) => u.id)
    expect(expected).not.toEqual([])
    expect(hearing()).toEqual(expected)
    w.step()
    expect(hearing()).not.toEqual([])
    w.step()
    expect(hearing()).toEqual([])
  })

  it('a decoy that is on is heard every tick, until it is switched off or picked up', () => {
    const w = mission('0000')
    const beret = w.unit('COMANDO')!
    const soldier = w.unit('VIGI_LANCH2')!
    const decoy = () => w.object('SEGNUELOUNO')!
    const idle = () => beret.verb === null || beret.verb.phase === 'end'
    const give = (verb: 'SEGNUELO' | 'ACTSENUELOOFF' | 'ACTSENUELOON', done: () => boolean) => {
      w.command({ type: 'verb', unit: beret.id, verb })
      until(w, () => done() && idle())
    }
    /** Whether the soldier, always under 300 from it, hears the decoy in each of some ticks. */
    const heard = () =>
      Array.from({ length: 70 }, () => {
        ahead(w, soldier, decoy(), 0, 250)
        w.step()
        return soldier.heard!.some((n) => n.code === 'DCOY' && n.by === decoy().id)
      })
    const every = Array<boolean>(70).fill(true)
    const never = Array<boolean>(70).fill(false)
    beret.energy!.current = 1e6
    give('SEGNUELO', () => decoy().shown)
    expect(heard()).toEqual(never)
    give('ACTSENUELOOFF', () => decoy().on)
    expect(heard()).toEqual(every)
    give('ACTSENUELOON', () => !decoy().on)
    expect(heard()).toEqual(never)
    give('ACTSENUELOOFF', () => decoy().on)
    // The hand picks it up, still on.
    const { x, y, id } = decoy()
    const target = { x, y, unit: null, object: id }
    w.command({ type: 'verb', unit: beret.id, verb: 'MANO', target })
    until(w, () => decoy().holder === beret.id && idle())
    ahead(w, soldier, beret, 0, 250)
    w.step()
    expect(w.lastingNoises.filter((n) => n.code === 'DCOY')).toEqual([])
    expect(soldier.heard!.filter((n) => n.code === 'DCOY')).toEqual([])
    // Put down again it is off.
    give('SEGNUELO', () => decoy().shown)
    expect(decoy().on).toBe(false)
    expect(heard()).toEqual(never)
  })

  it('a time bomb ticks in silence for the ears: nothing is heard until its XPLO', () => {
    const w = mission('0001')
    w.command({ type: 'verb', unit: 'ARTIFIC', verb: 'BOMBATIEMPO' })
    const bomb = () => w.object('BOMBA1')!
    until(w, () => bomb().sound?.effect === 'TKTK')
    for (let i = 0; i < 400 && !bomb().exploded; i++) {
      expect([...w.noises, ...w.lastingNoises]).toEqual([])
      expect(w.units.flatMap((u) => u.heard ?? [])).toEqual([])
      w.step()
    }
    expect(bomb().exploded).toBe(true)
    w.step()
    expect(w.units.flatMap((u) => u.heard ?? []).map((n) => n.code)).toContain('XPLO')
  })

  it('a soldier who sees a commando shouts ALTO, a noise with his sector', () => {
    const w = mission('0001')
    const soldier = w.unit('BAP2_INICIO_CENTRO')!
    const commando = w.unit('CONDUC')!
    commando.energy!.current = 1e6
    w.step()
    ahead(w, commando, soldier, soldier.angle, 40)
    until(w, () => w.noises.some((n) => n.code === 'ALTO'))
    expect(w.noises.find((n) => n.code === 'ALTO')).toMatchObject({
      kind: 2,
      by: soldier.id,
      sector: soldier.sector,
    })
    expect(soldier.heard!.some((n) => n.by === soldier.id)).toBe(false)
  })

  it('the driver’s burst: MET0 on him while it lasts, and a MET1 a bullet', () => {
    const w = mission('0000')
    const driver = w.unit('CONDUC')!
    w.command({ type: 'verb', unit: driver.id, verb: 'METRALLETA' })
    for (let i = 0; i < 20; i++) w.step()
    const target = freeShot(w, driver)
    w.command({ type: 'verb', unit: driver.id, verb: 'METRALLETA', target })
    until(w, () => lasting(w, 'MET0').length > 0)
    expect(lasting(w, 'MET0')).toMatchObject([{ kind: 3, by: driver.id }])
    until(w, () => w.noises.some((n) => n.code === 'MET1' && n.by === driver.id))
    until(w, () => lasting(w, 'MET0').length === 0)
    expect(driver.verb!.weapon!.burst).toBeNull()
  })

  it('the driver’s burst stops with him if he dies in the middle of it', () => {
    const w = mission('0000')
    const driver = w.unit('CONDUC')!
    w.command({ type: 'verb', unit: driver.id, verb: 'METRALLETA' })
    for (let i = 0; i < 20; i++) w.step()
    w.command({ type: 'verb', unit: driver.id, verb: 'METRALLETA', target: freeShot(w, driver) })
    until(w, () => lasting(w, 'MET0').length > 0)
    kill(w, driver)
    expect(lasting(w, 'MET0')).toEqual([])
  })

  /** The nest of the north fires at the driver, who moves in front of it. */
  function nestFiring() {
    const w = mission('0001')
    const nest = w.object('METR_NORTE')!
    const gunner = w.unit('ART_METR_NORTE')!
    const commando = w.unit('CONDUC')!
    commando.energy!.current = 1e6
    w.step()
    ahead(w, commando, nest, gunner.angle, 200)
    commando.prevX -= 1
    for (let i = 0; i < 200 && lasting(w, 'MET1').length === 0; i++) {
      // Moving, so that the gunner is alerted.
      ahead(w, commando, nest, gunner.angle + (i % 2), 200)
      commando.prevX -= 1
      w.step()
    }
    return { w, nest, gunner, commando }
  }

  it('a nest’s burst: MET1 on the nest while it sounds', () => {
    const { w, nest, gunner, commando } = nestFiring()
    expect(lasting(w, 'MET1')).toMatchObject([{ kind: 3, by: nest.id }])
    ahead(w, commando, nest, gunner.angle + 180, 2000)
    until(w, () => lasting(w, 'MET1').length === 0, 300)
  })

  it('a nest’s burst stops with its gunner if he dies in the middle of it', () => {
    const { w, gunner } = nestFiring()
    expect(lasting(w, 'MET1')).toHaveLength(1)
    kill(w, gunner)
    expect(lasting(w, 'MET1')).toEqual([])
  })

  /** The patrol boat fires at the sniper, ahead of it. */
  function boatFiring() {
    const w = mission('0001')
    const boat = w.unit('LANCHA')!
    const commando = w.unit('FRANCOT')!
    commando.energy!.current = 1e6
    w.step()
    ahead(w, commando, boat, boat.angle, 200)
    until(w, () => lasting(w, 'METL').length > 0, 400)
    return { w, boat, commando }
  }

  it('the patrol boat’s burst: METL on the boat, going with it', () => {
    const { w, boat } = boatFiring()
    expect(lasting(w, 'METL')).toMatchObject([
      { kind: 3, by: boat.id, at: [boat.x, boat.y, boat.z] },
    ])
    until(w, () => lasting(w, 'METL').length === 0)
    expect(boat.gunSound).toBeNull()
  })

  it('the patrol boat’s burst stops with it if it is dead in the middle of it', () => {
    const { w, boat, commando } = boatFiring()
    const { gunSound } = boat
    expect(gunSound).not.toBeNull()
    // Nothing kills it yet: it is given the death of another.
    kill(w, commando)
    Object.assign(boat, { death: structuredClone(commando.death), gunSound })
    w.step()
    expect(lasting(w, 'METL')).toEqual([])
  })
})

describe('the soldiers react (docs/motor/soldados.md)', () => {
  /** `unit`, `from` away from the soldier, where he can walk to but does not look. */
  function behind(w: World, unit: Unit, soldier: Unit, from: number) {
    for (let a = 0; a <= 130; a = a > 0 ? -a : 10 - a) {
      ahead(w, unit, soldier, soldier.angle + 180 + a, from)
      if (!w.mesh.sectors[unit.sector]?.walkable) continue
      const [here, there] = [soldier, unit].map((u) => [u.x, u.y] as [number, number])
      if (findPath(w.mesh, here!, soldier.sector, there!)) return
    }
    throw new Error(`No ground at ${from} of ${soldier.id}`)
  }
  /** Only this soldier is left of the Germans: the rest neither see nor hear nor think. */
  function only(w: World, id: string): Unit {
    for (const u of w.units)
      if (u.side === 1 && u.id !== id)
        Object.assign(u, { heard: null, vision: null, brain: null, behaviour: null })
    const soldier = w.unit(id)!
    Object.assign(soldier, { behaviour: null })
    for (let i = 0; i < 3; i++) w.step()
    expect(soldier.brain!.state).toBe(BRAIN_STATE.patrolling)
    return soldier
  }
  /** The green beret, there, draws his pistol and fires once; and is no longer there. */
  function shoot(w: World, beret: Unit) {
    const { x, y } = beret
    w.command({ type: 'verb', unit: beret.id, verb: 'PISTOLA' })
    for (let i = 0; i < 20; i++) w.step()
    w.command({ type: 'verb', unit: beret.id, verb: 'PISTOLA', target: freeShot(w, beret) })
    until(w, () => w.noises.some((n) => n.code === 'PIPA'))
    Object.assign(beret, { x: 0, y: 0, prevX: 0, prevY: 0 })
    return { x, y }
  }

  /** The green beret's shot, `from` away from a calm BAP2 of mission 1, and the tick after. */
  function shotAt(from: number) {
    const w = mission('0000')
    const soldier = only(w, 'VIGI_LANCH0')
    expect(soldier.brain!.kind).toBe('bap2')
    const beret = w.unit('COMANDO')!
    behind(w, beret, soldier, from)
    const at = shoot(w, beret)
    w.step()
    return { w, soldier, b: soldier.brain!, at }
  }

  it('mission 1: a pistol shot at 500 takes a calm BAP2 to where it was', () => {
    const { w, soldier, b, at } = shotAt(500)
    expect([b.state, b.event]).toEqual([BRAIN_STATE.scanWalking, BRAIN_EVENT.sound])
    until(w, () => b.state === BRAIN_STATE.scanFourSides, 1000)
    expect(Math.hypot(soldier.x - at.x, soldier.y - at.y)).toBeLessThan(5)
  })

  it('mission 1: at 700 it is nothing to him', () => {
    const { w, b } = shotAt(700)
    for (let i = 0; i < 100; i++) w.step()
    expect([b.state, b.event, b.noise]).toEqual([BRAIN_STATE.patrolling, BRAIN_EVENT.none, null])
  })

  it('mission 1: the knife, at the same distance, is nothing to him', () => {
    const w = mission('0000')
    const soldier = only(w, 'VIGI_LANCH0')
    const [beret, other] = [w.unit('COMANDO')!, w.unit('VIGI_LANCH3')!]
    behind(w, other, soldier, 500)
    behind(w, beret, other, 30)
    const target = { x: other.x, y: other.y, unit: other.id, object: null }
    w.command({ type: 'verb', unit: beret.id, verb: 'CUCHILLO', target })
    until(w, () => other.death !== null)
    for (let i = 0; i < 100; i++) {
      w.step()
      expect(soldier.heard).toEqual([])
    }
    expect(soldier.brain!.state).toBe(BRAIN_STATE.patrolling)
  })

  it.each(['BAP1_MURO', 'BANPE1_BARRERISTA'])('mission 2: %s turns to the shot, there', (id) => {
    const w = mission('0001')
    const soldier = only(w, id)
    const b = soldier.brain!
    expect(['bap1', 'banpe1']).toContain(b.kind)
    const [x, y, angle] = [soldier.x, soldier.y, soldier.angle]
    behind(w, w.unit('COMANDO')!, soldier, 500)
    const at = shoot(w, w.unit('COMANDO')!)
    w.step()
    expect([b.state, b.event]).toEqual([BRAIN_STATE.scanning, BRAIN_EVENT.sound])
    for (let i = 0; i < 30; i++) w.step()
    const to = (Math.atan2(at.y - y, at.x - x) * 180) / Math.PI
    expect(Math.cos(((soldier.angle - to) * Math.PI) / 180)).toBeCloseTo(1, 6)
    expect(Math.hypot(soldier.x - x, soldier.y - y)).toBeLessThan(1)
    until(w, () => b.state === BRAIN_STATE.patrolling)
    for (let i = 0; i < 80; i++) w.step()
    expect(soldier.angle).toBeCloseTo(angle, 6)
  })
})

// The general alarm on the converted missions 1 and 2 (docs/motor/alarma.md): what sounds the siren
// and what sends REXT.

import { describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { MissionHouseExplosions } from '@/formats/mis'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { hitDestructible } from '@/sim/destructible'
import { IMPACT } from '@/sim/explosion'
import { sectorZ } from '@/sim/nav/navMesh'
import type { World } from '@/sim/world'
import { missionRuins } from '../missionRuins'
import { createMissionWorld, missionAlarm, missionCast } from '../missionWorld'

const files = import.meta.glob<unknown>(
  '@assets/missions/*/{entities,interface,anims,sec,vol,choq,mission}.json',
  { eager: true, import: 'default' },
)
function load<T>(id: string, name: string): T {
  const found = Object.entries(files).find(([path]) => path.endsWith(`/${id}/${name}.json`))
  if (!found) throw new Error(`${id}/${name}.json not found`)
  return found[1] as T
}

const alarmOf = (id: string) => {
  const { entities, sensors } = load<EntitiesFile>(id, 'entities')
  return missionAlarm(load<SecFile>(id, 'sec'), sensors, entities)
}

function mission(id: string): World {
  const { entities, sensors } = load<EntitiesFile>(id, 'entities')
  const anims = load<Record<string, AnmFile>>(id, 'anims')
  const cast = missionCast(entities, anims, load<MissionInterface>(id, 'interface'))
  const { houseExplosions } = load<{ houseExplosions: MissionHouseExplosions }>(id, 'mission')
  const polygons = load<VolFile>(id, 'vol').polys
  return createMissionWorld({
    sec: load<SecFile>(id, 'sec'),
    polygons,
    obstacles: load<VolFile>(id, 'choq').polys,
    anims,
    commandos: cast.commandos,
    kits: cast.kits,
    objects: cast.objects,
    houses: cast.houses,
    characters: cast.characters,
    destructibles: missionRuins(polygons, entities, houseExplosions),
    sensors,
    entities,
  }).sim
}

/** The green beret in the middle of a sector, his pistol out, shoots at his feet. */
function shootIn(w: World, sector: number): void {
  const s = w.mesh.sectors[sector]!
  const x = s.points.reduce((sum, p) => sum + p[0], 0) / s.points.length
  const y = s.points.reduce((sum, p) => sum + p[1], 0) / s.points.length
  const z = sectorZ(s, x, y)
  const beret = w.unit('COMANDO')!
  beret.energy!.current = 1e6
  Object.assign(beret, { x, y, z, prevX: x, prevY: y, prevZ: z, sector })
  // Already out if he has shot before.
  if (!w.weaponReady(beret.id)) w.command({ type: 'verb', unit: beret.id, verb: 'PISTOLA' })
  for (let i = 0; i < 20; i++) w.step()
  shots = w.lastShot?.tick ?? -1
  const target = { x: x + 5, y, unit: null, object: null }
  w.command({ type: 'verb', unit: beret.id, verb: 'PISTOLA', target })
}
let shots = -1
/** The codes of the next ticks, in which he has shot, each with where it comes from and how many times. */
function codes(w: World, ticks: number): Record<string, number> {
  const out: Record<string, number> = {}
  for (let i = 0; i < ticks; i++) {
    w.step()
    for (const e of w.events)
      if (e.type === 'code') out[`${e.code} ${e.from}`] = (out[`${e.code} ${e.from}`] ?? 0) + 1
  }
  expect(w.lastShot!.tick).toBeGreaterThan(shots)
  expect(['hit', 'miss']).toContain(w.lastShot!.outcome)
  return out
}
/** A big enough walkable sector, in the zone or out of it, far from the jail or near. */
function sectorOf(
  w: World,
  camp: ReadonlySet<number>,
  inside: boolean,
  jail: (d: number) => boolean,
) {
  const found = w.mesh.sectors.findIndex((s, i) => {
    if (!s.walkable || s.typeId !== 0 || camp.has(i) !== inside) return false
    const x = s.points.reduce((sum, p) => sum + p[0], 0) / s.points.length
    const y = s.points.reduce((sum, p) => sum + p[1], 0) / s.points.length
    return jail(Math.hypot(x - 1588, y - 821))
  })
  expect(found).toBeGreaterThanOrEqual(0)
  return found
}

describe('what the missions give', () => {
  it('1: the camp has no sectors in the SEC, and nobody is told of REAC', () => {
    const alarm = alarmOf('0000')
    expect(alarm.sounds).toEqual([{ zone: 'CAMP', code: 'REAC', sectors: new Set() }])
    expect([alarm.explosions, alarm.elements, alarm.reacting]).toEqual([[], [], []])
    expect(alarm.patrols.flatMap((p) => [...p.exitHome, ...p.react])).toEqual([])
  })

  it('2: the camp, of 61 sectors, to RINT; the jail to REXT; and the two patrols at home', () => {
    const alarm = alarmOf('0001')
    for (const sensors of [alarm.sounds, alarm.explosions]) {
      expect(sensors.map((s) => [s.zone, s.code, s.sectors.size])).toEqual([
        ['CAMPAMENTO', 'RINT', 61],
      ])
    }
    expect(alarm.elements).toEqual([
      { id: 'CASA_CARCEL', kind: 'noise', code: 'REXT', ear: [1588, 821] },
    ])
    expect(alarm.reacting).toEqual([])
    const told = alarm.patrols.filter((p) => p.exitHome.length + p.react.length > 0)
    expect(told).toEqual([
      { corporal: 'PATR_CARCEL#0', exitHome: ['REXT'], react: [] },
      { corporal: 'PATR_BUNKER#0', exitHome: ['RINT'], react: [] },
    ])
  })
})

describe('mission 1', () => {
  it('has no siren, wherever a shot is fired: as in the game', () => {
    const w = mission('0000')
    const walkable = w.mesh.sectors.flatMap((s, i) => (s.walkable && s.typeId === 0 ? [i] : []))
    for (const sector of walkable.filter((_, i) => i % 60 === 0)) {
      shootIn(w, sector)
      expect(codes(w, 15)).toEqual({})
    }
    expect(w.siren.ready).toBe(true)
  })
})

describe('mission 2', () => {
  const camp = alarmOf('0001').sounds[0]!.sectors

  it('a shot in the camp: RINT and the siren, once in the mission, for 25 s', () => {
    const w = mission('0001')
    const inside = sectorOf(w, camp, true, () => true)
    shootIn(w, inside)
    const sent = codes(w, 15)
    expect(sent['RINT CAMPAMENTO']).toBeGreaterThanOrEqual(2)
    expect(w.siren).toMatchObject({ ready: false, sounding: true })
    let ticks = 0
    while (w.siren.sounding && ticks < 600) {
      w.step()
      ticks++
    }
    expect(ticks).toBeGreaterThan(480)
    expect(ticks).toBeLessThanOrEqual(500)
    shootIn(w, inside)
    expect(codes(w, 15)['RINT CAMPAMENTO']).toBeGreaterThanOrEqual(2)
    expect(w.siren.sounding).toBe(false)
  })

  it('a shot out of it and far from the jail: nothing', () => {
    const w = mission('0001')
    shootIn(
      w,
      sectorOf(w, camp, false, (d) => d > 1500),
    )
    expect(codes(w, 3)).toEqual({})
    expect(w.siren.ready).toBe(true)
  })

  it('a shot out of it that the jail hears, under 600 away: REXT, without the siren', () => {
    const w = mission('0001')
    shootIn(
      w,
      sectorOf(w, camp, false, (d) => d > 100 && d < 500),
    )
    const sent = codes(w, 3)
    expect(sent['REXT CASA_CARCEL']).toBeGreaterThanOrEqual(1)
    expect(sent['RINT CAMPAMENTO']).toBeUndefined()
    expect(w.siren.ready).toBe(true)
  })

  it('a house of the camp that burns down sounds it too, with no noise', () => {
    const w = mission('0001')
    const house = w.destructibles.find((d) => camp.has(d.sector) && d.blast && !d.forwardTo)!
    hitDestructible(house, IMPACT.bomb, null)
    w.step()
    expect(w.noises).toEqual([])
    expect(w.events).toContainEqual({
      type: 'code',
      code: 'RINT',
      alarm: true,
      from: 'CAMPAMENTO',
    })
    expect(w.siren.sounding).toBe(true)
  })
})

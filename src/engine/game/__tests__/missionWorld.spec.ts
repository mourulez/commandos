// The same code on every level: each converted mission, read and simulated as the game session
// does it (missionCast + createMissionWorld), with no Pixi.

import { describe, expect, it } from 'vitest'

import ui from '@assets/ui/ui.json'
import { VOICES } from '@/audio/voices'
import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile, MissionEntity } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { MissionHouseExplosions, MissionWater } from '@/formats/mis'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { COMMANDOS } from '@/sim/constants'
import { RUIN } from '@/sim/destructible'
import { IMPACT } from '@/sim/explosion'
import { locate, sectorZ } from '@/sim/nav/navMesh'
import { findPath } from '@/sim/nav/path'
import { impactBarrel } from '@/sim/objects'
import { distance3, PISTOL_RANGE, shotLine, shotPoint } from '@/sim/shot'
import { verbStack, type VerbId } from '@/sim/verbs'
import type { Unit } from '@/sim/world'
import { forEachWakeDot } from '@/sim/wake'
import { LEVELS } from '../../map/missionAssets'
import { worldToScreen } from '../../map/projection'
import { missionRuins } from '../missionRuins'
import { createMissionWorld, isVehicle, missionCast, sceneryFrame } from '../missionWorld'

const files = import.meta.glob<unknown>(
  '@assets/missions/*/{entities,interface,anims,sec,vol,choq,mission}.json',
  { eager: true, import: 'default' },
)
function load<T>(id: string, name: string): T {
  const found = Object.entries(files).find(([path]) => path.endsWith(`/${id}/${name}.json`))
  if (!found) throw new Error(`${id}/${name}.json not found`)
  return found[1] as T
}

function mission(id: string) {
  const entities = load<EntitiesFile>(id, 'entities').entities
  const anims = load<Record<string, AnmFile>>(id, 'anims')
  const cast = missionCast(entities, anims, load<MissionInterface>(id, 'interface'))
  const world = createMissionWorld({
    sec: load<SecFile>(id, 'sec'),
    polygons: load<VolFile>(id, 'vol').polys,
    obstacles: load<VolFile>(id, 'choq').polys,
    anims,
    commandos: cast.commandos,
    kits: cast.kits,
    objects: cast.objects,
    houses: cast.houses,
    characters: cast.characters,
    water: load<{ water?: MissionWater | null }>(id, 'mission').water ?? undefined,
    destructibles: missionRuins(
      load<VolFile>(id, 'vol').polys,
      entities,
      load<{ houseExplosions: MissionHouseExplosions }>(id, 'mission').houseExplosions,
    ),
  })
  return { cast, ...world }
}

/** What each level brings: its commandos in the order of the portraits, its objects and scenery. */
const EXPECTED: Record<string, { commandos: string[]; objects: string[]; scenery: string[] }> = {
  '0000': {
    commandos: ['COMANDO', 'LANCHERO', 'CONDUC'],
    objects: [
      'SEGNUELOUNO in COMANDO',
      'CAMION on the map',
      ...[1, 2, 3, 4, 5].map((n) => `BARRIL${n} on the map`),
      'BALSA on the map',
      'AMETRALLADORA2 on the map',
    ],
    scenery: [],
  },
  '0001': {
    commandos: ['COMANDO', 'FRANCOT', 'LANCHERO', 'ARTIFIC', 'CONDUC'],
    objects: [
      'ESCALA_EXT on the map',
      'ESCALA_INT on the map',
      'CAMION on the map',
      'SEGNUELOUNO in COMANDO',
      'BALSA in LANCHERO',
      'BOMBA1 in ARTIFIC',
      'BOMBA2 in ARTIFIC',
      'CEPO1 in ARTIFIC',
      ...[1, 2, 3, 4].map((n) => `BARRIL${n} on the map`),
      'METR_NORTE on the map',
      'METR_ESTE on the map',
    ],
    // The barrier (BARR) plays once: it stays baked. The ladder is an object, drawn live.
    scenery: ['BANDERA', 'BANDERA2'],
  },
}

/**
 * The characters that walk a route of their own: acPatrulla, or a patrol's corporal. Not the
 * vehicles: a motor's point is reached within √(v² + its tolerance), not on it, so the boat has
 * its own test.
 */
const routeWalkers = (characters: readonly MissionEntity[]) =>
  characters.filter(
    (c) =>
      c.routes[0] &&
      !isVehicle(c) &&
      (c.formation
        ? c.formation.index === 0
        : c.actions.some((a) => a.name.toUpperCase() === 'ACPATRULLA')),
  )

describe.each([...LEVELS])('level %s (mission %s)', (_level, id) => {
  it('has its expectations written down', () => {
    expect(EXPECTED[id]).toBeDefined()
  })

  it('finds its commandos, in the order of the faces, and starts with the green beret', () => {
    const { cast, commandos } = mission(id)
    expect(cast.commandos.map((c) => c.token)).toEqual(EXPECTED[id]!.commandos)
    expect(commandos.map((u) => u.id)).toEqual(EXPECTED[id]!.commandos)
    expect(cast.initial?.token).toBe('COMANDO')
  })

  it("knows every commando: its energy and speed, voice, portrait and verbs' icons", () => {
    const { commandos } = mission(id)
    const portraits = ui.portraits.files as Record<string, string>
    const icons = ui.verbs.icons as Record<string, unknown>
    const missing = commandos.flatMap((u) => {
      const name = u.name.toUpperCase()
      return [
        COMMANDOS[name] ? [] : [`${name}: energy and speed`],
        VOICES[name] ? [] : [`${name}: voice`],
        portraits[name] ? [] : [`${name}: portrait`],
        u.kit ? [] : [`${name}: kit`],
        (u.kit?.verbs ?? [])
          .filter((v) => !icons[`IT_${v.id}`])
          .map((v) => `${name}: ${v.id} icon`),
      ].flat()
    })
    expect(missing).toEqual([])
    expect(commandos.map((u) => [u.id, u.energy, u.runSpeed])).toEqual(
      commandos.map((u) => {
        const { energy, runSpeed } = COMMANDOS[u.name.toUpperCase()]!
        return [u.id, { current: energy, max: energy }, runSpeed]
      }),
    )
  })

  it('gives everyone with acMuerte 100 of energy, the soldiers of the patrols too; nobody else any', () => {
    const { sim, commandos } = mission(id)
    const others = sim.units.filter((u) => !commandos.includes(u))
    const mortal = others.filter((u) => u.deathCharisma !== null)
    expect(mortal.length).toBeGreaterThan(5)
    expect(mortal.every((u) => u.energy?.current === 100 && u.energy.max === 100)).toBe(true)
    expect(others.filter((u) => u.deathCharisma === null).map((u) => [u.id, u.energy])).toEqual(
      others.filter((u) => u.vehicle).map((u) => [u.id, null]),
    )
    expect(commandos.every((u) => u.deathCharisma === 999)).toBe(true)
  })

  it('the green beret stabs the nearest soldier it can walk to, and carries his body away', () => {
    const { sim, commandos } = mission(id)
    const beret = commandos.find((u) => u.id === 'COMANDO')!
    const mesh = sim.meshOf(beret)
    const near = sim.units
      .filter((u) => !u.kit && !u.vehicle && u.deathCharisma !== null)
      .filter((u) => findPath(mesh, [beret.x, beret.y], beret.sector, [u.x, u.y]))
      .sort(
        (a, b) =>
          Math.hypot(a.x - beret.x, a.y - beret.y) - Math.hypot(b.x - beret.x, b.y - beret.y),
      )[0]!
    sim.command({
      type: 'verb',
      unit: beret.id,
      verb: 'CUCHILLO',
      target: { x: near.x, y: near.y, unit: near.id },
    })
    for (let t = 0; t < 2000 && near.death?.phase !== 'body'; t++) sim.step()
    expect(near.death?.phase).toBe('body')
    expect(sim.bloodPools.map((p) => p.id)).toEqual([`${near.id}:blood`])
    sim.command({
      type: 'verb',
      unit: beret.id,
      verb: 'MANO',
      target: { x: near.x, y: near.y, unit: near.id },
    })
    for (let t = 0; t < 200 && near.holder === null; t++) sim.step()
    expect(near.holder).toBe(beret.id)
    sim.step()
    expect(beret.sequence).toBe('LLEVARMUERTO')
  })

  it('the green beret walks until it has a soldier in range and in line, and fells him with three shots', () => {
    const { sim, commandos } = mission(id)
    const beret = commandos.find((u) => u.id === 'COMANDO')!
    // The soldiers stand still for it, and do not hear it.
    for (const u of sim.units) if (!u.kit) Object.assign(u, { behaviour: null, heard: null })
    const mesh = sim.meshOf(beret)
    const soldiers = sim.units.filter((u) => !u.kit && !u.vehicle && u.deathCharisma !== null)
    const inLine = (u: Unit) => {
      const from = shotPoint(beret)
      const to = shotPoint(u)
      return (
        distance3(from, to) <= PISTOL_RANGE &&
        shotLine(sim.mesh, sim.obstacles, from, to, beret.sector).clear
      )
    }
    // Towards the nearest soldier it can walk to, until one is in range and in line.
    const near = soldiers
      .filter((u) => findPath(mesh, [beret.x, beret.y], beret.sector, [u.x, u.y]))
      .sort(
        (a, b) =>
          Math.hypot(a.x - beret.x, a.y - beret.y) - Math.hypot(b.x - beret.x, b.y - beret.y),
      )[0]!
    sim.command({ type: 'moveTo', unit: beret.id, x: near.x, y: near.y, run: false })
    let s: Unit | undefined
    for (let t = 0; t < 3000 && !s; t++) {
      sim.step()
      s = soldiers.find(inLine)
    }
    expect(s).toBeDefined()
    const target = s!
    sim.command({ type: 'verb', unit: beret.id, verb: 'PISTOLA' })
    for (let t = 0; t < 10; t++) sim.step()
    expect(beret.path).toEqual([])
    expect(beret.pose?.name).toBe('APUNTAPISTOLA')
    sim.takeSounds()
    for (let shot = 1; shot <= 3; shot++) {
      sim.command({
        type: 'verb',
        unit: beret.id,
        verb: 'PISTOLA',
        target: { x: target.x, y: target.y, unit: target.id, object: null },
      })
      for (let t = 0; t < 8; t++) sim.step()
      expect(sim.lastShot).toMatchObject({ shooter: beret.id, target: target.id, outcome: 'hit' })
    }
    expect(target.death).not.toBeNull()
    expect(sim.takeSounds().filter((x) => x.effect === 'PIPA')).toHaveLength(3)
  })

  it('has the muzzle flashes of the pistol, the submachine gun, the nest (and the turret) and the dust (DISPFALL) in its sprites', () => {
    const anims = load<Record<string, AnmFile>>(id, 'anims')
    // Level 2's patrol boat has a turret (acTorreta): its hot spots flash DISPAROVEHICULOS.
    const turret = id === '0001' ? ['DISPAROVEHICULOS'] : []
    expect(anims.DISPARO?.sequences.map((s) => s.name)).toEqual([
      'DISPAROMETRALLETA',
      'DISPAROPISTOLA',
      ...turret,
      'RAFAGANIDO',
      'DISPARONIDO',
    ])
    expect(anims.DISPFALL?.sequences.map((s) => s.name)).toEqual(['ANDAR'])
    const atlas = files[Object.keys(files).find((p) => p.endsWith(`/${id}/mission.json`))!] as {
      missing?: string[]
    }
    expect((atlas.missing ?? []).filter((m) => /DISP/.test(m))).toEqual([])
  })

  it('puts the objects it models in their holders or on the map', () => {
    const { sim } = mission(id)
    expect(sim.objects.map((o) => `${o.id} ${o.holder ? `in ${o.holder}` : 'on the map'}`)).toEqual(
      EXPECTED[id]!.objects,
    )
  })

  it('lets only the green beret use the barrels (auCogeBarril: pick and use 0x80)', () => {
    const { sim, commandos } = mission(id)
    const barrels = sim.objects.filter((o) => o.kind === 'barrel')
    expect(barrels.map((o) => o.masks)).toEqual(barrels.map(() => ({ pick: 0x80, use: 0x80 })))
    expect(
      commandos.filter((u) => barrels.every((o) => sim.canUse(u.id, o.id))).map((u) => u.id),
    ).toEqual(['COMANDO'])
  })

  it('animates the scenery that plays a loop, and nothing that is already live', () => {
    const { cast } = mission(id)
    expect(cast.scenery.map((e) => e.token)).toEqual(EXPECTED[id]!.scenery)
    const live = new Set([...cast.characters.map((c) => c.token), ...cast.objects.map((o) => o.id)])
    expect(cast.scenery.filter((e) => live.has(e.token))).toEqual([])
  })

  it('starts every character on the navmesh', () => {
    const { sim } = mission(id)
    expect(sim.units.filter((u) => u.sector < 0).map((u) => u.id)).toEqual([])
  })

  it('walks every route to its last point, keeps everyone on the navmesh and the commandos still', () => {
    const { sim, cast, commandos } = mission(id)
    const walkers = routeWalkers(cast.characters)
    expect(walkers.length).toBeGreaterThan(0)
    const left = new Map(walkers.map((c) => [c.token, new Set(c.routes[0]!.points.keys())]))
    const starts = new Map(commandos.map((u) => [u.id, [u.x, u.y]]))
    const offMesh = new Set<string>()
    for (let t = 0; t < 20000 && [...left.values()].some((s) => s.size > 0); t++) {
      sim.step()
      for (const c of walkers) {
        const u = sim.unit(c.token)!
        for (const i of left.get(c.token)!) {
          const [x, y] = c.routes[0]!.points[i]!.position
          if (Math.hypot(x - u.x, y - u.y) < 3) left.get(c.token)!.delete(i)
        }
      }
      for (const u of sim.units) if (u.sector < 0) offMesh.add(u.id)
    }
    const unvisited = [...left]
      .filter(([, s]) => s.size > 0)
      .map(([token, s]) => `${token} ${[...s]}`)
    expect(unvisited).toEqual([])
    expect([...offMesh]).toEqual([])
    expect(commandos.map((u) => [u.id, u.x, u.y])).toEqual(
      commandos.map((u) => [u.id, ...starts.get(u.id)!]),
    )
  }, 20_000)

  it('crouches and stands every commando with the posture verb', () => {
    const { sim, commandos } = mission(id)
    const run = (verb: VerbId) => {
      for (const u of commandos) sim.command({ type: 'verb', unit: u.id, verb })
      for (let t = 0; t < 40; t++) sim.step()
    }
    run('AGACHARSE')
    expect(commandos.map((u) => u.crouched)).toEqual(commandos.map(() => true))
    run('LEVANTARSE')
    expect(commandos.map((u) => u.crouched)).toEqual(commandos.map(() => false))
  })

  it('sends a walking commando, which says MV, moves and stops on the navmesh', () => {
    const { sim, commandos } = mission(id)
    const outcome = commandos.map((u) => {
      const [x0, y0] = [u.x, u.y]
      // The first nearby point it has a way to: the commandos may stand by water or a wall.
      const moved = [
        [60, 0],
        [-60, 0],
        [0, 60],
        [0, -60],
      ].some(([dx, dy]) => {
        sim.command({ type: 'moveTo', unit: u.id, x: x0 + dx!, y: y0 + dy!, run: false })
        for (let t = 0; t < 400 && (u.path.length > 0 || t === 0); t++) sim.step()
        return Math.hypot(u.x - x0, u.y - y0) > 10
      })
      const said = sim.takeSaid().some((s) => s.unit === u.id && s.line === 'MV')
      return { id: u.id, moved, said, stopped: u.path.length === 0, onMesh: u.sector >= 0 }
    })
    expect(outcome).toEqual(
      commandos.map((u) => ({ id: u.id, moved: true, said: true, stopped: true, onMesh: true })),
    )
  })
})

describe('level 2 (MAPA0001)', () => {
  it('waves the flags: BANDERA, 9 frames every 15 ticks, from frame 0', () => {
    const { cast } = mission('0001')
    const anims = load<Record<string, AnmFile>>('0001', 'anims')
    const flag = cast.scenery.find((e) => e.token === 'BANDERA')!
    const frames = [0, 1, 2, 5, 14, 15, 16, 30].map((tick) => sceneryFrame(flag, anims, tick))
    // trunc(tick mod 15 / 15 · 9)
    expect(frames).toEqual([0, 0, 1, 3, 8, 0, 0, 0])
  })

  it('gives the sniper and the sapper their verbs, with what they carry', () => {
    const { commandos } = mission('0001')
    const stack = (token: string) =>
      verbStack([commandos.find((u) => u.id === token)!.kit!]).map(
        (e) => `${e.id}${e.count === null ? '' : ` ${e.count}`}`,
      )
    expect(stack('FRANCOT')).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'MIRILLA 5'])
    expect(stack('ARTIFIC')).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'BOMBATIEMPO 2', 'CEPO 1'])
    // The marine carries the raft: its verb shows from the start, unlike MAPA0000's. The diving
    // suit only shows in shallow water, and it starts on land.
    expect(stack('LANCHERO')).toEqual([
      'AGACHARSE',
      'PISTOLA',
      'MANO',
      'CUCHILLO',
      'ARPON',
      'BALSA',
    ])
  })

  it("draws the sniper's rifle with its own sequences, fires it at the ground and spends a round", () => {
    const { sim, commandos } = mission('0001')
    const u = commandos.find((c) => c.id === 'FRANCOT')!
    sim.command({ type: 'verb', unit: u.id, verb: 'MIRILLA' })
    sim.step()
    expect(u.pose?.name).toBe('DESENFUNDARIFLE')
    expect(u.verb).toMatchObject({ verb: 'MIRILLA', phase: 'hold', weapon: { drawing: 5 } })
    for (let t = 0; t < 6; t++) sim.step()
    expect(u.pose?.name).toBe('APUNTARIFLE')
    const target = { x: u.x + 20, y: u.y, unit: null }
    sim.command({ type: 'verb', unit: u.id, verb: 'MIRILLA', target })
    for (let t = 0; t < 5; t++) sim.step()
    expect(sim.lastShot).toMatchObject({ shooter: 'FRANCOT', outcome: 'miss' })
    expect(u.kit!.ammo.MIRILLA).toBe(4)
  })

  it("the sniper's rifle finds what its actions make a target, and the rest is ground", () => {
    /** Shoots at `id` in a new MAPA0001 from the first place near it with a free line. */
    const shootAt = (id: string, prepare: (w: ReturnType<typeof mission>) => void = () => {}) => {
      const m = mission('0001')
      const { sim } = m
      const u = sim.unit('FRANCOT')!
      sim.command({ type: 'verb', unit: u.id, verb: 'MIRILLA' })
      for (let t = 0; t < 7; t++) sim.step()
      prepare(m)
      const thing = (sim.unit(id) ?? sim.object(id))!
      const target = {
        x: thing.x,
        y: thing.y,
        unit: sim.unit(id) ? id : null,
        object: sim.unit(id) ? null : id,
      }
      const placed = [60, 100, 150, 200, 300, 400].some((d) =>
        Array.from({ length: 24 }, (_, i) => i * 15).some((angle) => {
          u.x = thing.x - d * Math.cos((angle * Math.PI) / 180)
          u.y = thing.y - d * Math.sin((angle * Math.PI) / 180)
          u.sector = locate(sim.mesh, u.x, u.y, thing.z)
          if (u.sector < 0) return false
          u.z = sectorZ(sim.mesh.sectors[u.sector]!, u.x, u.y)
          u.angle = angle
          return sim.weaponBlocked(u.id, target) === null
        }),
      )
      expect({ id, placed }).toEqual({ id, placed: true })
      sim.command({ type: 'verb', unit: u.id, verb: 'MIRILLA', target })
      for (let t = 0; t < 6 && u.kit!.ammo.MIRILLA === 5; t++) sim.step()
      expect({ id, rounds: u.kit!.ammo.MIRILLA }).toEqual({ id, rounds: 4 })
      sim.step()
      return m
    }
    /** An object somebody carries, put down by the sniper's feet. */
    const putDown =
      (id: string) =>
      ({ sim }: ReturnType<typeof mission>) => {
        const { x, y, z, sector } = sim.unit('FRANCOT')!
        Object.assign(sim.object(id)!, { holder: null, shown: true, x, y, z, sector })
      }

    const barrel = shootAt('BARRIL1').sim
    expect(barrel.lastShot).toMatchObject({ target: 'BARRIL1', outcome: 'hit' })
    expect(barrel.object('BARRIL1')!.exploded).toBe(true)
    expect(shootAt('BOMBA1', putDown('BOMBA1')).sim.object('BOMBA1')!.exploded).toBe(true)
    const truck = shootAt('CAMION').sim
    expect(truck.object('CAMION')!.wreck!.left[IMPACT.shot]).toBe(29)
    const gunner = mission('0001').sim.units.find((u) => u.aboard?.craft === 'METR_NORTE')!.id
    expect(shootAt(gunner).sim.unit(gunner)!.death).not.toBeNull()

    const ground = { target: null, outcome: 'miss' }
    for (const id of ['SEGNUELOUNO', 'BALSA', 'CEPO1'])
      expect({ id, ...shootAt(id, putDown(id)).sim.lastShot }).toMatchObject({ id, ...ground })
    expect(shootAt('LANCHA').sim.lastShot).toMatchObject(ground)
    const body = shootAt('BAP2_INICIO_ESTE', ({ sim }) => {
      sim.impact(sim.unit('BAP2_INICIO_ESTE')!, { type: 1, power: 0, from: null })
      for (let t = 0; t < 40; t++) sim.step()
    })
    expect(body.sim.lastShot).toMatchObject(ground)
  })

  it("drops the sapper's time bomb, which explodes 200 ticks later with EXPLOS1", () => {
    const { sim, commandos } = mission('0001')
    const sapper = commandos.find((u) => u.id === 'ARTIFIC')!
    const bomb = sim.object('BOMBA1')!
    expect(bomb).toMatchObject({
      kind: 'bomb',
      delay: 200,
      crater: true,
      macro: 'BOMBARET',
      blast: { radius: 200, power: 250 },
    })
    expect(sapper.bombs?.entries.map((e) => [e.token, e.activable])).toEqual([
      ['BOMBA1', false],
      ['BOMBA2', false],
    ])
    expect(sapper.trap).toEqual({ token: 'CEPO' })
    sim.command({ type: 'verb', unit: 'ARTIFIC', verb: 'BOMBATIEMPO' })
    let ticks = 0
    while (!bomb.shown && ticks++ < 100) sim.step()
    // PONEBOMBA lasts 14 ticks in ARTIFIC.ANM; the sapper turned first.
    expect(ticks).toBeGreaterThanOrEqual(14)
    expect(bomb).toMatchObject({ holder: null, state: 2, ticks: 1 })
    for (let t = 0; t < 199; t++) sim.step()
    expect(bomb.exploded).toBe(true)
    expect(bomb.sequences.EXPLOSION1).toMatchObject({ frames: 14, duration: 20, loop: false })
    expect(sim.craters).toHaveLength(1)
    // The sapper stood by it: the explosion kills him.
    expect(sapper.death?.phase).toBe('dying')
    for (let t = 0; t < 20; t++) sim.step()
    expect(bomb.removed).toBe(true)
  })

  it("drops the sapper's trap and picks it up with the hand", () => {
    const { sim, commandos } = mission('0001')
    const sapper = commandos.find((u) => u.id === 'ARTIFIC')!
    const trap = sim.object('CEPO1')!
    sim.command({ type: 'verb', unit: 'ARTIFIC', verb: 'CEPO' })
    for (let t = 0; t < 30; t++) sim.step()
    expect(trap).toMatchObject({ holder: null, shown: true, state: 3 })
    expect(verbStack([sapper.kit!]).map((e) => e.id)).not.toContain('CEPO')
    sim.command({
      type: 'verb',
      unit: 'ARTIFIC',
      verb: 'MANO',
      target: { x: trap.x, y: trap.y, unit: null, object: trap.id },
    })
    for (let t = 0; t < 30; t++) sim.step()
    expect(trap.holder).toBe('ARTIFIC')
    expect(verbStack([sapper.kit!]).map((e) => e.id)).toContain('CEPO')
  })

  it('starts the five commandos together: each walks to where the next one stood', () => {
    const { sim, commandos } = mission('0001')
    const starts = commandos.map((u) => [u.x, u.y] as const)
    commandos.forEach((u, i) => {
      const [x, y] = starts[(i + 1) % starts.length]!
      sim.command({ type: 'moveTo', unit: u.id, x, y, run: true })
    })
    for (let t = 0; t < 200; t++) sim.step()
    // Each gets there, and comes to rest a little on (its simulator). One that already stands is
    // pushed out of the way of another that runs by, and steps aside across its way (the
    // contacts' pass, SimPeaton method 22): the artificer and the sniper end further off.
    const off = commandos.map((u, i) => {
      const [x, y] = starts[(i + 1) % starts.length]!
      return Math.hypot(u.x - x, u.y - y)
    })
    expect(commandos.map((u) => u.path.length)).toEqual([0, 0, 0, 0, 0])
    expect(commandos.map((u) => u.sim.vx ** 2 + u.sim.vy ** 2)).toEqual([0, 0, 0, 0, 0])
    expect(off.filter((d) => d < 4)).toHaveLength(3)
    expect(Math.max(...off)).toBeLessThan(20)
    // None stands on another: those that stand are pushed out of each other's circle.
    for (let i = 0; i < commandos.length; i++)
      for (let j = i + 1; j < commandos.length; j++) {
        const [a, b] = [commandos[i]!, commandos[j]!]
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.radius + b.radius - 0.1)
      }
  })

  it('brings the commandos ordered to the same point apart once they stand (phase 0x10)', () => {
    const { sim, commandos } = mission('0001')
    const [x, y] = [commandos[0]!.x, commandos[0]!.y]
    for (const u of commandos) sim.command({ type: 'moveTo', unit: u.id, x, y, run: false })
    for (let t = 0; t < 400; t++) sim.step()
    for (let i = 0; i < commandos.length; i++)
      for (let j = i + 1; j < commandos.length; j++) {
        const [a, b] = [commandos[i]!, commandos[j]!]
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.radius + b.radius - 0.1)
      }
  })
})

describe('the patrol boat of level 2 (LANCHA)', () => {
  /**
   * `ticks` ticks of the mission: each MSGA_MOTOR_PUNTOALCANZADO the boat sends (the point's index
   * in its route and the tick), when it first moves, its fastest step and sharpest turn, the
   * first heads of its cone, and whether it ever gave up or left the navmesh.
   */
  function sail(ticks: number) {
    const { sim, cast } = mission('0001')
    const boat = sim.unit('LANCHA')!
    const route = cast.characters.find((c) => c.token === 'LANCHA')!.routes[0]!
    const reached: [number, number][] = []
    let last: readonly number[] | null = null
    let firstMove = -1
    let fastest = 0
    let sharpest = 0
    let gaveUp = false
    let offMesh = false
    const heads: number[] = []
    /** The ticks its motor sounds on. */
    const sounding: number[] = []
    for (let t = 1; t <= ticks; t++) {
      const angle = boat.angle
      sim.step()
      const r = boat.vehicle!.reached
      if (r && r !== last) {
        reached.push([
          route.points.findIndex((p) => p.position[0] === r[0] && p.position[1] === r[1]),
          t,
        ])
      }
      last = r
      if (firstMove < 0 && boat.stepDistance > 0) firstMove = t
      fastest = Math.max(fastest, boat.stepDistance)
      sharpest = Math.max(sharpest, Math.abs(wrap180(boat.angle - angle)))
      gaveUp ||= boat.vehicle!.gaveUp || boat.vehicle!.unreachable !== null
      offMesh ||= boat.sector < 0
      if (t <= 3) heads.push(boat.vision!.head)
      if (boat.sound) sounding.push(t)
    }
    return {
      sim,
      boat,
      route,
      reached,
      firstMove,
      fastest,
      sharpest,
      gaveUp,
      offMesh,
      heads,
      sounding,
    }
  }
  const wrap180 = (deg: number) => deg - 360 * Math.floor(deg / 360 + 0.5)

  it('is a vehicle drawn live, on deep water, with its motor and vision', () => {
    const { cast } = mission('0001')
    expect(cast.characters.filter(isVehicle).map((c) => c.token)).toEqual(['LANCHA'])
    const { sim } = mission('0001')
    const boat = sim.unit('LANCHA')!
    expect(boat).toMatchObject({ x: 1340, y: 2599, angle: 235, sequence: 'LANCHA' })
    expect(boat.vehicle).toMatchObject({ kind: 'boat', maxSpeed: 4, sound: 'CAMN' })
    expect(boat.vehicle!.radius).toBeCloseTo(Math.hypot(240, 40), 4)
    expect(boat.vision).toMatchObject({ range: 600, aperture: 70, eyes: 4 })
  })

  it('sounds its motor (CAMN) while it sails, not while it waits', () => {
    const { sounding } = sail(4500)
    const spans: [number, number][] = []
    for (const t of sounding) {
      const last = spans[spans.length - 1]
      if (last && last[1] === t - 1) last[1] = t
      else spans.push([t, t])
    }
    // On the first tick it reaches point 0, in the organ's silent ticks (volume 0); then up the
    // river to point 7 (2070) and eight ticks of fading; the wait; down and back to point 0 (4331).
    expect(spans).toEqual([
      [1, 1],
      [1203, 2078],
      [3272, 4339],
    ])
    // 4500 ticks of the whole level: more than the default 5 s on a loaded run.
  }, 20_000)

  it('leaves its wake (AcPSTail) behind it on deep water while it sails, none while it waits', () => {
    const { sim } = mission('0001')
    const boat = sim.unit('LANCHA')!
    expect(boat.wake).toMatchObject({ count: 800, life: 50 })
    const alive: number[] = []
    /** How far ahead of the boat, along its course on the screen, a dot gets. */
    let ahead = -Infinity
    for (let t = 1; t <= 1500; t++) {
      sim.step()
      const [ex, ey] = worldToScreen(boat.x, boat.y, boat.z)
      const [px, py] = worldToScreen(boat.prevX, boat.prevY, boat.prevZ)
      const course = Math.hypot(ex - px, ey - py)
      let n = 0
      forEachWakeDot(boat.wake!, (x, y) => {
        n++
        if (course > 0)
          ahead = Math.max(ahead, ((x - ex) * (ex - px) + (y - ey) * (ey - py)) / course)
      })
      alive.push(n)
    }
    // It moves on tick 1203; the update sees it on the next one, and 5 come out a tick.
    expect(alive.findIndex((n) => n > 0) + 1).toBe(1204)
    expect(alive[1203]).toBe(5)
    expect(Math.max(...alive)).toBe(250)
    // Behind it.
    expect(ahead).toBeLessThan(0)
  })

  it('waits 1200 ticks at its first point, sails upriver and back, and goes round again', () => {
    const { route, reached, firstMove, fastest, sharpest, gaveUp, offMesh, heads } = sail(4500)
    // MSGA_MOTOR_PUNTOALCANZADO for each point, in order, and the tick it came: up the river to
    // point 7, a wait there, and down again, its hull against the banks; then point 0 again.
    expect(route.points).toHaveLength(13)
    expect(reached).toEqual([
      [0, 1],
      [1, 1348],
      [2, 1711],
      [3, 1814],
      [4, 1865],
      [5, 1916],
      [6, 2041],
      [7, 2070],
      [8, 3338],
      [9, 3387],
      [10, 3733],
      [11, 4009],
      [12, 4168],
      [0, 4331],
    ])
    expect([gaveUp, offMesh]).toEqual([false, false])
    expect(firstMove).toBe(1203)
    // Nine tenths of the last step and a tenth of the new one: it gets to VELMAX, no faster.
    expect(fastest).toBeCloseTo(4, 9)
    expect(sharpest).toBeLessThan(1.9)
    // acLVigilar: the cone goes round, 15° a tick.
    expect(heads).toEqual([15, 30, 45])
  }, 20_000)

  /** Puts the green beret at (x, y), on the sector there, with no walk. */
  function placeBeret(sim: ReturnType<typeof mission>['sim'], x: number, y: number): Unit {
    const beret = sim.unit('COMANDO')!
    beret.x = beret.prevX = x
    beret.y = beret.prevY = y
    beret.sector = locate(sim.mesh, x, y)
    beret.path = []
    return beret
  }

  it('has its turret (acTorreta, TLANC) and its crew (acclancha)', () => {
    const { sim } = mission('0001')
    const boat = sim.unit('LANCHA')!
    expect(boat.turret).toMatchObject({
      anim: 'TLANC',
      position: [0, 0, 12],
      left: 360,
      right: 0,
      cannon: false,
      arc: 15,
      rounds: 10,
      reload: 5,
      sound: 'METL',
      angle: 235,
      sequence: 'REPOSO',
    })
    expect(boat.crew).toMatchObject({ state: 0, charisma: 400, target: null, paused: false })
  })

  it('waiting at its first point: turns its turret to a commando it sees and shoots him dead', () => {
    const { sim } = mission('0001')
    const boat = sim.unit('LANCHA')!
    const beret = placeBeret(sim, boat.x + 150, boat.y)
    const turret = boat.turret!
    const facings: number[] = []
    const flashes = new Set<string>()
    let seen = -1
    let fired = -1
    let sound = false
    for (let t = 1; t <= 120 && !beret.death; t++) {
      sim.step()
      if (seen < 0 && boat.crew!.target === 'COMANDO') seen = t
      if (fired < 0 && turret.burst) fired = t
      if (seen > 0 && fired < 0) facings.push(turret.angle)
      sound ||= boat.gunSound?.effect === 'METL'
      for (const f of sim.flashes) if (f.shooter === boat.id) flashes.add(f.sequence)
    }
    expect(seen).toBeGreaterThan(0)
    // It aims at the top of him (FUN_004f7d30) and its vision follows him.
    expect(boat.crew!.aim[2]).toBe(beret.z + beret.height)
    // 5° a tick the short way round, from 235° to 360°, and the burst facing him.
    expect(facings.slice(1, 4)).toEqual([240, 245, 250])
    expect(fired - seen).toBe(26)
    expect(turret.angle).toBe(0)
    expect(sound).toBe(true)
    expect(flashes).toEqual(new Set(['DISPAROVEHICULOS']))
    expect(beret.death).not.toBeNull()
    // Dead, he is no target: the crew is calm again and the turret rests as it was turned.
    for (let t = 0; t < 20; t++) sim.step()
    expect(boat.crew).toMatchObject({ state: 0, target: null, paused: false })
    expect(turret.state).toBe(0)
    expect(boat.gunSound).toBeNull()
  })

  it('under way: stops its motor and pauses its patrol while it shoots, then goes on', () => {
    const { sim } = mission('0001')
    const boat = sim.unit('LANCHA')!
    while (boat.stepDistance < 3) sim.step()
    const a = (boat.angle * Math.PI) / 180
    const beret = placeBeret(
      sim,
      Math.round(boat.x + 200 * Math.cos(a)),
      Math.round(boat.y + 200 * Math.sin(a)),
    )
    let paused = false
    for (let t = 0; t < 60 && !paused; t++) {
      sim.step()
      paused = boat.crew!.paused
    }
    expect(paused).toBe(true)
    expect(boat.vehicle!.hasGoal).toBe(false)
    for (let t = 0; t < 60 && !beret.death; t++) sim.step()
    expect(beret.death).not.toBeNull()
    expect(boat.stepDistance).toBeLessThan(1)
    for (let t = 0; t < 30; t++) sim.step()
    expect(boat.crew!.paused).toBe(false)
    expect(boat.vehicle!.hasGoal).toBe(true)
    expect(boat.stepDistance).toBeGreaterThan(2)
  }, 20_000)
})

describe('the raft of level 1 (BALSA)', () => {
  /** Steps until `done`, at most `max` ticks; returns how many it took. */
  function until(sim: ReturnType<typeof mission>['sim'], done: () => boolean, max = 2000) {
    let ticks = 0
    while (!done() && ticks < max) {
      sim.step()
      ticks++
    }
    return ticks
  }

  it('is a vehicle with three seats, MotorBalsa and its wake, not a character', () => {
    const { sim, cast } = mission('0000')
    expect(cast.characters.filter(isVehicle)).toEqual([])
    const raft = sim.object('BALSA')!
    expect(raft.craft).toMatchObject({ type: 8, normalSpeed: 5, fastSpeed: 10, canShoot: true })
    expect(raft.craft!.runsOver).toBe(false)
    expect(raft.craft!.seats.map((s) => [s.entry, s.angle, s.exitAngle])).toEqual([
      [[15, 0, 0], 180, 30],
      [[-15, 6, 0], 0, -60],
      [[-15, -6, 0], 0, 130],
    ])
    expect(raft.craft!.motor).toMatchObject({
      kind: 'raft',
      maxSpeed: 4,
      radius: 30,
      sound: 'REMA',
    })
    expect(raft.wake).not.toBeNull()
  })

  it('reads who drives what: the marine the raft, the driver the land, the green beret nothing', () => {
    const { sim } = mission('0000')
    expect(sim.unit('LANCHERO')!.rider).toEqual({ skills: 8 })
    expect(sim.unit('CONDUC')!.rider).toEqual({ skills: 1 | 0x10 })
    expect(sim.unit('COMANDO')!.rider).toEqual({ skills: 0 })
    expect(sim.unit('LANCHERO')!.masks.use & 0xc).toBe(0xc)
  })

  it('takes the marine in at the helm, rows him away from the shore and back, and lets him out', () => {
    const { sim } = mission('0000')
    // Nobody fires at him on his way (the soldiers see him).
    for (const u of sim.units) if (!u.kit) u.gun = null
    const marine = sim.unit('LANCHERO')!
    const raft = sim.object('BALSA')!
    expect(sim.canUse('LANCHERO', 'BALSA')).toBe(true)
    sim.command({ type: 'use', unit: 'LANCHERO', object: 'BALSA' })
    until(sim, () => marine.aboard !== null)
    expect(marine.aboard).toEqual({ craft: 'BALSA', seat: 0, pilot: true })
    expect(verbStack([marine.kit!]).map((e) => e.id)).toEqual(['BARCA', 'TRAJEBUZO'])
    const [x0, y0] = [raft.x, raft.y]
    // Out into the river: the middle of the first sector of water, going from water to water, at
    // least 150 away.
    const centre = (i: number) => {
      const pts = sim.mesh.sectors[i]!.points
      return [
        pts.reduce((t, p) => t + p[0], 0) / pts.length,
        pts.reduce((t, p) => t + p[1], 0) / pts.length,
      ] as const
    }
    const seen = new Set([raft.sector])
    const queue = [raft.sector]
    let away: readonly [number, number] | null = null
    while (queue.length > 0 && !away) {
      for (const p of sim.mesh.sectors[queue.shift()!]!.portals) {
        if (seen.has(p.to) || !sim.mesh.sectors[p.to]!.water) continue
        seen.add(p.to)
        queue.push(p.to)
        const c = centre(p.to)
        if (Math.hypot(c[0] - x0, c[1] - y0) >= 150) away = c
      }
    }
    sim.command({ type: 'moveTo', unit: 'LANCHERO', x: away![0], y: away![1], run: false })
    sim.step()
    until(sim, () => raft.craft!.order === null || raft.craft!.vehicle.gaveUp)
    expect(Math.hypot(raft.x - x0, raft.y - y0)).toBeGreaterThan(30)
    expect(sim.mesh.sectors[raft.sector]!.water).toBe(true)
    sim.command({ type: 'moveTo', unit: 'LANCHERO', x: x0, y: y0, run: false })
    sim.step()
    until(sim, () => raft.craft!.order === null || raft.craft!.vehicle.gaveUp)
    sim.command({ type: 'verb', unit: 'LANCHERO', verb: 'BARCA' })
    until(sim, () => marine.aboard === null || marine.verb?.phase === 'end')
    expect(marine.aboard).toBeNull()
    expect(sim.mesh.sectors[marine.sector]!.walkable).toBe(true)
  }, 20_000)

  /** The marine in the raft, rowed out into the river, and out of it again diving. */
  function diverBesideRaft() {
    const { sim } = mission('0000')
    for (const u of sim.units) if (!u.kit) u.gun = null
    const marine = sim.unit('LANCHERO')!
    const raft = sim.object('BALSA')!
    sim.command({ type: 'use', unit: 'LANCHERO', object: 'BALSA' })
    until(sim, () => marine.aboard !== null)
    const [x0, y0] = [raft.x, raft.y]
    const seen = new Set([raft.sector])
    const queue = [raft.sector]
    let away: readonly [number, number] | null = null
    while (queue.length > 0 && !away) {
      for (const p of sim.mesh.sectors[queue.shift()!]!.portals) {
        const s = sim.mesh.sectors[p.to]!
        if (seen.has(p.to) || !s.water) continue
        seen.add(p.to)
        queue.push(p.to)
        const c = [
          s.points.reduce((t, q) => t + q[0], 0) / s.points.length,
          s.points.reduce((t, q) => t + q[1], 0) / s.points.length,
        ] as const
        if (Math.hypot(c[0] - x0, c[1] - y0) >= 150) away = c
      }
    }
    sim.command({ type: 'moveTo', unit: 'LANCHERO', x: away![0], y: away![1], run: false })
    sim.step()
    until(sim, () => raft.craft!.order === null || raft.craft!.vehicle.gaveUp)
    sim.command({ type: 'verb', unit: 'LANCHERO', verb: 'TRAJEBUZO' })
    until(sim, () => marine.aboard === null)
    expect(marine.diving).toBe(true)
    sim.takeSaid()
    return { sim, marine, raft }
  }

  it('takes the marine in from the water, diving, at the helm (AuBucear on ACZODIAC)', () => {
    const { sim, marine, raft } = diverBesideRaft()
    const [x0, y0] = [marine.x, marine.y]
    expect(Math.hypot(raft.x - x0, raft.y - y0)).toBeGreaterThan(marine.radius + 30)
    // The tap on the raft is AuBucear's: not a point, the way into it, marked with the hand.
    expect(sim.canUse('LANCHERO', 'BALSA')).toBe(true)
    sim.command({ type: 'use', unit: 'LANCHERO', object: 'BALSA' })
    sim.step()
    expect(sim.usingElement('LANCHERO')).toBe('BALSA')
    expect(marine.diving).toBe(true)
    expect(sim.takeSaid()).toEqual([{ unit: 'LANCHERO', line: 'MV' }])
    until(sim, () => marine.aboard !== null, 200)
    expect(marine.aboard).toEqual({ craft: 'BALSA', seat: 0, pilot: true })
    expect(marine.diving).toBe(false)
    expect(marine.sound).toBeNull()
    expect(marine.kit!.running).toBeNull()
    expect(sim.usingElement('LANCHERO')).toBeNull()
    expect(sim.takeSaid()).toEqual([{ unit: 'LANCHERO', line: 'NM' }])
    expect(verbStack([marine.kit!]).map((e) => e.id)).toEqual(['BARCA', 'TRAJEBUZO'])
  })

  it('forgets the raft with a tap on the water, and stays diving', () => {
    const { sim, marine, raft } = diverBesideRaft()
    sim.command({ type: 'use', unit: 'LANCHERO', object: 'BALSA' })
    sim.step()
    const away = [2 * marine.x - raft.x, 2 * marine.y - raft.y] as const
    sim.command({ type: 'moveTo', unit: 'LANCHERO', x: away[0], y: away[1], run: false })
    sim.step()
    expect(sim.usingElement('LANCHERO')).toBeNull()
    until(sim, () => marine.path.length === 0, 200)
    expect(marine.aboard).toBeNull()
    expect(marine.diving).toBe(true)
  })
})

describe('the trucks (CAMION)', () => {
  function until(sim: ReturnType<typeof mission>['sim'], done: () => boolean, max = 4000) {
    let ticks = 0
    while (!done() && ticks < max) {
      sim.step()
      ticks++
    }
    return ticks
  }

  it('level 1: a closed vehicle with MotorAuto, its hull and the engine sound', () => {
    const { sim } = mission('0000')
    const truck = sim.object('CAMION')!
    expect(truck.kind).toBe('vehicle')
    expect(truck.craft).toMatchObject({ type: 1, open: false })
    expect(truck.craft!.motor).toMatchObject({
      kind: 'car',
      maxSpeed: 5,
      sound: 'CAMN',
      reverseAngle: 110,
    })
    expect(truck.craft!.motor.hull).toEqual([
      [70, 30],
      [-90, 30],
      [-90, -30],
      [70, -30],
    ])
  })

  it.each([
    ['0000', 'CAMION_V'],
    ['0001', 'CAMION'],
  ])('mission %s: blows up as its %s.MAC says (acExplotaVeh); the patrol boat does not', (id) => {
    const { sim } = mission(id)
    const wreck = sim.object('CAMION')!.wreck!
    expect(wreck).toMatchObject({
      blast: { type: 0x10, radius: 200, power: 180 },
      burnTime: 200,
      burst: 'XPLO',
      loop: 'YAMA',
      wreckSequence: 'EXPLOTADO',
      flameAnim: 'GRNDEXPL',
      flameSequence: 'EXPL_SOLIDA2',
    })
    // DISPARO 30, BOMBA, EXPLOSIONMENOR, ATROPELLO and PEPINAZOTANQUE 1; the rest, never.
    expect(wreck.counts.slice(0, 4)).toEqual([30, 1, 1, 1])
    expect(wreck.counts[IMPACT.tankShell]).toBe(1)
    expect(wreck.counts.filter((n) => n > 0)).toHaveLength(5)
    const truck = sim.object('CAMION')!
    expect(truck.sequences.EXPLOTADO).toBeDefined()
    expect(truck.sequences.EXPL_SOLIDA2).toMatchObject({ frames: 11, duration: 11 })
    expect(sim.objects.filter((o) => o.wreck).map((o) => o.id)).toEqual(['CAMION'])
  })

  it.each(['0000', '0001'])('mission %s: it runs over, with .FUERZA 150', (id) => {
    const { sim } = mission(id)
    expect(sim.object('CAMION')!.craft).toMatchObject({
      normalSpeed: 5,
      fastSpeed: 10,
      runsOver: true,
      force: 150,
    })
  })

  it('level 1: the driver gets in at the wheel, drives it, and CAMION gets him out on foot', () => {
    const { sim } = mission('0000')
    for (const u of sim.units) if (!u.kit) u.gun = null
    const driver = sim.unit('CONDUC')!
    const truck = sim.object('CAMION')!
    expect(sim.canUse('CONDUC', 'CAMION')).toBe(true)
    sim.command({ type: 'use', unit: 'CONDUC', object: 'CAMION' })
    until(sim, () => driver.aboard !== null)
    expect(driver.aboard).toEqual({ craft: 'CAMION', seat: 0, pilot: true })
    expect(driver.unlisted).toBe(true)
    expect(verbStack([driver.kit!]).map((e) => e.id)).toEqual(['CAMION'])
    const [x0, y0] = [truck.x, truck.y]
    // North-west, ahead of it: open ground.
    sim.command({ type: 'moveTo', unit: 'CONDUC', x: 800, y: 2800, run: false })
    sim.step()
    until(sim, () => truck.craft!.order === null || truck.craft!.vehicle.gaveUp)
    expect(Math.hypot(truck.x - x0, truck.y - y0)).toBeGreaterThan(200)
    expect(Math.hypot(truck.x - 800, truck.y - 2800)).toBeLessThan(15)
    sim.command({ type: 'verb', unit: 'CONDUC', verb: 'CAMION' })
    until(sim, () => driver.aboard === null || driver.verb?.phase === 'end')
    expect(driver.aboard).toBeNull()
    expect(driver.unlisted).toBe(false)
    expect(sim.mesh.sectors[driver.sector]!.walkable).toBe(true)
  })

  it('level 2: COND_CAMION drives it in, parks, gets out and goes into the bunker', () => {
    const { sim } = mission('0001')
    const driver = sim.unit('COND_CAMION')!
    const truck = sim.object('CAMION')!
    expect(driver.aboard).toMatchObject({ craft: 'CAMION', pilot: true })
    const [x0, y0] = [truck.x, truck.y]
    until(sim, () => driver.house !== null)
    expect(Math.hypot(truck.x - x0, truck.y - y0)).toBeGreaterThan(500)
    // Parked by its point of the route (730, 900), empty.
    expect(Math.hypot(truck.x - 730, truck.y - 900)).toBeLessThan(15)
    expect(truck.craft!.pilot).toBeNull()
    expect(driver.aboard).toBeNull()
    expect(driver.house).toBe('BUNKER')
  })
})

describe('the barrels', () => {
  /** Shoots a barrel and lets 400 ticks go by: what is in ruins, what exploded, what was swapped. */
  function shot(id: string, barrel: string) {
    const { sim } = mission(id)
    impactBarrel(sim.object(barrel)!, IMPACT.shot)
    for (let t = 0; t < 400; t++) sim.step()
    return {
      ruins: sim.destructibles.filter((d) => d.state === RUIN.ruined).map((d) => d.id),
      exploded: sim.objects.filter((o) => o.exploded).map((o) => o.id),
      swapped: sim.tileSwaps.map((s) => s.poly),
    }
  }

  it('level 1: BARRIL1 burns down the house next to it, CASA02 (both its parts)', () => {
    expect(shot('0000', 'BARRIL1')).toEqual({
      ruins: ['CASA02A'],
      exploded: ['BARRIL1'],
      swapped: ['CASA02A', 'CASA02B'],
    })
  })

  it('level 2: the four barrels by CASA04 blow up together, and burn it and the tree ARBOL05', () => {
    expect(shot('0001', 'BARRIL1')).toEqual({
      ruins: ['ARBOL05', 'CASA04'],
      exploded: ['BARRIL1', 'BARRIL2', 'BARRIL3', 'BARRIL4'],
      swapped: ['ARBOL05', 'ARBOL05S', 'CASA04'],
    })
  })
})

describe('the houses (acCasa) and the ones they fall with (acCasaLogica)', () => {
  const falls = (id: string) =>
    Object.fromEntries(mission(id).cast.houses.map((h) => [h.id, h.falls ?? null]))

  it('level 1: each ALBERGUE falls with part A of its house', () => {
    expect(falls('0000')).toEqual({
      ALBERGUE01: 'CASA01A',
      ALBERGUE02: 'CASA02A',
      ALBERGUE03: 'CASA03A',
    })
  })

  it('level 2: the prison twice with CARCEL01; the BUNKER and CARCEL_INT, with nothing', () => {
    expect(falls('0001')).toEqual({
      ALBERGUE_CASETA: 'CASETA',
      BUNKER: null,
      CARCEL_INT: null,
      CARCEL_EXT: 'CARCEL01',
      CASA_CARCEL: 'CARCEL01',
      ALBERGUE06: 'CASA06A',
      ALBERGUE04: 'CASA04',
      ALBERGUE03: 'CASA03',
      ALBERGUE01: 'CASA01',
    })
  })

  it.each(['0000', '0001'])('mission %s: every house it falls with can be destroyed', (id) => {
    const { cast, sim } = mission(id)
    const ruins = new Set(sim.destructibles.map((d) => d.id))
    const named = cast.houses.flatMap((h) => (h.falls ? [h.falls] : []))
    expect(named.length).toBeGreaterThan(0)
    expect(named.filter((name) => !ruins.has(name))).toEqual([])
  })
})

describe('the machine-gun nests (NIDOMET)', () => {
  /** Puts a character at (x, y), on the sector there, with no walk. */
  function place(sim: ReturnType<typeof mission>['sim'], u: Unit, x: number, y: number) {
    u.x = u.prevX = x
    u.y = u.prevY = y
    u.sector = locate(sim.mesh, x, y)
    u.path = []
  }

  /** Only the gunner sees: a patrol that attacks makes the commando hostile, and the nest fires. */
  function onlyTheGunnerSees(sim: ReturnType<typeof mission>['sim']) {
    for (const u of sim.units) if (!u.gunner) u.vision = null
  }

  it('level 1: AMETRALLADORA2 is a nest of ARMA_ESTATICA with its German gunner at it', () => {
    const { sim } = mission('0000')
    const nest = sim.object('AMETRALLADORA2')!
    const gunner = sim.unit('ART_AMETRALLADORA')!
    expect(nest.kind).toBe('nest')
    expect(nest.nest).toMatchObject({ reload: 10, burst: 10, range: 600, turn: 180, rest: -60 })
    expect(nest.craft).toMatchObject({ type: 0x10, open: true, occupants: ['ART_AMETRALLADORA'] })
    expect(nest.craft!.side).toBe(1)
    expect(gunner.aboard).toEqual({ craft: 'AMETRALLADORA2', seat: 0, pilot: true })
    expect(gunner.gunner).toMatchObject({ range: 180, charisma: 300 })
    expect(gunner.vision?.range).toBe(640)
    sim.step()
    expect(gunner.pose?.name).toBe('CANONERO')
    // Taken: nobody gets in.
    expect(sim.canUse('CONDUC', 'AMETRALLADORA2')).toBe(false)
  })

  it('level 2: METR_NORTE and METR_ESTE turn 60° to each side, their gunners too', () => {
    const { sim } = mission('0001')
    for (const id of ['METR_NORTE', 'METR_ESTE']) {
      const nest = sim.object(id)!
      expect(nest.nest?.turn).toBe(60)
      expect(nest.craft?.occupants).toEqual([`ART_${id}`])
      expect(sim.unit(`ART_${id}`)!.gunner?.range).toBe(60)
    }
  })

  it('level 1: fires a burst at a commando that moves in front of it, and cries out', () => {
    const { sim } = mission('0000')
    onlyTheGunnerSees(sim)
    const nest = sim.object('AMETRALLADORA2')!
    const beret = sim.unit('COMANDO')!
    place(sim, beret, 205, 380)
    const gunner = sim.unit('ART_AMETRALLADORA')!
    const heard: string[] = []
    // Seen standing still (when its sweep comes by): ¡alto!, but no burst.
    for (let t = 0; t < 200 && gunner.gunner!.target === null; t++) {
      sim.step()
      heard.push(...sim.takeSounds().map((p) => p.effect))
    }
    expect(nest.nest!.state).toBe(0)
    sim.command({ type: 'moveTo', unit: 'COMANDO', x: 260, y: 420, run: false })
    let sound = false
    let turned = false
    const flashes = new Set<string>()
    for (let t = 0; t < 200 && !beret.death; t++) {
      sim.step()
      heard.push(...sim.takeSounds().map((p) => p.effect))
      sound ||= nest.sound?.effect === 'MET1'
      for (const f of sim.flashes) if (f.shooter === nest.id) flashes.add(f.sequence)
      turned ||= Math.abs(nest.angle - 300) > 5
    }
    expect(heard[0]).toBe('ALTO')
    expect(turned).toBe(true)
    expect(sound).toBe(true)
    expect(flashes).toContain('RAFAGANIDO')
    expect(beret.death).not.toBeNull()
    // The body: ¡un muerto!, and the alarm 20 ticks later.
    for (let t = 0; t < 60; t++) {
      sim.step()
      heard.push(...sim.takeSounds().map((p) => p.effect))
    }
    expect(heard).toContain('VMUE')
    expect(heard.indexOf('ALRM')).toBeGreaterThan(heard.indexOf('VMUE'))
  })

  it('level 1: aims at a commando that stands still, but does not fire', () => {
    const { sim } = mission('0000')
    onlyTheGunnerSees(sim)
    const nest = sim.object('AMETRALLADORA2')!
    const beret = sim.unit('COMANDO')!
    place(sim, beret, 230, 440)
    for (let t = 0; t < 150; t++) sim.step()
    expect(sim.unit('ART_AMETRALLADORA')!.gunner!.target).toBe('COMANDO')
    expect(nest.nest!.state).toBe(0)
    expect(beret.energy!.current).toBe(beret.energy!.max)
  })

  it('level 1: fires at a commando that stands still once PATR_NORTE has made him hostile', () => {
    const { sim } = mission('0000')
    for (const u of sim.units) if (u.gun && !u.gunner) u.gun = null
    const beret = sim.unit('COMANDO')!
    place(sim, beret, 230, 440)
    let hostile = -1
    let fired = -1
    for (let t = 0; t < 200 && !beret.death; t++) {
      sim.step()
      if (hostile < 0 && beret.custody.owner === 'PATR_NORTE#0') hostile = t
      if (fired < 0 && sim.object('AMETRALLADORA2')!.nest!.state !== 0) fired = t
    }
    expect(hostile).toBeGreaterThan(0)
    expect(fired).toBeGreaterThanOrEqual(hostile)
    expect(beret.death).not.toBeNull()
  })

  it('level 1: a tap reaches the gunner at the nest: the knife from behind, or the pistol', () => {
    const knifed = mission('0000').sim
    const gunner = knifed.unit('ART_AMETRALLADORA')!
    // PATR_NORTE sees him too, and fires.
    knifed.unit('COMANDO')!.energy!.current = 1e6
    place(knifed, knifed.unit('COMANDO')!, 40, 660)
    knifed.command({
      type: 'verb',
      unit: 'COMANDO',
      verb: 'CUCHILLO',
      target: { x: gunner.x, y: gunner.y, unit: gunner.id, object: null },
    })
    for (let t = 0; t < 200 && !gunner.death; t++) knifed.step()
    expect(gunner.death).not.toBeNull()
    expect(knifed.unit('COMANDO')!.death).toBeNull()
    for (let t = 0; t < 30; t++) knifed.step()
    expect(gunner.aboard).toBeNull()
    expect(knifed.object('AMETRALLADORA2')!.craft!.occupants).toEqual([null])

    const shot = mission('0000').sim
    const target = shot.unit('ART_AMETRALLADORA')!
    shot.unit('COMANDO')!.energy!.current = 1e6
    place(shot, shot.unit('COMANDO')!, 40, 660)
    shot.command({ type: 'verb', unit: 'COMANDO', verb: 'PISTOLA' })
    for (let t = 0; t < 5; t++) shot.step()
    for (let i = 0; i < 10 && !target.death; i++) {
      shot.command({
        type: 'verb',
        unit: 'COMANDO',
        verb: 'PISTOLA',
        target: { x: target.x, y: target.y, unit: target.id, object: null },
      })
      for (let t = 0; t < 20; t++) shot.step()
    }
    expect(target.death).not.toBeNull()
  })

  it('level 1: with its gunner dead, only the driver gets in; each tap a burst, NIDO out', () => {
    const { sim } = mission('0000')
    const nest = sim.object('AMETRALLADORA2')!
    const gunner = sim.unit('ART_AMETRALLADORA')!
    const driver = sim.unit('CONDUC')!
    // MSGA_IMPACTO on the nest goes to its gunner.
    sim.impact(gunner, { type: 0, power: 500, from: 'COMANDO' })
    for (let t = 0; t < 30; t++) sim.step()
    expect(gunner.death?.phase).toBe('body')
    expect(gunner.aboard).toBeNull()
    expect(nest.craft!.occupants).toEqual([null])
    expect(nest.craft!.side).toBe(0)
    expect(sim.canUse('CONDUC', 'AMETRALLADORA2')).toBe(true)
    expect(sim.canUse('COMANDO', 'AMETRALLADORA2')).toBe(false)
    expect(sim.canUse('LANCHERO', 'AMETRALLADORA2')).toBe(false)
    // PATR_NORTE sees him too, and fires.
    driver.energy!.current = 1e6
    place(sim, driver, 140, 640)
    sim.command({ type: 'use', unit: 'CONDUC', object: 'AMETRALLADORA2' })
    for (let t = 0; t < 200 && !driver.aboard; t++) sim.step()
    expect(driver.aboard).toEqual({ craft: 'AMETRALLADORA2', seat: 0, pilot: true })
    expect(driver.unlisted).toBe(false)
    expect(nest.craft!.side).toBe(2)
    expect(verbStack([driver.kit!]).map((e) => e.id)).toEqual(['NIDO'])
    // The nearest soldier of PATR_NORTE, about 390 away: in the bullets' 400.
    const [soldier] = [sim.unit('PATR_NORTE#1')!, sim.unit('PATR_NORTE#2')!].sort(
      (a, b) => Math.hypot(a.x - nest.x, a.y - nest.y) - Math.hypot(b.x - nest.x, b.y - nest.y),
    ) as [Unit, Unit]
    const poses = new Set<string>()
    // He does not stand still: his patrol goes for the driver.
    for (let burst = 0; burst < 10 && !soldier.death; burst++) {
      sim.command({ type: 'moveTo', unit: 'CONDUC', x: soldier.x, y: soldier.y, run: false })
      for (let t = 0; t < 15; t++) {
        sim.step()
        poses.add(driver.pose?.name ?? '')
      }
    }
    expect(poses).toContain('CANONERODISPARA')
    expect(soldier.death).not.toBeNull()
    // The last burst ends.
    for (let t = 0; t < 15; t++) sim.step()
    expect(nest.nest!.state).toBe(0)
    sim.command({ type: 'verb', unit: 'CONDUC', verb: 'NIDO' })
    for (let t = 0; t < 10; t++) sim.step()
    expect(driver.aboard).toBeNull()
    expect(nest.craft!.side).toBe(0)
    expect(sim.mesh.sectors[driver.sector]!.walkable).toBe(true)
  })
})

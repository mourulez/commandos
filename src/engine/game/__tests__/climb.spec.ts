// Climbing the walls of both missions (docs/motor/escalar.md): the faces a tap finds, who can
// climb them, and the climbs up and down, as the game session simulates them (no Pixi).

import { describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { climbableEdges, wallFaces, type ClimbPhase } from '@/sim/climb'
import type { Unit, World } from '@/sim/world'
import { worldToScreen } from '../../map/projection'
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
  })
  // Nobody sees or shoots the climber: only the climb is under test.
  for (const u of world.sim.units) {
    u.vision = null
    u.gun = null
  }
  return world
}

/** Puts the unit at (x, y) on the ground, as if it had walked there. */
function place(u: Unit, x: number, y: number, sector: number): void {
  Object.assign(u, { x, y, z: 0, prevX: x, prevY: y, prevZ: 0, sector })
}

/** Steps until the climb is over; returns the motor's phases in the order they came. */
function climb(sim: World, u: Unit, ticks = 200): ClimbPhase[] {
  const phases: ClimbPhase[] = []
  for (let t = 0; t < ticks; t++) {
    sim.step()
    const phase = u.climb?.motor?.phase
    if (phase !== undefined && phases[phases.length - 1] !== phase) phases.push(phase)
    if (u.climb?.state === 0) break
  }
  return phases
}

describe('who climbs walls', () => {
  it.each(['0000', '0001'])('only the green beret, in MAPA%s', (id) => {
    const { sim } = mission(id)
    const commandos = sim.units.filter((u) => u.kit)
    expect(commandos.length).toBeGreaterThan(2)
    for (const u of commandos) {
      expect([u.id, u.climb !== null]).toEqual([u.id, u.id === 'COMANDO'])
    }
  })
})

describe('the faces of the walls', () => {
  it('MAPA0000: the front of the wall (70 high) and the rim of its top', () => {
    const { mesh } = mission('0000')
    const faces = wallFaces(mesh, climbableEdges(mesh), worldToScreen)
    expect(faces.map((f) => [`${f.sector}:${f.edge}`, f.height])).toEqual([
      ['65:2', 70],
      ['393:0', 20],
    ])
  })

  it('MAPA0001: twelve faces, the long wall 77 high', () => {
    const { mesh } = mission('0001')
    const faces = wallFaces(mesh, climbableEdges(mesh), worldToScreen)
    expect(faces).toHaveLength(12)
    expect(faces.find((f) => f.sector === 311 && f.edge === 1)?.height).toBe(77)
  })

  it('only the lone green beret finds them', () => {
    const { sim } = mission('0000')
    expect(sim.wallAt('COMANDO', 437, 1762)).toMatchObject({ face: 0, x: 437, z: 35 })
    expect(sim.wallAt('LANCHERO', 437, 1762)).toBeNull()
    // The rim of the top, above the front on the screen, and off both.
    expect(sim.wallAt('COMANDO', 437, 1700)).toMatchObject({ face: 1, z: 80 })
    expect(sim.wallAt('COMANDO', 437, 1650)).toBeNull()
  })
})

describe('climbing the wall of MAPA0000', () => {
  const start = () => {
    const { sim } = mission('0000')
    const u = sim.unit('COMANDO')!
    place(u, 440, 2790, 65)
    sim.command({ type: 'climb', unit: u.id, ...sim.wallAt(u.id, 437, 1762)! })
    return { sim, u }
  }

  it('goes up: it turns, climbs, gets over the top and stands on it', () => {
    const { sim, u } = start()
    expect(climb(sim, u)).toEqual([6, 7, 8, 9])
    expect(u.z).toBe(70)
    expect(u.sector).toBe(393)
    expect(sim.takeSaid().map((s) => s.line)).toEqual(['MV', 'NM'])
  })

  it('plays ESCALAR_EMPIEZA, then its loop, then ESCALAR_FIN', () => {
    const { sim, u } = start()
    const seen: string[] = []
    for (let t = 0; t < 200; t++) {
      sim.step()
      if (seen[seen.length - 1] !== u.sequence) seen.push(u.sequence)
      if (u.climb?.state === 0) break
    }
    expect(seen).toContain('ESCALAR_EMPIEZA')
    expect(seen.indexOf('ESCALAR_CICLICO')).toBeGreaterThan(seen.indexOf('ESCALAR_EMPIEZA'))
    expect(seen.indexOf('ESCALAR_FIN')).toBeGreaterThan(seen.indexOf('ESCALAR_CICLICO'))
  })

  it('comes down the same face, its back to the drop', () => {
    const { sim, u } = start()
    climb(sim, u)
    sim.takeSaid()
    sim.command({ type: 'climb', unit: u.id, ...sim.wallAt(u.id, 437, 1762)! })
    expect(climb(sim, u)).toEqual([10, 11, 12])
    expect(u.z).toBe(0)
    expect(u.sector).toBe(65)
    expect(sim.takeSaid().map((s) => s.line)).toEqual(['MV', 'NM'])
  })

  it('a tap below the climber sends it back down; it does not walk', () => {
    const { sim, u } = start()
    for (let t = 0; t < 20; t++) sim.step()
    expect(u.climb?.motor?.phase).toBe(7)
    sim.command({ type: 'moveTo', unit: u.id, x: u.x, y: u.y + 60, run: false })
    expect(climb(sim, u)).toEqual([12])
    expect(u.z).toBe(0)
    expect(u.sector).toBe(65)
    expect(u.path).toEqual([])
  })

  it('a tap above it goes on up', () => {
    const { sim, u } = start()
    for (let t = 0; t < 20; t++) sim.step()
    sim.command({ type: 'moveTo', unit: u.id, x: u.x, y: u.y - 200, run: false })
    expect(climb(sim, u)).toEqual([7, 8, 9])
    expect(u.z).toBe(70)
  })

  it('no other verb starts while it climbs', () => {
    const { sim, u } = start()
    for (let t = 0; t < 20; t++) sim.step()
    sim.command({ type: 'verb', unit: u.id, verb: 'AGACHARSE' })
    sim.step()
    expect(u.crouched).toBe(false)
    expect(u.climb?.state).toBe(4)
  })

  it('on its way to the wall, a tap calls the climb off and it walks', () => {
    const { sim, u } = start()
    sim.step()
    expect(u.climb?.state).toBe(2)
    sim.command({ type: 'moveTo', unit: u.id, x: 470, y: 2830, run: false })
    sim.step()
    expect(u.climb?.state).toBe(0)
    expect(u.destination).not.toBeNull()
  })
})

describe('climbing the wall of MAPA0001', () => {
  it('up its front, 77 high, onto its top', () => {
    const { sim } = mission('0001')
    const u = sim.unit('COMANDO')!
    const wall = sim.wallAt(u.id, 450, Math.trunc(450 * 0.6576576576576577 + 300))!
    expect(wall.face).toBe(5)
    place(u, wall.x - 18, wall.y + 18, 311)
    sim.command({ type: 'climb', unit: u.id, ...wall })
    expect(climb(sim, u)).toEqual([6, 7, 8, 9])
    expect(u.z).toBe(77)
    expect(u.sector).toBe(0)
  })
})

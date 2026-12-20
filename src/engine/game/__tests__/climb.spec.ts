// Climbing the walls of both missions (docs/motor/escalar.md): the faces a tap finds, who can
// climb them, and the climbs up and down, as the game session simulates them (no Pixi).

import { describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { climbableEdges, wallFaces, type ClimbPhase } from '@/sim/climb'
import { verbStack } from '@/sim/verbs'
import type { Unit, World } from '@/sim/world'
import { screenToWorld, worldToScreen } from '../../map/projection'
import { groundPick, surfaceAt } from '../groundPick'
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

/** The climber's map pixel y: where his feet are drawn. */
const screenY = (u: Unit) => worldToScreen(u.x, u.y, u.z)[1]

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
      expect([u.id, u.climb?.walls ?? false]).toEqual([u.id, u.id === 'COMANDO'])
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
    expect(sim.climbing(u.id)).toBe(true)
    sim.command({ type: 'climbTurn', unit: u.id, my: screenY(u) + 30 })
    expect(climb(sim, u)).toEqual([12])
    expect(u.z).toBe(0)
    expect(u.sector).toBe(65)
    expect(u.path).toEqual([])
  })

  it('a tap above it goes on up', () => {
    const { sim, u } = start()
    for (let t = 0; t < 20; t++) sim.step()
    sim.command({ type: 'climbTurn', unit: u.id, my: screenY(u) - 30 })
    expect(climb(sim, u)).toEqual([7, 8, 9])
    expect(u.z).toBe(70)
  })

  it("a point to walk to does nothing while it climbs: the taps are the climb's", () => {
    const { sim, u } = start()
    for (let t = 0; t < 20; t++) sim.step()
    sim.command({ type: 'moveTo', unit: u.id, x: u.x, y: u.y + 60, run: false })
    expect(climb(sim, u)).toEqual([7, 8, 9])
    expect(u.z).toBe(70)
  })

  it('the stack does not change from the tap on the wall to the end of the climb', () => {
    const { sim, u } = start()
    const before = verbStack([u.kit!]).map((e) => e.id)
    expect(before).not.toContain('PIOLET')
    sim.step()
    expect(u.kit!.climbing).toBe(true)
    expect(verbStack([u.kit!]).map((e) => e.id)).toEqual(before)
    climb(sim, u)
    expect(u.kit!.climbing).toBe(false)
    expect(verbStack([u.kit!]).map((e) => e.id)).toEqual(before)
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

describe('walking on the top of the wall of MAPA0000', () => {
  // A point on the top (sector 393, z 70: a strip some 28 wide along the wall, which runs
  // north-west to south-east) and the map pixel it is drawn at.
  const top = [475, 2790] as const
  const [mx, my] = worldToScreen(top[0], top[1], 70)

  it('a tap on the top finds the top, not the ground the pixel falls on at z 0', () => {
    const { mesh } = mission('0000')
    const pick = groundPick(mesh, mx, my)
    expect(pick.sector).toBe(393)
    expect(pick.x).toBe(top[0])
    expect(pick.y).toBeCloseTo(top[1], 6)
    expect(pick.z).toBe(70)
    // At z 0 the same pixel is 83 to the north, off the top.
    const [, y0] = screenToWorld(mx, my)
    expect(top[1] - y0).toBeCloseTo(
      (70 * Math.sin((50 * Math.PI) / 180)) / Math.cos((50 * Math.PI) / 180),
      6,
    )
  })

  it('the green beret, up there, walks to it and stays on the top', () => {
    const { sim, mesh } = mission('0000')
    const u = sim.unit('COMANDO')!
    place(u, 440, 2790, 65)
    sim.command({ type: 'climb', unit: u.id, ...sim.wallAt(u.id, 437, 1762)! })
    climb(sim, u)
    expect(u.sector).toBe(393)
    const pick = groundPick(mesh, mx, my)
    sim.command({
      type: 'moveTo',
      unit: u.id,
      x: pick.x,
      y: pick.y,
      run: false,
      sector: pick.sector,
    })
    sim.step()
    expect(u.destination).not.toBeNull()
    // The marker is drawn on the top, where the tap was, not on the ground under it.
    expect(sim.destinationZ(u)).toBeCloseTo(70)
    for (let t = 0; t < 200 && u.path.length > 0; t++) sim.step()
    expect(Math.hypot(u.x - top[0], u.y - top[1])).toBeLessThan(2)
    expect(u.z).toBe(70)
  })

  it('a tap on the face of the wall finds its foot, not the ground hidden behind it', () => {
    const { mesh } = mission('0000')
    // At z 0 the pixel falls on sector 526, behind the wall.
    const [, y0] = screenToWorld(437, 1762)
    expect(surfaceAt(mesh, 437, 1762)).toMatchObject({ x: 437, z: 0, sector: 65 })
    const pick = groundPick(mesh, 437, 1762)
    expect(pick.sector).toBe(65)
    expect(pick.y).toBeGreaterThan(y0)
    // On the edge between the ground in front and the top.
    expect(pick.y).toBeCloseTo(2734 + (437 - 399) * (76 / 77), 0)
  })
})

describe('the tops of MAPA0001', () => {
  it('a tap where a high walkable sector is drawn finds it', () => {
    const { mesh } = mission('0001')
    const high = mesh.sectors.filter((s) => s.walkable && s.centreZ > 60)
    expect(high.length).toBeGreaterThan(4)
    for (const s of high) {
      const [cx, cy] = s.centroid
      const [mx, my] = worldToScreen(cx, cy, s.centreZ)
      const pick = groundPick(mesh, mx, my)
      expect([s.index, pick.sector]).toEqual([s.index, s.index])
      expect(pick.y).toBeCloseTo(cy, 6)
    }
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

// The rope ladders of MAPA0001 (docs/motor/escalar.md §9): where they stand, the one rolled up on
// top of the long wall that the green beret unrolls from above, and the commandos that climb them
// up and down, as the game session simulates them (no Pixi).

import { describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { LADDER } from '@/sim/ladder'
import { locate } from '@/sim/nav/navMesh'
import type { WorldObject } from '@/sim/objects'
import { verbStack } from '@/sim/verbs'
import type { Unit, World } from '@/sim/world'
import { createMissionWorld, missionCast } from '../missionWorld'
import { ladderPick } from '../unitPick'

const files = import.meta.glob<unknown>(
  '@assets/missions/0001/{entities,interface,anims,sec,vol,choq}.json',
  { eager: true, import: 'default' },
)
function load<T>(name: string): T {
  const found = Object.entries(files).find(([path]) => path.endsWith(`/${name}.json`))
  if (!found) throw new Error(`0001/${name}.json not found`)
  return found[1] as T
}

function mission() {
  const entities = load<EntitiesFile>('entities').entities
  const anims = load<Record<string, AnmFile>>('anims')
  const cast = missionCast(entities, anims, load<MissionInterface>('interface'))
  const world = createMissionWorld({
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
  // Nobody sees or shoots the climbers: only the ladders are under test.
  for (const u of world.sim.units) {
    u.vision = null
    u.gun = null
  }
  return { ...world, cast }
}

const ladder = (sim: World, id: string) => sim.objects.find((o) => o.id === id)!

/** Puts the unit at (x, y, z), as if it had walked there. */
function place(sim: World, u: Unit, x: number, y: number, z: number): void {
  const sector = locate(sim.mesh, x, y, z)
  Object.assign(u, { x, y, z, prevX: x, prevY: y, prevZ: z, sector })
}

/** Taps the ladder with the unit and steps until it has done with it (or `ticks` run out). */
function use(sim: World, u: Unit, o: WorldObject, ticks = 600): void {
  sim.command({ type: 'use', unit: u.id, object: o.id })
  for (let t = 0; t < ticks; t++) {
    sim.step()
    if (!u.use && (!u.climb || u.climb.state === 0)) break
  }
}

describe('the ladders of MAPA0001', () => {
  it('are objects, the one with a graphic drawn live and the painted one without', () => {
    const { cast } = mission()
    const ladders = cast.objects.filter((o) => o.kind === 'ladder')
    expect(ladders.map((o) => [o.id, o.anim, o.ladder?.unrolled])).toEqual([
      ['ESCALA_EXT', 'ESC-01', false],
      ['ESCALA_INT', '', true],
    ])
  })

  it('stand at the foot of their walls, 77 high, not at their `.XYZ`', () => {
    const { sim } = mission()
    const ext = ladder(sim, 'ESCALA_EXT')
    expect([ext.x, ext.y, ext.z].map(Math.round)).toEqual([606, 1131, 0])
    expect(ext.ladder?.wall?.height).toBe(77)
    expect(ext.state).toBe(LADDER.rolled)
    expect(ext.ladder?.box).toBeNull()
    const int = ladder(sim, 'ESCALA_INT')
    expect([int.x, int.y].map(Math.round)).toEqual([712, 1076])
    expect(int.ladder?.wall?.height).toBe(77)
    expect(int.state).toBe(LADDER.unrolled)
  })

  it('the unrolled one is taken by the box it sets, around its point', () => {
    const { sim } = mission()
    const box = ladderPick(ladder(sim, 'ESCALA_INT'))!
    // Its high side's normal points up the screen (ny < 0): 20 wide, 0.8 of the wall's height.
    expect([box.width, box.height]).toEqual([20, 61])
    expect(ladderPick(ladder(sim, 'ESCALA_EXT'))).toBeNull()
  })
})

describe('the rolled ladder of the long wall', () => {
  it('from below, a touch does nothing: it is unrolled from above (`.BAJA`)', () => {
    const { sim } = mission()
    const u = sim.unit('LANCHERO')!
    const o = ladder(sim, 'ESCALA_EXT')
    place(sim, u, 598, 1145, 0)
    use(sim, u, o)
    expect(o.state).toBe(LADDER.rolled)
    expect(u.z).toBe(0)
  })

  it('the green beret, on top, unrolls it, and then the others climb it up and down', () => {
    const { sim } = mission()
    const beret = sim.unit('COMANDO')!
    const o = ladder(sim, 'ESCALA_EXT')
    place(sim, beret, 616, 1120, 77)
    expect(beret.sector).toBeGreaterThanOrEqual(0)
    use(sim, beret, o)
    expect(o.state).toBe(LADDER.unrolled)
    expect(o.sequence).toBe('ESCALERA')
    expect(ladderPick(o)).not.toBeNull()
    expect(beret.z).toBe(77)

    const marine = sim.unit('LANCHERO')!
    place(sim, marine, 598, 1145, 0)
    use(sim, marine, o)
    expect(marine.z).toBe(77)
    expect(marine.climb?.state).toBe(0)

    use(sim, marine, o)
    expect(marine.z).toBe(0)
    expect(sim.takeSaid().some((s) => s.line === 'IM')).toBe(false)
  })

  it('the stack of the one who climbs it does not change', () => {
    const { sim } = mission()
    const beret = sim.unit('COMANDO')!
    const o = ladder(sim, 'ESCALA_EXT')
    place(sim, beret, 616, 1120, 77)
    use(sim, beret, o)
    const sniper = sim.unit('FRANCOT')!
    place(sim, sniper, 598, 1145, 0)
    const before = verbStack([sniper.kit!]).map((e) => e.id)
    sim.command({ type: 'use', unit: sniper.id, object: o.id })
    let climbed = false
    for (let t = 0; t < 600 && !(climbed && sniper.climb?.state === 0); t++) {
      sim.step()
      if (sniper.climb?.state === 4) climbed = true
      expect(verbStack([sniper.kit!]).map((e) => e.id)).toEqual(before)
    }
    expect(climbed).toBe(true)
    expect(sniper.z).toBe(77)
  })
})

describe('the painted ladder of the scaffold', () => {
  it('starts unrolled: anyone climbs it up from its foot', () => {
    const { sim } = mission()
    const u = sim.unit('ARTIFIC')!
    const o = ladder(sim, 'ESCALA_INT')
    place(sim, u, o.x + 10, o.y + 15, 0)
    expect(u.sector).toBeGreaterThanOrEqual(0)
    use(sim, u, o)
    expect(u.z).toBeGreaterThan(70)
  })
})

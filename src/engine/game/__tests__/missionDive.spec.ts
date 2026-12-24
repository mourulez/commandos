// The marine coming out of the water right by the shore, on every level's own coast.

import { describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { inwardNormal, isWaterType, locate, sectorsUnder } from '@/sim/nav/navMesh'
import { verbStack } from '@/sim/verbs'
import type { Unit, World } from '@/sim/world'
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

const SHALLOW = 1
const DIVER = 'LANCHERO'

/** The level with its commandos alone. */
function mission(id: string): World {
  const anims = load<Record<string, AnmFile>>('anims', id)
  const cast = missionCast(
    load<EntitiesFile>('entities', id).entities,
    anims,
    load<MissionInterface>('interface', id),
  )
  return createMissionWorld({
    sec: load<SecFile>('sec', id),
    polygons: load<VolFile>('vol', id).polys,
    obstacles: load<VolFile>('choq', id).polys,
    anims,
    commandos: cast.commandos,
    kits: cast.kits,
    objects: cast.objects,
    houses: cast.houses,
    characters: [],
  }).sim
}

interface Shore {
  /** Out in the water, where he can dive. */
  sea: [number, number]
  /** On land, past the shore: where the finger goes. */
  land: [number, number]
}

/**
 * The shores of the level: the middle of each edge between shallow water and land he can step on,
 * where the water in front is on the map and clear of rocks and of the raft.
 */
function shores(sim: World, id: string): Shore[] {
  const found: Shore[] = []
  const solid = [
    ...load<VolFile>('choq', id).polys.map((p) => ({ x: p.cx, y: p.cy, radius: p.radius ?? 0 })),
    ...sim.objects.map((o) => ({ x: o.x, y: o.y, radius: 40 })),
  ]
  for (const s of sim.mesh.sectors) {
    if (s.typeId !== SHALLOW || !s.walkable) continue
    for (const portal of s.portals) {
      const to = sim.mesh.sectors[portal.to]!
      if (isWaterType(to.typeId) || !portal.route) continue
      const [nx, ny] = inwardNormal(s, portal.edge)
      const x = (portal.p[0] + portal.q[0]) / 2
      const y = (portal.p[1] + portal.q[1]) / 2
      const sea: [number, number] = [x + 30 * nx, y + 30 * ny]
      const land: [number, number] = [x - 15 * nx, y - 15 * ny]
      if (Math.min(...sea) < 0) continue
      if (solid.some((o) => Math.hypot(sea[0] - o.x, sea[1] - o.y) < o.radius + 10)) continue
      const inSea = sectorsUnder(sim.mesh, ...sea, 11)
      if (inSea.length === 0 || inSea.some((i) => sim.mesh.sectors[i]!.typeId !== SHALLOW)) continue
      const ashore = sim.mesh.sectors[locate(sim.mesh, ...land)]
      if (!ashore?.target || isWaterType(ashore.typeId)) continue
      found.push({ sea, land })
    }
  }
  return found
}

/** Puts him there, with nothing under way. */
const put = (sim: World, u: Unit, [x, y]: readonly [number, number]) => {
  Object.assign(u, { x, y, prevX: x, prevY: y, sector: locate(sim.mesh, x, y), path: [] })
  sim.step()
  sim.step()
}

const suit = (sim: World) => {
  sim.command({ type: 'verb', unit: DIVER, verb: 'TRAJEBUZO' })
  sim.step()
}
const stack = (u: Unit) => verbStack([u.kit!]).map((e) => e.id)
const typeUnder = (sim: World, u: Unit) => sim.mesh.sectors[locate(sim.mesh, u.x, u.y, u.z)]?.typeId

/** Goes to a point and gives how far from it he ends. */
function go(sim: World, u: Unit, [x, y]: readonly [number, number]): number {
  sim.command({ type: 'moveTo', unit: DIVER, x, y, run: false })
  sim.step()
  for (let i = 0; i < 300 && u.path.length > 0; i++) sim.step()
  return Math.hypot(u.x - x, u.y - y)
}

/** The types of the sectors his body is over. */
const under = (sim: World, u: Unit) =>
  sectorsUnder(sim.mesh, u.x, u.y, u.radius).map((i) => sim.mesh.sectors[i]!.typeId)

describe.each([
  ['0000', 44],
  ['0001', 22],
] as const)('diving to the shore in mission %s', (id, count) => {
  it('all along the coast the suit takes him out, he walks ashore and can dive again', () => {
    const sim = mission(id)
    const u = sim.unit(DIVER)!
    const all = shores(sim, id)
    expect(all).toHaveLength(count)
    const told = all.map(({ sea, land }) => {
      const at = land.map(Math.round).join()
      put(sim, u, sea)
      suit(sim)
      const dives = u.diving
      go(sim, u, land)
      const shore = {
        water: typeUnder(sim, u),
        overLand: under(sim, u).some((t) => !isWaterType(t)),
        stack: stack(u),
      }
      suit(sim)
      const out = { diving: u.diving, suit: stack(u).includes('TRAJEBUZO') }
      const ashore = go(sim, u, land) < 3 && !isWaterType(typeUnder(sim, u)!)
      go(sim, u, sea)
      const back = stack(u).includes('TRAJEBUZO')
      suit(sim)
      const again = u.diving
      suit(sim)
      return { at, dives, shore, out, ashore, back, again }
    })
    expect(told).toEqual(
      told.map(({ at }) => ({
        at,
        dives: true,
        // As near the land as his route takes him: his body over it, his centre in the water.
        shore: { water: SHALLOW, overLand: true, stack: ['TRAJEBUZO'] },
        // With the land underfoot he cannot dive: first he has to go in.
        out: { diving: false, suit: false },
        ashore: true,
        back: true,
        again: true,
      })),
    )
  })
})

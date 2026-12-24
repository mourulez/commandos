// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { chooseSeat, parkCraft } from '@/sim/craft'
import { containsPoint, locate, sectorZ } from '@/sim/nav/navMesh'
import { RAFT } from '@/sim/objects'
import type { Unit } from '@/sim/world'
import { createMissionWorld, missionCast } from '../missionWorld'

const files = import.meta.glob<unknown>(
  '@assets/missions/{0000,0001}/{sec,vol,choq,anims,entities,interface}.json',
  { eager: true, import: 'default' },
)

function mission(id: string) {
  const load = <T>(name: string) =>
    Object.entries(files).find(([path]) => path.endsWith(`/${id}/${name}.json`))![1] as T
  const anims = load<Record<string, AnmFile>>('anims')
  const cast = missionCast(
    load<EntitiesFile>('entities').entities,
    anims,
    load<MissionInterface>('interface'),
  )
  return createMissionWorld({
    sec: load<SecFile>('sec'),
    polygons: load<VolFile>('vol').polys,
    obstacles: load<VolFile>('choq').polys,
    anims,
    commandos: cast.commandos,
    kits: cast.kits,
    objects: cast.objects,
    houses: cast.houses,
    characters: [],
  })
}

/** The raft is put on the water every so many units of the map. */
const STEP = 96

describe('wherever a commando gets out of the raft, it can get back in', () => {
  it.each([
    ['0000', 3, 35],
    ['0001', 5, 15],
  ])('mission %s', { timeout: 60_000 }, (id, riding, least) => {
    const { sim, commandos } = mission(id)
    const raft = sim.objects.find((o) => o.kind === 'raft')!
    const craft = raft.craft!
    const riders = commandos.filter((u) => u.rider)
    expect(riders).toHaveLength(riding)
    const home = commandos.map(({ x, y, z, sector }) => ({ x, y, z, sector }))
    const { grid, sectors } = sim.mesh

    /** Everybody at home, and `u` in the raft, afloat at the point. */
    function seat(u: Unit, x: number, y: number, sector: number, angle: number): void {
      commandos.forEach((c, k) => {
        Object.assign(c, home[k], { aboard: null, unlisted: false, path: [], route: null })
        c.kit!.aboard = null
      })
      const z = sectorZ(sectors[sector]!, x, y)
      Object.assign(raft, { x, y, z, sector, angle, holder: null, shown: true })
      raft.state = RAFT.afloat
      craft.occupants.fill(null)
      parkCraft(craft)
      const { seat, pilot } = chooseSeat(craft, u.rider!.skills)!
      craft.occupants[seat] = u.id
      craft.pilot = pilot ? u.id : null
      u.aboard = { craft: raft.id, seat, pilot }
      u.kit!.aboard = { element: raft.id, exit: 'BARCA', allowed: [] }
      for (let k = 0; k < 6; k++) sim.step()
    }

    const sites = { shallow: 0, deep: 0 }
    const left: string[] = []
    let n = 0
    for (let y = grid.y0; y < grid.y0 + grid.rows * grid.size; y += STEP) {
      for (let x = grid.x0; x < grid.x0 + grid.cols * grid.size; x += STEP) {
        const at = locate(sim.mesh, x, y, 0)
        const s = sectors[at]
        if (!s?.water || (s.flags & 4) !== 0 || !containsPoint(s.points, x, y)) continue
        const u = riders[n % riders.length]!
        seat(u, x, y, at, (n++ * 45) % 360)
        sim.command({ type: 'verb', unit: u.id, verb: 'BARCA' })
        do sim.step()
        while (u.verb?.phase !== 'end')
        if (u.aboard) continue
        sites[s.typeId === 1 ? 'shallow' : 'deep']++
        sim.command({ type: 'use', unit: u.id, object: raft.id })
        let ticks = 0
        do sim.step()
        while (u.use && ticks++ < 200)
        if (!u.aboard) left.push(`${u.name}: the raft at ${x}, ${y}; he, at ${u.x}, ${u.y}`)
      }
    }
    expect(left).toEqual([])
    expect(Math.min(sites.shallow, sites.deep)).toBeGreaterThanOrEqual(least)
  })
})

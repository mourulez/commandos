// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { COMMANDOS } from '@/sim/constants'
import { verbCount } from '@/sim/verbs'
import { createMissionWorld, missionCast } from '../missionWorld'

const files = import.meta.glob<unknown>(
  '@assets/missions/0001/{sec,vol,choq,anims,entities,interface}.json',
  { eager: true, import: 'default' },
)
const load = <T>(name: string) =>
  Object.entries(files).find(([path]) => path.endsWith(`/${name}.json`))![1] as T

describe('the first-aid kit in mission 2', () => {
  it('the driver goes to the green beret and gives him 34 of energy, 6 doses to 5', () => {
    const anims = load<Record<string, AnmFile>>('anims')
    const cast = missionCast(
      load<EntitiesFile>('entities').entities,
      anims,
      load<MissionInterface>('interface'),
    )
    const { sim, commandos } = createMissionWorld({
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
    const driver = commandos.find((u) => u.name.toUpperCase() === 'CONDUC')!
    const beret = commandos.find((u) => u.name.toUpperCase() === 'COMANDO')!
    beret.energy!.current = 50
    expect(verbCount(driver.kit!, 'BOTIQUIN')).toBe(6)
    sim.command({
      type: 'verb',
      unit: driver.id,
      verb: 'BOTIQUIN',
      target: { x: beret.x, y: beret.y, unit: beret.id, object: null },
    })
    let ticks = 0
    do sim.step()
    while (driver.verb!.phase !== 'end' && ticks++ < 2000)
    expect(driver.verb!.result).toBe('done')
    expect(beret.energy).toEqual({ current: 84, max: COMMANDOS.COMANDO!.energy })
    expect(verbCount(driver.kit!, 'BOTIQUIN')).toBe(5)
  })
})

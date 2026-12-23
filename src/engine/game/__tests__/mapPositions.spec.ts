// What the minimap marks, with the data of missions 1 and 2.

import { describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { MissionHouseExplosions } from '@/formats/mis'
import type { MissionGoals } from '@/formats/mission'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { mapPositions } from '../missionReport'
import { missionRuins } from '../missionRuins'
import { createMissionWorld, missionCast } from '../missionWorld'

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
  const vol = load<VolFile>(id, 'vol')
  const header = load<{ houseExplosions: MissionHouseExplosions; goals: MissionGoals }>(
    id,
    'mission',
  )
  const { sim, commandos } = createMissionWorld({
    ...missionCast(entities, anims, load<MissionInterface>(id, 'interface')),
    sec: load<SecFile>(id, 'sec'),
    polygons: vol.polys,
    obstacles: load<VolFile>(id, 'choq').polys,
    anims,
    destructibles: missionRuins(vol.polys, entities, header.houseExplosions),
    goals: header.goals,
  })
  const ids = commandos.map((u) => u.id)
  const read = () => mapPositions(sim, ids, header.goals, vol.mapWidth, vol.mapHeight)
  return { read, commandos }
}

describe('the marks of the minimap', () => {
  it.each([
    ['0000', 3, 'RADIOEXP', false],
    ['0001', 5, 'DEPOSITO', true],
  ])('puts everything of mission %s on its map', (id, squad, objective, escapes) => {
    const { read } = mission(id)
    const { width, height, commandos, objectives, exit } = read()

    expect(commandos).toHaveLength(squad)
    expect(objectives.map((o) => o.name)).toEqual([objective])
    expect(exit !== null).toBe(escapes)
    for (const [x, y] of [...commandos, ...objectives]
      .map((m) => m.at)
      .concat(exit ? [exit] : [])) {
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThan(width)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(height)
    }
  })

  it('leaves out a commando who has died', () => {
    const { read, commandos } = mission('0000')
    commandos[0]!.death = { phase: 'body' } as NonNullable<(typeof commandos)[0]['death']>

    expect(read().commandos.map((c) => c.token)).toEqual(commandos.slice(1).map((u) => u.id))
  })
})

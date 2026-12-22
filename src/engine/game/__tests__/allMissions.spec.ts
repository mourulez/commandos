// Every mission converted into assets/missions/, whatever it is (no list): it has the files the
// game loads, its world is created and runs, and none of its actions is unknown. What is specific
// to the playable levels is in missionWorld.spec.ts.

import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { actionsWithStatus, describeUse } from '@/formats/actions'
import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { MissionHouseExplosions, MissionWater } from '@/formats/mis'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { missionAssets } from '../../map/missionAssets'
import { missionRuins } from '../missionRuins'
import { createMissionWorld, missionCast } from '../missionWorld'

/** One minute of game and more: routes, patrols and brains get going. */
const TICKS = 3000

const files = import.meta.glob<unknown>(
  '@assets/missions/*/{entities,interface,anims,sec,vol,choq,mission}.json',
  { import: 'default' },
)
/**
 * The folders there are, read from the disk: one a failed conversion left half written, with
 * no manifest, counts too.
 */
const ids = readdirSync(resolve(__dirname, '../../../../assets/missions')).sort()

async function load<T>(id: string, name: string): Promise<T> {
  const found = Object.entries(files).find(([path]) => path.endsWith(`/${id}/${name}.json`))
  if (!found) throw new Error(`${id}/${name}.json not found`)
  return (await found[1]()) as T
}

/** The world of a mission, as the game session creates it. */
async function world(id: string) {
  const { entities } = await load<EntitiesFile>(id, 'entities')
  const anims = await load<Record<string, AnmFile>>(id, 'anims')
  const vol = await load<VolFile>(id, 'vol')
  const manifest = await load<{
    water?: MissionWater | null
    houseExplosions: MissionHouseExplosions
  }>(id, 'mission')
  // A MIS with no `.ESTATICODINAMICOS` has no CHOQ (the files' test tells that the game needs it).
  const choq = Object.keys(files).some((path) => path.endsWith(`/${id}/choq.json`))
    ? (await load<VolFile>(id, 'choq')).polys
    : []
  const cast = missionCast(entities, anims, await load<MissionInterface>(id, 'interface'))
  return createMissionWorld({
    sec: await load<SecFile>(id, 'sec'),
    polygons: vol.polys,
    obstacles: choq,
    anims,
    commandos: cast.commandos,
    kits: cast.kits,
    objects: cast.objects,
    houses: cast.houses,
    characters: cast.characters,
    water: manifest.water ?? undefined,
    destructibles: missionRuins(vol.polys, entities, manifest.houseExplosions),
  })
}

it('finds the converted missions', () => {
  expect(ids).toContain('0000')
})

describe.each(ids)('mission %s', (id) => {
  it('has every file the game loads', () => {
    expect(() => missionAssets(id)).not.toThrow()
  })

  it('has no unknown action (src/formats/actions.ts)', async () => {
    const { entities } = await load<EntitiesFile>(id, 'entities')
    expect(actionsWithStatus(entities, 'unknown').map(describeUse)).toEqual([])
  })

  it(`creates its world, which runs ${TICKS} ticks`, { timeout: 120_000 }, async () => {
    const { sim } = await world(id)
    for (let t = 0; t < TICKS; t++) sim.step()
    expect(sim.units.length).toBeGreaterThan(0)
  })
})

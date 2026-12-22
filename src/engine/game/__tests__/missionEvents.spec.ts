// The events the ruins of the converted missions send (missionRuins, `.EVENTO`): what each gives in
// its MIS gets to the mission when it is blown up.

import { describe, expect, it } from 'vitest'

import type { EntitiesFile } from '@/formats/entities'
import { misCode, parseMis } from '@/formats/mis'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { hitDestructible } from '@/sim/destructible'
import { IMPACT } from '@/sim/explosion'
import { buildNavMesh } from '@/sim/nav/navMesh'
import { barrel, soldier } from '@/sim/__tests__/fixtures'
import { impactBarrel } from '@/sim/objects'
import { World } from '@/sim/world'
import { missionRuins } from '../missionRuins'
import { missionHouses } from '../missionWorld'

const files = import.meta.glob<unknown>('@assets/missions/*/{entities,vol,sec}.json', {
  import: 'default',
})
const path = (id: string, name: string) =>
  Object.keys(files).find((p) => p.endsWith(`/${id}/${name}.json`))
const load = async <T>(id: string, name: string) => (await files[path(id, name)!]!()) as T

/** Blows up what the mission has by these names, and returns what each sent as it started. */
async function blowUp(id: string, names: readonly string[]) {
  const { entities } = await load<EntitiesFile>(id, 'entities')
  const w = new World(buildNavMesh(await load<SecFile>(id, 'sec')), [], {
    destructibles: missionRuins((await load<VolFile>(id, 'vol')).polys, entities),
  })
  return names.map((name) => {
    hitDestructible(
      w.destructibles.find((d) => d.id === name)!,
      IMPACT.bomb,
      null,
    )
    w.step()
    return w.events.filter((e) => (e.type === 'code' ? e.from : e.who) === name)
  })
}

describe('what the ruins tell the mission', () => {
  it('MAPA0000: the radio, with no .EVENTO, is only dead (its objective, RADIOEXP)', async () => {
    expect(await blowUp('0000', ['RADIOEXP'])).toEqual([[{ type: 'dead', who: 'RADIOEXP' }]])
  })

  it('MAPA0000: ALBERGUE01 falls with CASA01A: dead first, then CASA01A, then who was in it', async () => {
    const { entities } = await load<EntitiesFile>('0000', 'entities')
    const houses = missionHouses(entities)
    const destructibles = missionRuins((await load<VolFile>('0000', 'vol')).polys, entities)
    const [x, y] = houses.find((h) => h.id === 'ALBERGUE01')!.entry
    const part = destructibles.find((d) => d.id === 'CASA01A')!
    const w = new World(buildNavMesh(await load<SecFile>('0000', 'sec')), [soldier('IN', x, y)], {
      objects: [barrel('BARRIL', part.x, part.y)],
      destructibles,
      houses,
    })
    expect(w.linkEnter(w.unit('IN')!, 'ALBERGUE01', [x, y])).toBe(true)
    impactBarrel(w.object('BARRIL')!, IMPACT.shot)
    const got: [number, string][] = []
    const start = w.tick
    for (let i = 0; i < 40; i++) {
      w.step()
      for (const e of w.events) if (e.type === 'dead') got.push([w.tick - start, e.who])
    }
    const of = (who: string) => got.filter(([, name]) => name === who).map(([tick]) => tick)
    // The barrel's explosion makes the house give way; it starts to burn on the next tick.
    expect(of('ALBERGUE01')).toEqual([1])
    expect(of('CASA01A')).toEqual([2])
    expect(of('IN')).toHaveLength(1)
    expect(of('IN')[0]).toBeGreaterThan(2)
    expect(of('ALBERGUE02')).toEqual([])
  })

  // Not converted yet: these two run as soon as they are (MAP-0010, MAP-0011).
  for (const id of ['0010', '0011'])
    it.runIf(path(id, 'entities'))(`MAPA${id}: the bridge sends EXP0, EXP1 and EXP2`, async () => {
      const pieces = ['BOQUETE_PUENTE', 'BOQUETE1_PUENTE', 'BOQUETE2_PUENTE']
      expect(await blowUp(id, pieces)).toEqual(
        pieces.map((from, i) => [
          { type: 'code', code: `EXP${i}`, alarm: false, from },
          { type: 'dead', who: from },
        ]),
      )
    })
})

describe('misCode', () => {
  const list = parseMis('[ .EVENTO EXP0 .EVENTOACT $Evento .EVENTODES 1234 .TIEMPO 20 ]')
  const params = list[0] as typeof list

  it('is a code of four letters; anything else is none', () => {
    expect(misCode(params, 'evento')).toBe('EXP0')
    expect(misCode(params, 'EVENTODES')).toBe('1234')
    expect(misCode(params, 'EVENTOACT')).toBeNull()
    expect(misCode(params, 'TIEMPO')).toBeNull()
    expect(misCode(params, 'NADA')).toBeNull()
  })
})

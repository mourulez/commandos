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
import { World } from '@/sim/world'
import { missionRuins } from '../missionRuins'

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

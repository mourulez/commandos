// What each converted mission's explosions can destroy (missionRuins): the MIS elements, the
// trees and the houses of the VOL, with the parameters the game gives them.

import { describe, expect, it } from 'vitest'

import type { EntitiesFile, MissionEntity } from '@/formats/entities'
import { isMisEntry, type MissionHouseExplosions, type MisList } from '@/formats/mis'
import type { VolFile } from '@/formats/vol'
import { FIRE_LOOP, HOUSE_IMPACTS, STATIC_IMPACTS, impactCounts } from '@/sim/destructible'
import { missionRuins } from '../missionRuins'

const files = import.meta.glob<unknown>('@assets/missions/*/{entities,vol,mission,anims}.json', {
  eager: true,
  import: 'default',
})
function load<T>(id: string, name: string): T {
  const found = Object.entries(files).find(([path]) => path.endsWith(`/${id}/${name}.json`))
  if (!found) throw new Error(`${id}/${name}.json not found`)
  return found[1] as T
}

function ruins(id: string) {
  const entities = load<EntitiesFile>(id, 'entities').entities
  const header = load<{ houseExplosions: MissionHouseExplosions }>(id, 'mission').houseExplosions
  return missionRuins(load<VolFile>(id, 'vol').polys, entities, header)
}

const ids = (list: ReturnType<typeof ruins>) => list.map((d) => d.id)
const trees = (list: ReturnType<typeof ruins>) => list.filter((d) => /^ARBOL\d+$/.test(d.id))

describe('missionRuins', () => {
  it('MAPA0000: the radio (a MIS element), 32 trees and three houses of two parts', () => {
    const list = ruins('0000')
    expect(list).toHaveLength(39)
    expect(trees(list)).toHaveLength(32)
    expect(ids(list).filter((id) => !id.startsWith('ARBOL'))).toEqual([
      'RADIOEXP',
      'CASA01A',
      'CASA01B',
      'CASA02A',
      'CASA02B',
      'CASA03B',
      'CASA03A',
    ])
    expect(list.find((d) => d.id === 'RADIOEXP')).toMatchObject({
      kind: 'house',
      volume: { kind: 'cylinder', radius: 10, height: 40 },
      counts: impactCounts(HOUSE_IMPACTS),
      burnTime: 50,
      swaps: [
        { poly: 'RADIO01A', pairs: [['RADI0000.RLE', 'NADA']] },
        { poly: 'RADIO01B', pairs: [['RADI0001.RLE', 'NADA']] },
        { poly: 'RADIO01C', pairs: [['SRAD0000.RLE', 'NADA']] },
      ],
      flamePoly: 'RADIO01EXP1',
      flameCount: 22,
      blast: { type: 0x11, radius: 150, power: 200 },
      burst: 'XCA0',
      loop: FIRE_LOOP,
    })
    // A house of the VOL: every part's tiles, its -R revealed; the other part passes impacts on.
    expect(list.find((d) => d.id === 'CASA01A')).toMatchObject({
      volume: { kind: 'prism', height: 105 },
      counts: impactCounts({ ...HOUSE_IMPACTS, EXPLOTAVEH: 1 }),
      burnTime: 50,
      swaps: [
        { poly: 'CASA01A', pairs: [] },
        { poly: 'CASA01B', pairs: [] },
      ],
      flamePoly: 'CASA01EXP1',
      flameCount: 77,
      blast: { type: 0x11, radius: 100, power: 0 },
    })
    expect(list.find((d) => d.id === 'CASA01B')).toMatchObject({
      forwardTo: 'CASA01A',
      flameCount: 0,
      blast: null,
    })
  })

  it('a tree: its cylinder, its two tiles gone, its flames and a blast of EXPLOTAVEH', () => {
    expect(ruins('0000').find((d) => d.id === 'ARBOL26')).toMatchObject({
      kind: 'static',
      x: 1400,
      volume: { kind: 'cylinder', radius: 38, height: 159 },
      counts: impactCounts(STATIC_IMPACTS),
      burnTime: 50,
      swaps: [
        { poly: 'ARBOL26', pairs: [['ARBO0001.RLE', 'NADA']] },
        { poly: 'ARBOL26S', pairs: [['PISO0000.RLE', 'NADA']] },
      ],
      flamePoly: 'ARBOL26EXP1',
      flameCount: 6,
      blast: { type: 0x10, radius: 100, power: 0 },
      burst: null,
      loop: null,
    })
  })

  it('MAPA0001: the depot and the prison of the MIS, 18 trees, .AUTOEXPCASAS and the houses', () => {
    const list = ruins('0001')
    expect(trees(list)).toHaveLength(18)
    expect(ids(list).filter((id) => !id.startsWith('ARBOL'))).toEqual([
      'DEPOSITO',
      'CASA_CARCEL',
      'LONA',
      'CASETA',
      'CARCEL01',
      'CASA03',
      'CASA01',
      'CASA04',
      'CASA06A',
      'CASA05A',
      'CASA05B',
      'CASA06B',
    ])
    expect(list.find((d) => d.id === 'DEPOSITO')).toMatchObject({
      volume: { kind: 'cylinder', radius: 60 },
      blast: { type: 0x11, radius: 250, power: 200 },
      flamePoly: 'DEPOSITOEXP1',
      flameCount: 20,
    })
    // acExplotaCasa with nothing given: its defaults, no tiles and no flames.
    expect(list.find((d) => d.id === 'CASA_CARCEL')).toMatchObject({
      burnTime: 48,
      swaps: [],
      flameCount: 0,
      blast: { type: 0x11, radius: 100, power: 0 },
    })
    expect(list.find((d) => d.id === 'LONA')).toMatchObject({
      swaps: [{ poly: 'LONA', pairs: [['CAJA0000.RLE', 'NADA']] }],
      flamePoly: 'LONAEXP1',
      flameCount: 6,
    })
  })

  it("throws its .CAMBIATILES polygons' EXTRAINFO, from their centres (FUN_00500df0)", () => {
    const list = ruins('0000')
    const vol = new Map(load<VolFile>('0000', 'vol').polys.map((p) => [p.name, p]))
    const centre = (name: string) => {
      const p = vol.get(name)!
      return [p.cx, p.cy, p.cz]
    }
    // CASA01A: 17, 27, 17, 20, 1; CASA01B: 17, 27, 17, 1, 20.
    expect(list.find((d) => d.id === 'CASA01A')!.debris).toEqual([
      ...['MADEGRIS', 'CHAPGRIS', 'MADEGRIS', 'CHAPA', 'TEJAGRIS'].map((anim) => ({
        at: centre('CASA01A'),
        anim,
      })),
      ...['MADEGRIS', 'CHAPGRIS', 'MADEGRIS', 'TEJAGRIS', 'CHAPA'].map((anim) => ({
        at: centre('CASA01B'),
        anim,
      })),
    ])
    // The radio's: RADIO01A (1, 27) and RADIO01B (4, 4, 1); the trees have none.
    expect(list.find((d) => d.id === 'RADIOEXP')!.debris!.map((d) => d.anim)).toEqual([
      'TEJAGRIS',
      'CHAPGRIS',
      'ANTENA',
      'ANTENA',
      'TEJAGRIS',
    ])
    expect(trees(list).every((d) => d.debris!.length === 0)).toBe(true)
  })

  it(".QUEMA counts only for an element in the physics' list: CHOC in its .LISTAS, in any case", () => {
    const entities = load<EntitiesFile>('0001', 'entities').entities
    const header = load<{ houseExplosions: MissionHouseExplosions }>(
      '0001',
      'mission',
    ).houseExplosions
    // No element gives .QUEMA: give one to every acExplotaCasa.
    const quema = (e: MissionEntity, lists?: MisList): MissionEntity => ({
      ...e,
      tree: lists
        ? e.tree.map((item) =>
            isMisEntry(item) && item.key === 'LISTAS' ? { ...item, value: lists } : item,
          )
        : e.tree,
      actions: e.actions.map((a) =>
        /^acExplotaCasa$/i.test(a.name)
          ? { ...a, params: [...a.params, { key: 'QUEMA', value: 30 }] }
          : a,
      ),
    })
    const burns = (list: ReturnType<typeof missionRuins>, id: string) =>
      list.find((d) => d.id === id)?.burns
    const vol = load<VolFile>('0001', 'vol').polys
    const list = missionRuins(
      vol,
      entities.map((e) => quema(e)),
      header,
    )
    // CASA_CARCEL: .LISTAS [ EJEC CHOC TIP ]; DEPOSITO, no .LISTAS.
    expect(burns(list, 'CASA_CARCEL')).toBe(30)
    expect(burns(list, 'DEPOSITO')).toBe(0)
    expect(list.filter((d) => d.id !== 'CASA_CARCEL').every((d) => !d.burns)).toBe(true)
    const lower = missionRuins(
      vol,
      entities.map((e) => quema(e, e.name === 'CASA_CARCEL' ? ['ejec', 'choc'] : undefined)),
      header,
    )
    expect(burns(lower, 'CASA_CARCEL')).toBe(30)
    const without = missionRuins(
      vol,
      entities.map((e) => quema(e, e.name === 'CASA_CARCEL' ? ['EJEC', 'TIP'] : undefined)),
      header,
    )
    expect(burns(without, 'CASA_CARCEL')).toBe(0)
  })

  it('every ANM of the debris is converted', () => {
    for (const id of ['0000', '0001']) {
      const anims = load<Record<string, unknown>>(id, 'anims')
      const used = ruins(id).flatMap((d) => (d.debris ?? []).map((p) => p.anim))
      expect(used.length).toBeGreaterThan(0)
      expect(used.filter((anim) => !(anim in anims))).toEqual([])
    }
  })

  it('every flame polygon and every swapped polygon is in the VOL', () => {
    for (const id of ['0000', '0001']) {
      const names = new Set(load<VolFile>(id, 'vol').polys.map((p) => p.name))
      const used = ruins(id).flatMap((d) => [
        ...(d.flamePoly ? [d.flamePoly] : []),
        ...d.swaps.map((s) => s.poly),
      ])
      expect(used.filter((name) => !names.has(name))).toEqual([])
    }
  })
})

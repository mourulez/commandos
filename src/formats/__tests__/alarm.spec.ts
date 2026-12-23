import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  entityReactivities,
  entitySensors,
  patrolEvents,
  resolveSensors,
  waitsForEvent,
} from '../alarm'
import { missionPhase, resolveEntities, type MissionEntity } from '../entities'
import { parseMac } from '../mac'
import { parseMis } from '../mis'

const MIS = `.FASE0000 [
  .SENSORES_EXP_ZONA [ [ .ZONA CAMP .MENSAJE RINT ] ]
  .SENSORES_SND_ZONA [
    [ .ZONA CAMP .MENSAJE RINT .RANGO [ PELIGRO PANICO ] ]
    [ .ZONA PUERTO .MENSAJE LONGER ]
    [ .ZONA SUR .MENSAJE RSUR ]
  ]
  .SENSORES_SND_ZONA [ [ .ZONA OTRA .MENSAJE ROTR ] ]
  .ELEMENTOS [
    [ .CLASS BICHO .TOKEN JAIL .ACCIONES [ [ acSensorSonido [ .EVENT REXT ] ] ] ]
    [ .CLASS BICHO .TOKEN RIDER .REACTIVIDADES RAYU .ACCIONES [
      [ acBuscaAyuda [ .EVENTO RAYU ] ]
      [ acPatrulla [ .ESPERAEVENTO 1 .PATRULLA [
        [ .NOMBRE A .RUTA [ [ .XYZ [ 1 2 0 ] .ENLAZAR 1 ] [ .XYZ [ 3 4 0 ] .ENLAZAR 0 ] ] ]
        [ .NOMBRE RAYU .RUTA [ [ .XYZ [ 5 6 0 ] ] ] ]
      ] ] ] ] ]
    [ .CLASS BICHO .TOKEN TWO .Reactividades [ DEMO COME ] .ACCIONES [
      [ acPatrulla [ .ESPERAEVENTO 0 ] ] [ acSensorSonido [ .EVENT $Evento ] ] ] ]
    [ .CLASS MACRO .MACRO BAP2 .TOKEN NONE ]
  ]
  .PATRULLAS [
    [ .TOKEN P .NSOLDIERS 1 .EXITHOME_EVENTS REXT .REACT_EVENTS [ RINT RSUR ] ]
    [ .TOKEN Q .NSOLDIERS 1 .REACT_EVENTS [ ] ]
  ]
]`
const MACRO = '.CLASS BICHO .TOKEN $Token .REACTIVIDADES $Reactividades'

describe('the alarm in the MIS', () => {
  const tree = parseMis(MIS)
  const { entities } = resolveEntities(missionPhase(tree)!, () => parseMac(MACRO))
  const of = (token: string) => entities.find((e) => e.token === token)!

  it('reads the zone sensors in order: four letters, and the first list of two', () => {
    expect(resolveSensors(tree)).toEqual({
      sounds: [
        { zone: 'CAMP', code: 'RINT' },
        { zone: 'SUR', code: 'RSUR' },
      ],
      explosions: [{ zone: 'CAMP', code: 'RINT' }],
    })
    expect(resolveSensors(parseMis('.FASE0000 [ ]'))).toEqual({ sounds: [], explosions: [] })
  })

  it('reads the elements that send a code', () => {
    expect(entitySensors(of('JAIL'))).toEqual([{ kind: 'noise', code: 'REXT' }])
    expect(entitySensors(of('RIDER'))).toEqual([{ kind: 'help', code: 'RAYU' }])
    expect(entitySensors(of('TWO'))).toEqual([])
  })

  it('reads who is told of a code: one word, a list or none', () => {
    expect(['RIDER', 'TWO', 'JAIL', 'NONE'].map((t) => entityReactivities(of(t)))).toEqual([
      ['RAYU'],
      ['DEMO', 'COME'],
      [],
      [],
    ])
    expect(patrolEvents(of('P#1'))).toEqual({ exitHome: ['REXT'], react: ['RINT', 'RSUR'] })
    expect(patrolEvents(of('Q#0'))).toEqual({ exitHome: [], react: [] })
  })

  it('reads where a route can be changed, and who waits for a code to set off', () => {
    expect(of('RIDER').routes.map((r) => r.points.map((p) => p.chain))).toEqual([
      [1, undefined],
      [undefined],
    ])
    expect(['RIDER', 'TWO', 'JAIL'].map((t) => waitsForEvent(of(t)))).toEqual([true, false, false])
  })
})

// The game's own missions, where they are at hand.
const DIR = join(process.env.COMMANDOS_ORIGINAL ?? '', 'DATOS', 'MISIONES')
describe.runIf(process.env.COMMANDOS_ORIGINAL && existsSync(DIR))('the original missions', () => {
  const tree = (id: string) => parseMis(readFileSync(join(DIR, `MAPA${id}.MIS`), 'latin1'))
  const macro = (name: string) => {
    const file = readdirSync(DIR).find((f) => f.toUpperCase() === `${name.toUpperCase()}.MAC`)
    return file ? parseMac(readFileSync(join(DIR, file), 'latin1')) : undefined
  }
  const entities = (id: string): MissionEntity[] =>
    resolveEntities(missionPhase(tree(id))!, macro).entities

  it('0009: three tanks and their drivers react to the RINT of its camp', () => {
    expect(resolveSensors(tree('0009')).sounds).toEqual([{ zone: 'CAMPAMENTO', code: 'RINT' }])
    const told = entities('0009').filter((e) => entityReactivities(e).includes('RINT'))
    expect(told.map((e) => e.parent)).toEqual([null, 'TANQUE1', null, 'TANQUE2', null, 'TANQUE3'])
  })

  it('0002: the rider goes for help and reacts to his own code', () => {
    const rider = entities('0002').find((e) => e.token === 'MOTORISTA')!
    expect(entitySensors(rider)).toEqual([{ kind: 'help', code: 'RAYU' }])
    expect(entityReactivities(rider)).toEqual(['RAYU'])
  })
})

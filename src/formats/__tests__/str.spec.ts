// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { parseMis, resolveBriefingTexts, resolveMissionFiles } from '../mis'
import { resolveMissionGoals } from '../mission'
import { parseStr, readMissionNotes, strTable } from '../str'
import { decodeLatin1 } from '../text'

// Invented text in the syntax of an MB file.
const NOTES = [
  '0000 - La primera pista ocupa',
  '0001   dos líneas.',
  '0002',
  '0003 - La segunda.',
  '0004 - La tercera, sin línea en blanco.',
  '0005 %k#marca del final',
  'DATE 2 de enero',
  'PLAC Año Nuevo, Peñíscola',
  'TITL Operación Prueba',
  '',
].join('\r\n')

describe('parseStr', () => {
  it('splits the code from the text, and \\n into line breaks', () => {
    expect(parseStr('AB_1 uno\\ndos\r\n\r\n0002\r\n')).toEqual([
      { code: 'AB_1', text: 'uno\ndos' },
      { code: '0002', text: '' },
    ])
  })

  it('keeps the accents of the Latin-1 bytes', () => {
    const bytes = Uint8Array.from([...'TITL Ba'].map((c) => c.charCodeAt(0)).concat(0xf1, 0xcd))
    expect(parseStr(decodeLatin1(bytes))).toEqual([{ code: 'TITL', text: 'BañÍ' }])
  })

  it('fails on a line without a code of 4 characters, and on a repeated code', () => {
    expect(() => parseStr('TITL a\r\nTITULO b')).toThrow(/STR:2/)
    expect(() => strTable(parseStr('MIOK a\r\nMIOK b'))).toThrow(/MIOK/)
  })
})

describe('readMissionNotes', () => {
  it('reads the title, the date, the place and the hints', () => {
    expect(readMissionNotes(parseStr(NOTES))).toEqual({
      title: 'Operación Prueba',
      date: '2 de enero',
      place: 'Año Nuevo, Peñíscola',
      hints: [
        'La primera pista ocupa dos líneas.',
        'La segunda.',
        'La tercera, sin línea en blanco.',
      ],
      unknown: [],
    })
  })

  it('reports what it lacks and what it does not know', () => {
    expect(readMissionNotes(parseStr('HOLA mundo'))).toMatchObject({
      title: null,
      unknown: ['HOLA'],
    })
  })
})

const original = process.env.COMMANDOS_ORIGINAL
const DIR = original ? `${original}/DATOS/MISIONES` : ''
const read = (name: string) => decodeLatin1(readFileSync(`${DIR}/${name}`))

describe.skipIf(!original || !existsSync(DIR))('the STR files of the campaign', () => {
  // The campaign is maps 0000 to 0020, without 0014; 0021 on are the training missions.
  const maps = () =>
    readdirSync(DIR)
      .map((name) => /^MAPA(\d{4})\.MIS$/i.exec(name)?.[1])
      .filter((id): id is string => id !== undefined && Number(id) <= 20)

  it('reads the texts of the 20 maps', () => {
    expect(maps()).toHaveLength(20)
    const wrong = maps().flatMap((id) => {
      const tree = parseMis(read(`MAPA${id}.MIS`))
      const file = resolveBriefingTexts(tree)
      // The number of the MB file is the map's.
      if (file !== `MB${id.slice(2)}.STR`) return [`${id}: ${file}`]
      const own = resolveMissionFiles(tree, id).texts
      if (own) strTable(parseStr(read(own)))
      const { title, date, place, hints, unknown } = readMissionNotes(parseStr(read(file)))
      const complete = title && date && place && hints.length > 0 && unknown.length === 0
      return complete ? [] : [`${id}: incomplete`]
    })
    expect(wrong).toEqual([])
    expect(strTable(parseStr(read('GLOBAL.STR'))).get('3N00')).toBe('BAUTISMO DE FUEGO')
  })

  it('finds the objectives of the MIS', () => {
    const objectives = (id: string) =>
      resolveMissionGoals(parseMis(read(`MAPA${id}.MIS`))).objectives.map((o) => o.name)
    expect(objectives('0000')).toEqual(['RADIOEXP'])
    expect(objectives('0001')).toEqual(['DEPOSITO'])
    expect(objectives('0003')).toEqual([])
  })
})

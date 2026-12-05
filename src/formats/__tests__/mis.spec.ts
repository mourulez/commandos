// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'

import { misGet, misPath, parseMis, resolveMissionFiles, resolveWater } from '../mis'
import { decodeLatin1 } from '../text'

// Hand-written mission in the MIS syntax, shaped like the minimal one in the level tutorial.
const SAMPLE = `.FASE0000 [ # the phase block
  .DATOSFICHEROSMISION [
    .VOLUMENES MAPA0042.VOL
    .SECTORES MAPA0042.SEC
  ]
  .SCALE 0.5
  .ID 0007
  .XY [ 100 -20 ]
  .OBJETIVOS [ [ .OBJETIVO ] ]
  .ELEMENTOS [
    [
      .CLASS SOLDADO
      .LISTAS [ EJEC CHOC ]
      .GRAPH [ .ANIM HERO .RENDERVOL [ CILINDRO [ .R 10 .H 40 ] ] ]
      .LABEL "two words"
    ]
  ]
]
`

describe('parseMis', () => {
  it('builds a generic tree of keyed entries, words, numbers and lists', () => {
    const tree = parseMis(SAMPLE)
    expect(misPath(tree, ['FASE0000', 'SCALE'])).toBe(0.5)
    expect(misPath(tree, ['FASE0000', 'XY'])).toEqual([100, -20])
    // Ids keep their leading zeros: only numbers that round-trip become numbers.
    expect(misPath(tree, ['FASE0000', 'ID'])).toBe('0007')
    expect(misPath(tree, ['FASE0000', 'OBJETIVOS'])).toEqual([[{ key: 'OBJETIVO', value: null }]])

    const elements = misPath(tree, ['FASE0000', 'ELEMENTOS'])
    expect(Array.isArray(elements)).toBe(true)
    const soldier = (elements as unknown[])[0] as Parameters<typeof misGet>[0]
    expect(misGet(soldier, 'CLASS')).toBe('SOLDADO')
    expect(misGet(soldier, 'LISTAS')).toEqual(['EJEC', 'CHOC'])
    expect(misGet(soldier, 'LABEL')).toBe('two words')
    expect(misPath(soldier, ['GRAPH', 'RENDERVOL'])).toEqual([
      'CILINDRO',
      [
        { key: 'R', value: 10 },
        { key: 'H', value: 40 },
      ],
    ])
  })

  it('reports unbalanced brackets with the line number', () => {
    expect(() => parseMis('.A [\n.B 1\n')).toThrow("MIS:1: '[' is never closed")
    expect(() => parseMis('.A 1\n]')).toThrow("MIS:2: unexpected ']'")
  })
})

describe('resolveMissionFiles', () => {
  it('falls back to FASE + map number when there is no .WADMAP', () => {
    const files = resolveMissionFiles(parseMis(SAMPLE), '0042')
    expect(files).toMatchObject({
      phase: 'FASE0000',
      volumes: 'MAPA0042.VOL',
      sectors: 'MAPA0042.SEC',
      staticDynamic: undefined,
      wadMap: 'FASE0042',
      wadMapIsDefault: true,
    })
  })

  it('uses .WADMAP when present', () => {
    const tree = parseMis('.FASE0000 [ .DATOSFICHEROSMISION [ .WADMAP FASE9999 ] ]')
    expect(resolveMissionFiles(tree, '0000')).toMatchObject({
      wadMap: 'FASE9999',
      wadMapIsDefault: false,
    })
  })

  it('fails without the phase or file blocks', () => {
    expect(() => resolveMissionFiles(parseMis('.OTHER 1'), '0000')).toThrow(/FASExxxx/)
    expect(() => resolveMissionFiles(parseMis('.FASE0000 [ ]'), '0000')).toThrow(
      /DATOSFICHEROSMISION/,
    )
  })

  // The level tutorial's MIS is the ideal minimal case. It lives in source-data (outside git),
  // so this only runs where that folder exists.
  const tutorial = new URL(
    '../../../source-data/tutorial nuevo nivel/MAPA0000.MIS',
    import.meta.url,
  )
  it.skipIf(!existsSync(tutorial))('reads the level tutorial MIS, which has .WADMAP', () => {
    const tree = parseMis(decodeLatin1(readFileSync(tutorial)))
    expect(resolveMissionFiles(tree, '9999')).toMatchObject({
      volumes: 'MAPA9999.VOL',
      sectors: 'MAPA9999.SEC',
      wadMap: 'FASE9999',
      wadMapIsDefault: false,
    })
  })
})

describe('resolveWater', () => {
  it('reads the four keys the game uses', () => {
    const tree = parseMis(
      '.FASE0000 [ .DATOSFICHEROSMISION [ ] .WATER [ .BMP MAR01.BMP .BMPSRC MAR0SRC.BMP ' +
        '.BMPDST MAR0DST.BMP .VELINC 3 .ANGINC 315 .SININC 5 ] ]',
    )
    expect(resolveWater(tree)).toEqual({
      texture: 'MAR0DST.BMP',
      velInc: 3,
      angInc: 315,
      sinInc: 5,
    })
  })

  it('is null without the block or its texture, and 0 for a missing number', () => {
    expect(resolveWater(parseMis('.FASE0000 [ .XY [ 1 2 ] ]'))).toBeNull()
    expect(resolveWater(parseMis('.FASE0000 [ .WATER [ .VELINC 1 ] ]'))).toBeNull()
    expect(resolveWater(parseMis('.FASE0000 [ .WATER [ .BMPDST A.BMP .SININC 1 ] ]'))).toEqual({
      texture: 'A.BMP',
      velInc: 0,
      angInc: 0,
      sinInc: 1,
    })
  })
})

// @vitest-environment node
import { describe, it, expect } from 'vitest'

import { angleToDir, anmSpriteNames, dir8ToDir, initialSequence, parseAnm } from '../anm'

const SAMPLE = [
  '{',
  'NUM_SEQUENCES 2',
  '',
  'SEQUENCE "ANDAR",1,33,0',
  'NHOTSPOTS 1',
  '',
  'FRAME 2',
  'SPRITE "ALAN0000.RLE",-12,-41,0',
  'HOTSPOT 26,-21,2',
  'SIZESPRITE "ALAN0000.RLE",-11,-41,21,31,1',
  'HOTSPOT -28,-21,2',
  '',
  'CHAINSEQUENCE "DESENFUNDAR",1,0,2,"ANDAR","APUNTAR"',
  '',
  'FRAME 1',
  'SPRITE "DSPV0000.RLE",25,-19,3',
  '',
  '}',
].join('\r\n')

describe('parseAnm', () => {
  it('reads sequences, frames, sprites, hotspots and the unnamed fields', () => {
    const anm = parseAnm(SAMPLE)
    expect(anm.warnings).toEqual([])
    expect(anm.sequences.map((s) => [s.name, s.kind, s.unknown])).toEqual([
      ['ANDAR', 'loop', [33, 0]],
      ['DESENFUNDAR', 'chain', [0, 2]],
    ])
    const [walk, draw] = anm.sequences
    expect(walk!.hotspotCount).toBe(1)
    expect(walk!.frames[0]).toEqual([
      { name: 'ALAN0000.RLE', dx: -12, dy: -41, flags: 0, mirror: false, hotspots: [[26, -21, 2]] },
      {
        name: 'ALAN0000.RLE',
        dx: -11,
        dy: -41,
        flags: 1,
        mirror: true,
        size: [21, 31],
        hotspots: [[-28, -21, 2]],
      },
    ])
    expect(draw!.from).toBe('ANDAR')
    expect(draw!.to).toBe('APUNTAR')
    // Bit 0 of the last field is the mirror; bit 1 is kept as written.
    expect(draw!.frames[0]![0]).toMatchObject({ flags: 3, mirror: true })
    expect(anmSpriteNames(anm)).toEqual(['ALAN0000.RLE', 'DSPV0000.RLE'])
  })

  it('checks the declared counts', () => {
    expect(() => parseAnm('{\nSEQUENCE "A",2,0,0\nFRAME 1\nSPRITE "X.RLE",0,0,0\n}')).toThrow(
      'declares 2 frames, has 1',
    )
    expect(() => parseAnm('{\nSEQUENCE "A",1,0,0\nFRAME 2\nSPRITE "X.RLE",0,0,0\n}')).toThrow(
      'ANM:3: FRAME 2 has 1 sprites',
    )
    expect(() => parseAnm('{\nBOGUS 1\n}')).toThrow('ANM:2: unknown keyword BOGUS')
  })

  it('tolerates the quirks of the game files, with a warning', () => {
    const anm = parseAnm(
      '{\nNUM_SEQUENCES 3\nSEQUENCE "A",1,0,0\nNHOTSPOTS 1\nFRAME 1\nSPRITE "X.RLE",0,0,0\n}',
    )
    expect(anm.warnings).toEqual([
      'NUM_SEQUENCES 3, found 1 sequences',
      '1 sprites without the HOTSPOT their sequence declares',
    ])
  })
})

describe('initialSequence', () => {
  const anm = parseAnm(
    '{\nNLSEQUENCE "MUERTE",1,0,0\nFRAME 1\nSPRITE "M.RLE",0,0,0\n' +
      'NLSEQUENCE "REPOSO",1,0,0\nFRAME 1\nSPRITE "R.RLE",0,0,0\n}',
  )

  it('prefers REPOSO, then the first sequence', () => {
    expect(initialSequence(anm)?.name).toBe('REPOSO')
    expect(initialSequence(anm, ['CANONERO', 'REPOSO'])?.name).toBe('REPOSO')
    expect(initialSequence(anm, ['NADA'])?.name).toBe('MUERTE')
  })
})

describe('angleToDir', () => {
  it('maps degrees (0 east, clockwise) to 8 directions', () => {
    expect([0, 45, 90, 135, 180, 225, 270, 315].map((a) => angleToDir(a, 8))).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ])
    // Values in MAPA0000.MIS.
    expect(angleToDir(10, 8)).toBe(0)
    expect(angleToDir(30, 8)).toBe(1)
    expect(angleToDir(165, 8)).toBe(4)
    expect(angleToDir(220, 8)).toBe(5)
    expect(angleToDir(-60, 8)).toBe(7)
    expect(angleToDir(360, 8)).toBe(0)
  })

  it('works for any number of directions', () => {
    expect(angleToDir(-60, 24)).toBe(20)
    expect(angleToDir(220, 48)).toBe(29)
    expect(angleToDir(123, 1)).toBe(0)
    expect(dir8ToDir(2, 24)).toBe(6)
    expect(dir8ToDir(7, 48)).toBe(42)
  })
})

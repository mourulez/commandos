import { describe, it, expect } from 'vitest'

import { parseVol } from '../../src/formats/vol.ts'
import type { WadImage } from '../../src/formats/wad.ts'
import { buildSpriteIndex, MissingSpritesError } from '../spriteIndex.ts'

const image = (name: string): WadImage => ({
  name,
  kind: name.endsWith('.RLE') ? 'RLE' : 'BMP',
  width: 4,
  height: 4,
  unknown1: 3,
  unknown2: 0,
  bpp: 8,
  paletteId: 0,
  pixels: new Uint8Array(),
})

const vol = (...tiles: string[]) =>
  parseVol(
    [
      'MAPDIMXY 10,10',
      `POLY "P",0,0,0,0,0,${tiles.length}`,
      ...tiles.map((s) => `TILE 0,0,4,4,0,0,0,"${s}","   "`),
    ].join('\n'),
  )

describe('buildSpriteIndex', () => {
  it('counts visible, hidden and CHOQ uses per WAD image', () => {
    const index = buildSpriteIndex(
      [image('A.RLE'), image('-B.RLE'), image('C.BMP')],
      vol('A.RLE', 'A.RLE', '-B.RLE'),
      vol('A.RLE', 'GONE.RLE'),
    )
    expect(index.sprites['A.RLE']).toMatchObject({ visibleTiles: 2, hiddenTiles: 0, choqTiles: 1 })
    expect(index.sprites['-B.RLE']).toMatchObject({ visibleTiles: 0, hiddenTiles: 1 })
    expect(index.sprites['C.BMP']).toMatchObject({ visibleTiles: 0, kind: 'BMP' })
    expect(index.missing).toEqual({ hidden: [], choq: ['GONE.RLE'] })
  })

  it('tolerates missing hidden sprites but fails on missing drawn ones', () => {
    expect(buildSpriteIndex([image('A.RLE')], vol('A.RLE', '-X.RLE')).missing.hidden).toEqual([
      '-X.RLE',
    ])
    expect(() => buildSpriteIndex([image('A.RLE')], vol('A.RLE', 'Z.RLE', 'Y.RLE'))).toThrow(
      new MissingSpritesError(['Y.RLE', 'Z.RLE']),
    )
  })
})

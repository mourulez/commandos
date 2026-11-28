import { describe, it, expect } from 'vitest'

import { parseTransform, parseVol } from '../vol'

// Hand-written fragment in the VOL syntax (not copied from the game).
const SAMPLE = [
  '{',
  ';* comment line',
  'MAPDIMXY 300,200',
  'MAPTABPOLYS',
  '{',
  '\tPOLY "BASE",150,160,-10,5,4,2\t\t;Nombre,CentroX,...',
  '\tPOINT\t\t150,-160\t\t;Coord. X, Coord. Y',
  '\tPOINT\t\t150,160',
  '\tPOINT\t\t-150,160',
  '\tPOINT\t\t-150,-160',
  '\tEXTRAINFO\t\t0,0,0,0,0,0,0,0',
  '\tTILE         10,  -1,  40,  16,   0,   0, 0,"GRASS.BMP","   "',
  '\tTILE        200, 100,  30,  30,   5,   7, -20,"-RUBBLE.RLE","X L"',
  '\tPOLY "TREE01",100,90,0,150,0,1',
  '\tRADIO\t\t30',
  '\tTILE         80,  40,  50, 100,   0,   0, 20,"TREE.RLE","XY "',
  '\tPOLYRAMPA "NONAME",20,30,0,0,15,2,0',
  '\tPOINT\t\t5,0',
  '\tPOINT\t\t-5,0',
  '\tPOLYZOOM "ZOOM1",1,2,-3,19,7,1,0',
  '\tPOINT\t\t1,1',
  '}',
  'EXTRASPRITE "EXTRA.RLE"',
  '}',
].join('\r\n')

describe('parseVol', () => {
  it('reads map size, the three polygon kinds and their vertices', () => {
    const vol = parseVol(SAMPLE)
    expect(vol.mapWidth).toBe(300)
    expect(vol.mapHeight).toBe(200)
    expect(vol.polys.map((p) => [p.kind, p.name])).toEqual([
      ['POLY', 'BASE'],
      ['POLY', 'TREE01'],
      ['POLYRAMPA', 'NONAME'],
      ['POLYZOOM', 'ZOOM1'],
    ])
    const [base, tree, ramp, zoom] = vol.polys
    expect(base).toMatchObject({
      cx: 150,
      cy: 160,
      cz: -10,
      height: 5,
      extraInfo: [0, 0, 0, 0, 0, 0, 0, 0],
    })
    expect(base?.points).toEqual([
      [150, -160],
      [150, 160],
      [-150, 160],
      [-150, -160],
    ])
    expect(tree).toMatchObject({ radius: 30, height: 150, points: [] })
    expect(ramp).toMatchObject({
      height: 0,
      endHeight: 15,
      points: [
        [5, 0],
        [-5, 0],
      ],
    })
    expect(zoom).toMatchObject({ cz: -3, zoom: 19, height: 7, points: [[1, 1]] })
    expect(vol.extraSprites).toEqual(['EXTRA.RLE'])
  })

  it('reads tiles with raw coordinates, hidden marker and TRANSF', () => {
    const [base, tree] = parseVol(SAMPLE).polys
    expect(base?.tiles[0]).toEqual({
      x: 10,
      y: -1,
      width: 40,
      height: 16,
      offsetX: 0,
      offsetY: 0,
      brightness: 0,
      sprite: 'GRASS.BMP',
      hidden: false,
      transform: { flipX: false, flipY: false, light: false, raw: '   ' },
    })
    expect(base?.tiles[1]).toMatchObject({
      offsetX: 5,
      offsetY: 7,
      brightness: -20,
      sprite: '-RUBBLE.RLE',
      hidden: true,
      transform: { flipX: true, flipY: false, light: true },
    })
    expect(tree?.tiles[0]).toMatchObject({
      brightness: 20,
      transform: { flipX: true, flipY: true, light: false },
    })
  })

  it('fails when the declared vertex or tile counts do not match', () => {
    const broken = SAMPLE.replace(
      'POLY "TREE01",100,90,0,150,0,1',
      'POLY "TREE01",100,90,0,150,0,2',
    )
    expect(() => parseVol(broken)).toThrow(/TREE01.*2 tiles/)
  })

  it('fails on unknown keywords and malformed numbers, with the line number', () => {
    expect(() => parseVol('MAPDIMXY 1,1\nWHATEVER 3')).toThrow('VOL:2: unknown keyword WHATEVER')
    expect(() => parseVol('MAPDIMXY 1,x')).toThrow('VOL:1: expected a number')
  })
})

describe('parseTransform', () => {
  it('reads each flag by position only', () => {
    expect(parseTransform('X  ')).toMatchObject({ flipX: true, flipY: false, light: false })
    expect(parseTransform(' Y ')).toMatchObject({ flipX: false, flipY: true, light: false })
    expect(parseTransform('  L')).toMatchObject({ flipX: false, flipY: false, light: true })
    // A Y in the first position is not a vertical flip.
    expect(parseTransform('Y  ')).toMatchObject({ flipX: false, flipY: false })
  })
})

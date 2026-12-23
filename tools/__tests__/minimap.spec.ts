// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { VolFile, VolTile } from '../../src/formats/vol.ts'
import { reduce, renderMinimap } from '../minimap.ts'

const picture = (width: number, height: number, pixel: number[]) => ({
  width,
  height,
  rgba: Uint8Array.from(Array.from({ length: width * height }, () => pixel).flat()),
})

const tile = (sprite: string, over: Partial<VolTile> = {}): VolTile => ({
  x: 0,
  y: 0,
  width: 2,
  height: 2,
  offsetX: 0,
  offsetY: 0,
  brightness: 0,
  sprite,
  hidden: false,
  transform: { flipX: false, flipY: false, light: false, raw: '   ' },
  ...over,
})

describe('the minimap', () => {
  it('composes the shown tiles over black and leaves the hidden ones out', () => {
    const vol: VolFile = {
      mapWidth: 4,
      mapHeight: 2,
      polys: [
        {
          kind: 'POLY',
          name: 'BASE',
          cx: 0,
          cy: 0,
          cz: 0,
          height: 0,
          points: [],
          tiles: [tile('A'), tile('B', { x: 2, hidden: true })],
        },
      ],
      extraSprites: [],
    }
    const images = new Map([
      ['A', picture(2, 2, [200, 100, 50, 255])],
      ['B', picture(2, 2, [255, 255, 255, 255])],
    ])

    const map = renderMinimap(vol, images)

    expect([map.width, map.height]).toEqual([4, 2])
    expect(Array.from(map.rgba.slice(0, 4))).toEqual([200, 100, 50, 255])
    expect(Array.from(map.rgba.slice(8, 12))).toEqual([0, 0, 0, 255])
  })

  it('reduces by averaging', () => {
    const source = picture(2, 2, [0, 0, 0, 255])
    source.rgba.set([200, 100, 40, 255])

    expect(Array.from(reduce(source, 2).rgba)).toEqual([50, 25, 10, 255])
  })
})

import { describe, expect, it } from 'vitest'

import { Camera, TOUCH_MIN_PIXEL_SIZE } from '@/engine/map/camera'
import { maskLettering, menuFontSize, menuGrid } from '../menuGrid'
import { sharpFactor } from '../sharp'

describe('Menu lettering', () => {
  it('uses the entire original frame for layout and one game pixel per pixel at 1024 × 768', () => {
    const grid = menuGrid({ width: 1024, height: 768, pixelRatio: 1, coarse: false })
    expect(grid).toEqual({ layout: 1, pixel: 1 })
    expect(menuFontSize(41, grid)).toBe(41)
  })

  it.each([
    [1280, 720, 1, false],
    [2560, 1440, 1, false],
    [1536, 864, 1.25, false],
    [844, 390, 3, true],
    [915, 412, 2.625, true],
    [1180, 820, 2, true],
  ] as const)(
    'uses the base camera scale at %i × %i with DPR %f and touch %s',
    (width, height, pixelRatio, coarse) => {
      const camera = new Camera({ mapWidth: 4096, mapHeight: 4096 })
      camera.setViewport(width, height, {
        pixelRatio,
        minPixelSize: coarse ? TOUCH_MIN_PIXEL_SIZE : undefined,
      })
      const grid = menuGrid({ width, height, pixelRatio, coarse })
      expect(grid.pixel).toBeCloseTo(camera.baseZoom)
      expect(sharpFactor(grid.pixel, pixelRatio)).toBe(camera.renderScale)
      for (const size of [26, 41, 67]) {
        const px = menuFontSize(size, grid)
        expect(Number.isInteger(px)).toBe(true)
        expect(
          Math.abs(px * grid.pixel - Math.max(13 * grid.pixel, size * grid.layout)),
        ).toBeLessThanOrEqual(grid.pixel / 2 + 1e-6)
      }
    },
  )

  it('keeps the version legible on a short touch screen', () => {
    const grid = menuGrid({ width: 800, height: 360, pixelRatio: 2.625, coarse: true })
    expect(menuFontSize(26, grid)).toBe(13)
    expect(menuFontSize(41, grid)).toBe(14)
    expect(grid.pixel * 2.625).toBe(3.5)
  })

  it('leaves only solid or transparent pixels before scaling', () => {
    const data = new Uint8ClampedArray(
      [0, 1, 127, 128, 254, 255].flatMap((a) => [255, 255, 255, a]),
    )
    maskLettering(data)
    expect(Array.from(data.filter((_, i) => i % 4 === 3))).toEqual([0, 0, 0, 255, 255, 255])
  })
})

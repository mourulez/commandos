import { describe, it, expect } from 'vitest'

import { Camera, TOUCH_MIN_PIXEL_SIZE } from '../camera'

// MAPA0000 size.
const MAP = { mapWidth: 1453, mapHeight: 2450 }

/** Camera over a `w × h` CSS-pixel viewport with `ratio` device pixels per CSS pixel. */
function camera(w: number, h: number, ratio = 1, map = MAP, minPixelSize?: number) {
  const c = new Camera(map)
  c.setViewport(w, h, { pixelRatio: ratio, minPixelSize })
  c.centerOn(map.mapWidth / 2, map.mapHeight / 2)
  return c
}

/** Map rows the viewport shows. */
const rows = (c: Camera) => c.viewHeight / c.zoom

describe('Camera scale', () => {
  it('is a whole number of device pixels per map pixel', () => {
    for (const [w, h, ratio] of [
      [1024, 768, 1],
      [1180, 820, 2],
      [1536, 864, 1.25], // 1080p laptop at 125 %
      [915, 412, 2.625], // Android phone
    ] as const) {
      const c = camera(w, h, ratio)
      expect(Number.isInteger(c.scale)).toBe(true)
      expect(c.zoom).toBeCloseTo(c.scale / ratio)
    }
  })

  it("takes the whole scale closest to the game's 721 rows", () => {
    expect(camera(1024, 768).scale).toBe(1) // the original frame: 768 rows
    expect(camera(1280, 720).scale).toBe(1)
    const c = camera(2560, 1440)
    expect(c.scale).toBe(2)
    expect(rows(c)).toBe(720)
  })

  it('never draws a map pixel smaller than a CSS pixel: a phone shows fewer rows', () => {
    // iPhone 14 landscape: 721 rows would be 2 device pixels per map pixel, under a CSS pixel.
    const c = camera(844, 390, 3)
    expect(c.scale).toBe(3)
    expect(c.zoom).toBe(1)
    expect(rows(c)).toBe(390)
    expect(camera(915, 412, 2.625).scale).toBe(3) // rounded ratio
    expect(camera(1180, 820, 2).zoom).toBe(1) // iPad landscape
  })

  it('draws the map at the device ratio when the scale is whole', () => {
    for (const [w, h, ratio] of [
      [1280, 720, 1],
      [844, 390, 3],
      [915, 412, 2.625],
    ] as const) {
      const c = camera(w, h, ratio)
      expect(c.renderScale).toBe(c.scale)
      expect(c.resolution).toBe(ratio)
    }
  })

  describe('on a touch screen', () => {
    const touch = (w: number, h: number, ratio: number) =>
      camera(w, h, ratio, MAP, TOUCH_MIN_PIXEL_SIZE)

    it('draws a map pixel of TOUCH_MIN_PIXEL_SIZE CSS pixels, even if fractional', () => {
      // Android 915×412 at 2.625: 3.5 device pixels, between 3 (360 rows) and 4 (270 rows).
      const android = touch(915, 412, 2.625)
      expect(android.scale).toBe(3.5)
      expect(android.zoom).toBeCloseTo(TOUCH_MIN_PIXEL_SIZE)
      expect(Math.round(rows(android))).toBe(309)
      // iPhone 14 landscape: exactly 4 device pixels.
      const iphone = touch(844, 390, 3)
      expect(iphone.scale).toBe(4)
      expect(iphone.resolution).toBe(3)
    })

    it('draws a fractional scale on a bigger canvas, at a whole scale (sharp bilinear)', () => {
      const android = touch(915, 412, 2.625)
      expect(android.renderScale).toBe(4)
      // 4 canvas pixels per map pixel: 3 canvas pixels per CSS pixel, shrunk to 2.625.
      expect(android.resolution).toBeCloseTo(3)
      expect(android.zoom * android.resolution).toBeCloseTo(android.renderScale)
      const ipad = touch(1180, 820, 2)
      expect(ipad.scale).toBeCloseTo(8 / 3)
      expect(ipad.renderScale).toBe(3)
      expect(ipad.zoom * ipad.resolution).toBeCloseTo(3)
    })

    it('keeps the other limits whole: the map still covers the screen', () => {
      // A tall map pixel would need 1.33; covering the 1453 px map width needs 2.
      expect(touch(2600, 400, 1).scale).toBe(2)
    })
  })

  it('goes up a step when the map would leave bands', () => {
    // 1920×1080: at 1 the screen is wider than the map's 1453 px.
    expect(camera(1920, 1080).scale).toBe(2)
    // A map shorter than the screen.
    expect(camera(1024, 768, 1, { mapWidth: 3000, mapHeight: 600 }).scale).toBe(2)
  })

  it('keeps the scale when panning: there is no zoom', () => {
    const c = camera(1280, 720)
    const zoom = c.zoom
    c.panBy(300, -200)
    expect(c.zoom).toBe(zoom)
  })

  it('recomputes the scale and keeps the centre on resize (rotation)', () => {
    const c = camera(1280, 720)
    c.centerOn(700, 1300)
    c.setViewport(1180, 820, { pixelRatio: 2 })
    expect(c.scale).toBe(2)
    const [cx, cy] = c.screenToWorld(590, 410)
    expect(cx).toBeCloseTo(700)
    expect(cy).toBeCloseTo(1300)
  })
})

describe('Camera pan', () => {
  it('converts between screen and map pixels', () => {
    const c = camera(1280, 720)
    const [wx, wy] = c.screenToWorld(100, 50)
    const [sx, sy] = c.worldToScreen(wx, wy)
    expect(sx).toBeCloseTo(100)
    expect(sy).toBeCloseTo(50)
  })

  it('never shows empty bands, whatever the pan or viewport shape', () => {
    for (const [w, h, ratio] of [
      [1024, 768, 1],
      [844, 390, 3],
      [915, 412, 2.625],
      [1920, 1080, 1],
      [600, 1200, 1], // tall desktop window
    ] as const) {
      const c = camera(w, h, ratio)
      for (const [dx, dy] of [
        [1e6, 1e6],
        [-1e6, -1e6],
      ] as const) {
        c.panBy(dx, dy)
        const [left, top] = c.worldToScreen(0, 0)
        const [right, bottom] = c.worldToScreen(MAP.mapWidth, MAP.mapHeight)
        expect(left).toBeLessThanOrEqual(1e-9)
        expect(top).toBeLessThanOrEqual(1e-9)
        expect(right).toBeGreaterThanOrEqual(w - 1e-9)
        expect(bottom).toBeGreaterThanOrEqual(h - 1e-9)
      }
    }
  })
})

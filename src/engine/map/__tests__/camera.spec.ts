import { describe, it, expect } from 'vitest'

import { Camera, MAX_ZOOM_IN, TOUCH_MIN_PIXEL_SIZE } from '../camera'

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

  it('keeps the scale when panning', () => {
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

describe('Camera zoom (pinch)', () => {
  /** Asserts the map covers the whole viewport. */
  const expectNoBands = (c: Camera) => {
    const [left, top] = c.worldToScreen(0, 0)
    const [right, bottom] = c.worldToScreen(MAP.mapWidth, MAP.mapHeight)
    expect(left).toBeLessThanOrEqual(1e-9)
    expect(top).toBeLessThanOrEqual(1e-9)
    expect(right).toBeGreaterThanOrEqual(c.viewWidth - 1e-9)
    expect(bottom).toBeGreaterThanOrEqual(c.viewHeight - 1e-9)
  }

  it('starts at the base scale', () => {
    const c = camera(1280, 720)
    expect(c.zoom).toBe(c.baseZoom)
  })

  it('zooms in up to MAX_ZOOM_IN times the base scale', () => {
    const c = camera(915, 412, 2.625, MAP, TOUCH_MIN_PIXEL_SIZE)
    c.zoomAt(400, 200, 100)
    expect(c.zoom).toBeCloseTo(TOUCH_MIN_PIXEL_SIZE * MAX_ZOOM_IN)
    expect(c.maxZoom).toBeCloseTo(c.baseZoom * MAX_ZOOM_IN)
  })

  it('zooms out until the map just covers the screen, never further', () => {
    for (const [w, h, ratio] of [
      [1024, 768, 1], // the map width limits
      [844, 390, 3],
      [600, 1200, 1], // tall window: the map height limits
    ] as const) {
      const c = camera(w, h, ratio)
      c.zoomAt(w / 2, h / 2, 0.001)
      expect(c.zoom).toBeCloseTo(Math.max(w / MAP.mapWidth, h / MAP.mapHeight))
      for (const [dx, dy] of [
        [1e6, 1e6],
        [-1e6, -1e6],
      ] as const) {
        c.panBy(dx, dy)
        expectNoBands(c)
      }
    }
  })

  it('never zooms out past the base scale when the base already just covers the map', () => {
    // 1920×1080: the base is 2 because 1 would leave bands, so the limit is 1920 / 1453.
    const c = camera(1920, 1080)
    c.zoomAt(0, 0, 0.5)
    expect(c.zoom).toBeCloseTo(1920 / MAP.mapWidth)
    expect(c.minZoom).toBeLessThanOrEqual(c.baseZoom)
  })

  it('keeps the map point under the fingers still', () => {
    const c = camera(1280, 720)
    c.centerOn(700, 1300)
    const [wx, wy] = c.screenToWorld(300, 200)
    c.zoomAt(300, 200, 1.3)
    const [sx, sy] = c.worldToScreen(wx, wy)
    expect(sx).toBeCloseTo(300)
    expect(sy).toBeCloseTo(200)
  })

  it('draws any zoom at a whole number of canvas pixels per map pixel (sharp bilinear)', () => {
    for (const [w, h, ratio] of [
      [1280, 720, 1],
      [844, 390, 3],
      [915, 412, 2.625],
    ] as const) {
      const c = camera(w, h, ratio)
      for (const factor of [1.17, 0.83, 0.6]) {
        c.zoomAt(w / 2, h / 2, factor)
        expect(Number.isInteger(c.renderScale)).toBe(true)
        expect(c.renderScale).toBeGreaterThanOrEqual(1)
        expect(c.zoom * c.resolution).toBeCloseTo(c.renderScale)
        expect(c.resolution).toBeGreaterThanOrEqual(ratio - 1e-9) // never blurrier than the screen
      }
    }
  })

  it('goes back to the device ratio on a whole scale', () => {
    const c = camera(1280, 720) // base 1
    c.zoomAt(0, 0, 1.5) // 1.5: fractional
    expect(c.resolution).toBeCloseTo(2 / 1.5)
    c.zoomAt(0, 0, 1 / 1.5) // back to 1
    expect(c.scale).toBe(1)
    expect(c.resolution).toBe(1)
  })

  it("keeps the player's zoom relative to the base scale on resize (rotation)", () => {
    const c = camera(1280, 720)
    c.zoomAt(640, 360, 1.2)
    c.setViewport(1180, 820, { pixelRatio: 2 })
    expect(c.zoom / c.baseZoom).toBeCloseTo(1.2)
  })

  it('recovers the exact framing after temporary resizes, even at the edges and zoom limits', () => {
    const options = { pixelRatio: 2.625, minPixelSize: TOUCH_MIN_PIXEL_SIZE }
    for (const factor of [0.01, 0.63, 1.175, 2]) {
      for (const edge of [0, 1e6, 123.456]) {
        const c = camera(915, 412, options.pixelRatio, MAP, options.minPixelSize)
        c.zoomAt(304, 210, factor)
        c.moveTo(edge, edge)
        const framing = () => [c.x, c.y, c.zoom, c.resolution, c.renderScale]
        const before = framing()
        for (let i = 0; i < 3; i++) {
          c.setViewport(870, 340, options)
          c.setViewport(412, 915, options)
          expectNoBands(c)
          c.setViewport(1024, 420, options)
          expectNoBands(c)
          c.setViewport(915, 412, options)
          expect(framing()).toEqual(before)
        }
      }
    }
  })

  it('uses the new framing if the player moves the camera between resizes', () => {
    const c = camera(800, 360)
    c.moveTo(0, 0)
    c.setViewport(360, 800)
    c.panBy(-80, -400)
    const centre = c.screenToWorld(180, 400)
    c.setViewport(800, 360)
    expect(c.screenToWorld(400, 180)).toEqual(centre)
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

import { describe, it, expect } from 'vitest'

import { Camera, GAME_VISIBLE_ROWS } from '../camera'

// MAPA0000 size.
const MAP = { mapWidth: 1453, mapHeight: 2450 }

function camera(w: number, h: number, map = MAP) {
  const c = new Camera(map)
  c.setViewport(w, h)
  c.centerOn(map.mapWidth / 2, map.mapHeight / 2)
  return c
}

/** Map rows and columns the viewport shows. */
const visible = (c: Camera) => ({ rows: c.viewHeight / c.zoom, cols: c.viewWidth / c.zoom })

describe('Camera scale', () => {
  it("shows the game's 721 rows on 4:3, iPad and 16:9 screens", () => {
    for (const [w, h] of [
      [1024, 768], // the original 4:3 frame
      [1180, 820], // iPad landscape
      [1920, 1080], // desktop 16:9
    ] as const) {
      expect(visible(camera(w, h)).rows).toBeCloseTo(GAME_VISIBLE_ROWS)
    }
  })

  it('fills the width instead when 721 rows would leave bands (wide phone over a narrow map)', () => {
    // 844×390 (iPhone 14 landscape): 721 rows would need 1560 columns; the map has 1453.
    const v = visible(camera(844, 390))
    expect(v.cols).toBeCloseTo(1453)
    expect(v.rows).toBeLessThan(GAME_VISIBLE_ROWS)
    expect(v.rows).toBeCloseTo((390 * 1453) / 844)
  })

  it("fills the height for a map shorter than the game's rows", () => {
    const v = visible(camera(1024, 768, { mapWidth: 3000, mapHeight: 600 }))
    expect(v.rows).toBeCloseTo(600)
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
    c.setViewport(1180, 820)
    expect(visible(c).rows).toBeCloseTo(GAME_VISIBLE_ROWS)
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
    for (const [w, h] of [
      [1024, 768],
      [844, 390],
      [2400, 1080], // 20:9 phone, physical pixels
      [600, 1200], // tall desktop window
    ] as const) {
      const c = camera(w, h)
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

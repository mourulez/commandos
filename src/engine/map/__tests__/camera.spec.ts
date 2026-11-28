import { describe, it, expect } from 'vitest'

import { Camera } from '../camera'

function camera(view = { w: 400, h: 300 }) {
  const c = new Camera({ mapWidth: 1000, mapHeight: 2000, maxZoom: 4 })
  c.setViewport(view.w, view.h)
  c.centerOn(500, 1000)
  return c
}

describe('Camera', () => {
  it('converts between screen and map pixels', () => {
    const c = camera()
    c.zoomAt(0, 0, 2)
    const [wx, wy] = c.screenToWorld(100, 50)
    expect(c.worldToScreen(wx, wy)).toEqual([100, 50])
  })

  it('keeps the map point under the cursor still when zooming', () => {
    const c = camera()
    const before = c.screenToWorld(120, 80)
    c.zoomAt(120, 80, 1.7)
    const after = c.screenToWorld(120, 80)
    expect(after[0]).toBeCloseTo(before[0])
    expect(after[1]).toBeCloseTo(before[1])
  })

  it('limits zoom between "map covers the screen" and maxZoom', () => {
    const c = camera()
    c.zoomAt(0, 0, 0.0001)
    // 400×300 screen over a 1000×2000 map: the width is the limiting side.
    expect(c.zoom).toBeCloseTo(Math.max(400 / 1000, 300 / 2000))
    c.zoomAt(0, 0, 1000)
    expect(c.zoom).toBe(4)
  })

  it('never pans past the map edges', () => {
    const c = camera()
    c.panBy(1e6, 1e6)
    expect([c.x, c.y]).toEqual([0, 0])
    c.panBy(-1e6, -1e6)
    expect(c.x).toBeCloseTo(1000 - 400)
    expect(c.y).toBeCloseTo(2000 - 300)
  })

  it('never shows empty bands, whatever the zoom, pan or viewport shape', () => {
    for (const [w, h] of [
      [400, 300],
      [1600, 360], // very wide: the width limits
      [300, 1200], // very tall: the height limits
    ] as const) {
      const c = new Camera({ mapWidth: 1000, mapHeight: 2000, maxZoom: 4 })
      c.setViewport(w, h)
      c.zoomAt(w / 2, h / 2, 0.0001)
      for (const [dx, dy] of [
        [1e6, 1e6],
        [-1e6, -1e6],
      ] as const) {
        c.panBy(dx, dy)
        const [left, top] = c.worldToScreen(0, 0)
        const [right, bottom] = c.worldToScreen(1000, 2000)
        expect(left).toBeLessThanOrEqual(1e-9)
        expect(top).toBeLessThanOrEqual(1e-9)
        expect(right).toBeGreaterThanOrEqual(w - 1e-9)
        expect(bottom).toBeGreaterThanOrEqual(h - 1e-9)
      }
    }
  })

  it('still centres the map if maxZoom is too small to cover the screen', () => {
    const c = new Camera({ mapWidth: 100, mapHeight: 100, maxZoom: 2 })
    c.setViewport(400, 300) // covering would need zoom 4
    const [left] = c.worldToScreen(0, 0)
    const [right] = c.worldToScreen(100, 0)
    expect(left).toBeCloseTo(400 - right)
  })

  it('keeps the centre when the viewport is resized', () => {
    const c = camera()
    c.centerOn(500, 700)
    c.setViewport(800, 400)
    const [cx, cy] = c.screenToWorld(400, 200)
    expect(cx).toBeCloseTo(500)
    expect(cy).toBeCloseTo(700)
  })
})

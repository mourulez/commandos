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

  it('limits zoom between "whole map visible" and maxZoom', () => {
    const c = camera()
    c.zoomAt(0, 0, 0.0001)
    expect(c.zoom).toBeCloseTo(Math.min(400 / 1000, 300 / 2000))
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

  it('centres the map on an axis where it is smaller than the screen', () => {
    const c = camera()
    c.zoomAt(0, 0, 0.0001) // 0.15: map is 150 px wide on a 400 px screen
    const [left] = c.worldToScreen(0, 0)
    const [right] = c.worldToScreen(1000, 0)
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

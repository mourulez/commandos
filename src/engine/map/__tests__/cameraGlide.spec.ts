import { describe, it, expect } from 'vitest'

import { Camera } from '../camera'
import { CameraGlide, GLIDE_MS } from '../cameraGlide'

const MAP = { mapWidth: 1453, mapHeight: 2450 }

function camera() {
  const c = new Camera(MAP)
  c.setViewport(1024, 768)
  c.centerOn(MAP.mapWidth / 2, MAP.mapHeight / 2)
  return c
}

describe('Camera.centeredPosition', () => {
  it('centres the point, at the current zoom', () => {
    const c = camera()
    expect(c.centeredPosition(700, 1200)).toEqual([700 - 512 / c.zoom, 1200 - 384 / c.zoom])
  })

  it('stops at the map edges: no bands', () => {
    const c = camera()
    expect(c.centeredPosition(10, 10)).toEqual([0, 0])
    const [x, y] = c.centeredPosition(MAP.mapWidth, MAP.mapHeight)
    expect(x).toBeCloseTo(MAP.mapWidth - 1024 / c.zoom)
    expect(y).toBeCloseTo(MAP.mapHeight - 768 / c.zoom)
  })
})

describe('CameraGlide', () => {
  it('eases to the point in GLIDE_MS and stops there', () => {
    const c = camera()
    const glide = new CameraGlide()
    const [x0, y0] = [c.x, c.y]
    glide.start(c, 300, 600)
    expect(glide.active).toBe(true)
    glide.update(c, GLIDE_MS / 2)
    const [tx, ty] = c.centeredPosition(300, 600)
    // Ease out: past halfway at half time, not there yet.
    expect((c.x - x0) / (tx - x0)).toBeGreaterThan(0.5)
    expect((c.y - y0) / (ty - y0)).toBeLessThan(1)
    glide.update(c, GLIDE_MS)
    expect([c.x, c.y]).toEqual([tx, ty])
    expect(glide.active).toBe(false)
    expect(glide.update(c, 16)).toBe(false)
  })

  it('keeps the zoom and never shows a band', () => {
    const c = camera()
    const zoom = c.zoom
    const glide = new CameraGlide()
    glide.start(c, 0, MAP.mapHeight)
    for (let t = 0; t < GLIDE_MS; t += 16) {
      glide.update(c, 16)
      expect(c.x).toBeGreaterThanOrEqual(0)
      expect(c.y + 768 / c.zoom).toBeLessThanOrEqual(MAP.mapHeight + 1e-9)
    }
    expect(c.zoom).toBe(zoom)
  })

  it('stops when cancelled', () => {
    const c = camera()
    const glide = new CameraGlide()
    glide.start(c, 300, 600)
    glide.cancel()
    const before = [c.x, c.y]
    expect(glide.update(c, 100)).toBe(false)
    expect([c.x, c.y]).toEqual(before)
  })
})

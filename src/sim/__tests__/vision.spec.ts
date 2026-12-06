import { describe, expect, it } from 'vitest'

import { coneWedges, coneZone, createVision, MAX_WEDGES, visionCone } from '../vision'

const params = { range: 800, aperture: 70, head: 0, height: 150, eyes: 29, turn: 90 }
const viewer = { x: 100, y: 200, z: 10, angle: 90 }

describe('visionCone', () => {
  it('starts at the eyes, looks where the body and the head do, and ends the near zone halfway', () => {
    const cone = visionCone(viewer, createVision({ ...params, head: 300 }))
    expect(cone).toEqual({ x: 100, y: 200, z: 39, angle: 30, range: 800, aperture: 70, near: 400 })
  })

  it('follows the current range and opening, not the base ones', () => {
    const vision = createVision(params)
    vision.range = 1600
    vision.aperture = 35
    const cone = visionCone(viewer, vision)
    expect([cone.range, cone.aperture, cone.near]).toEqual([1600, 35, 800])
    expect([vision.baseRange, vision.baseAperture]).toEqual([800, 70])
  })
})

describe('coneWedges', () => {
  const cone = (angle: number, aperture: number) =>
    visionCone({ ...viewer, angle }, createVision({ ...params, aperture }))

  it('keeps an opening under 90° in one slice', () => {
    expect(coneWedges(cone(90, 70))).toEqual([{ angle: 90, aperture: 70 }])
  })

  it('cuts a wider one into 90° slices from the left edge and the rest (FUN_005f9600)', () => {
    expect(coneWedges(cone(0, 200))).toEqual([
      { angle: 305, aperture: 90 },
      { angle: 35, aperture: 90 },
      { angle: 90, aperture: 20 },
    ])
    expect(coneWedges(cone(0, 180))).toEqual([
      { angle: 315, aperture: 90 },
      { angle: 45, aperture: 90 },
    ])
  })

  it('never makes more than the game keeps', () => {
    expect(coneWedges(cone(0, 360 * 4)).length).toBe(MAX_WEDGES)
  })
})

describe('coneZone', () => {
  // Looking south (+y), 70° wide, 800 deep.
  const cone = visionCone(viewer, createVision(params))
  const tan = Math.tan((35 * Math.PI) / 180)

  it('splits the triangle at half the range in depth, not in distance', () => {
    expect(coneZone(cone, 100, 200)).toBe('near')
    expect(coneZone(cone, 100, 600)).toBe('near')
    expect(coneZone(cone, 100, 601)).toBe('far')
    // At the near line's edge the distance is over 400, the depth is 400.
    expect(coneZone(cone, 100 + 400 * tan - 1, 600)).toBe('near')
    expect(coneZone(cone, 100, 1000)).toBe('far')
    expect(coneZone(cone, 100, 1001)).toBeNull()
  })

  it('has a straight far edge: its corners are in, past the range in distance', () => {
    expect(coneZone(cone, 100 + 800 * tan - 1, 999)).toBe('far')
    expect(coneZone(cone, 100 + 800 * tan + 2, 999)).toBeNull()
    expect(coneZone(cone, 100, 100)).toBeNull()
  })
})

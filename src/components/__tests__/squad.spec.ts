import { describe, it, expect } from 'vitest'

import {
  activationMs,
  energyBarRows,
  portraitFrame,
  portraitScale,
  PORTRAIT_FRAME_MS,
} from '../squad'

describe('energyBarRows', () => {
  it('is the whole bar at full energy', () => {
    expect(energyBarRows(200, 200, 37)).toBe(37)
    expect(energyBarRows(130, 130, 37)).toBe(37)
  })

  it('truncates the percentage, then the rows, as FUN_0060c670', () => {
    // 99/200 → 49 % → 49·37/100 = 18.13 → 18.
    expect(energyBarRows(99, 200, 37)).toBe(18)
    // 1/130 → 0 % → no bar, though there is energy left.
    expect(energyBarRows(1, 130, 37)).toBe(0)
    // 3/100 → 3 % → 1.11 → 1 row.
    expect(energyBarRows(3, 100, 37)).toBe(1)
  })

  it('is empty without energy, or without a most', () => {
    expect(energyBarRows(0, 200, 37)).toBe(0)
    expect(energyBarRows(-5, 200, 37)).toBe(0)
    expect(energyBarRows(10, 0, 37)).toBe(0)
  })
})

describe('portraitFrame', () => {
  const portraits = { activation: [0, 1, 2, 3, 4, 5, 6, 7, 6, 5], dead: 9 }
  const at = (selected: boolean, sinceSelected: number, dead = false) =>
    portraitFrame(portraits, { selected, sinceSelected, dead })

  it('is the black and white one while not selected', () => {
    expect(at(false, 1000)).toBe(0)
  })

  it('plays the animation once selected, and stays on its last portrait', () => {
    expect(at(true, 0)).toBe(0)
    expect(at(true, PORTRAIT_FRAME_MS * 3 + 1)).toBe(3)
    expect(at(true, PORTRAIT_FRAME_MS * 8)).toBe(6)
    expect(at(true, activationMs(portraits.activation) + 5000)).toBe(5)
  })

  it('is the dead one, selected or not', () => {
    expect(at(true, 100, true)).toBe(9)
    expect(at(false, 0, true)).toBe(9)
  })
})

describe('portraitScale', () => {
  const desktop = { width: 1920, height: 1080, pixelRatio: 1, coarse: false }
  const phone = { width: 915, height: 412, pixelRatio: 2.625, coarse: true }

  it("is the map's scale on a desktop: 1:1 at 1080p, 2 at 1440p", () => {
    expect(portraitScale(desktop, 3, 44, 900, 0)).toBe(1)
    expect(portraitScale({ ...desktop, width: 2560, height: 1440 }, 3, 44, 1300, 0)).toBe(2)
  })

  it('is a whole number of device pixels on a phone, about 4/3 of a CSS pixel', () => {
    const u = portraitScale(phone, 3, 44, 320, 0)
    expect(Number.isInteger(u * phone.pixelRatio)).toBe(true)
    expect(u).toBeCloseTo(4 / 2.625)
  })

  it('shrinks so that the whole stack fits, never under a device pixel', () => {
    const u = portraitScale(phone, 5, 44, 300, 0)
    expect(5 * 44 * u).toBeLessThanOrEqual(300)
    expect(Number.isInteger(u * phone.pixelRatio)).toBe(true)
    expect(portraitScale(phone, 20, 44, 100, 0)).toBe(1 / phone.pixelRatio)
  })
})

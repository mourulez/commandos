import { describe, it, expect } from 'vitest'

import {
  activationMs,
  energyBarRows,
  portraitFrame,
  MOST_VERBS,
  stackScale,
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

describe('stackScale', () => {
  /** The verbs' column of a screen `height` CSS px tall, margins of 12 (and the safe area's). */
  const verbs = (height: number, bottomInset = 0) => ({
    count: MOST_VERBS,
    available: height - 12 - Math.max(12, bottomInset),
  })
  const screen = (width: number, height: number, pixelRatio: number, coarse: boolean) => ({
    width,
    height,
    pixelRatio,
    coarse,
  })
  /** The card's height in CSS px. */
  const card = (s: ReturnType<typeof screen>, bottomInset = 0) =>
    48 * stackScale(s, [verbs(s.height, bottomInset)])

  it('on a desktop, 2 CSS px a pixel wherever 7 verbs fit', () => {
    expect(card(screen(1920, 1080, 1, false))).toBe(96)
    expect(card(screen(1280, 800, 1, false))).toBe(96)
    expect(card(screen(1280, 732, 1, false))).toBe(96)
    expect(card(screen(1280, 720, 1, false))).toBeCloseTo((696 * 48) / 354)
    expect(card(screen(2560, 1440, 1, false))).toBe(96)
  })

  it("on an iPad, the portraits' size of a touch screen: 4/3 in whole device pixels", () => {
    expect(card(screen(1024, 768, 2, true))).toBe(72)
  })

  it('fits seven square verbs and exactly six gaps between the safe margins', () => {
    const height = 7 * 48 + 6 * 3
    expect(card(screen(800, 360, 3, true))).toBeCloseTo((336 * 48) / height)
    expect(card(screen(919, 423, 3, true))).toBeCloseTo((399 * 48) / height)
    expect(card(screen(852, 393, 3, true), 21)).toBeCloseTo((360 * 48) / height)
    expect(card(screen(915, 412, 2.625, true))).toBeCloseTo((388 * 48) / height)
  })

  it('rounds the upper limit to whole device pixels but fits even a short low-DPI window', () => {
    // 4/3 × 2.625 = 3.5 device pixels: 4 of them.
    const tall = screen(2000, 2000, 2.625, true)
    expect(stackScale(tall, [verbs(2000)]) * tall.pixelRatio).toBe(4)
    expect(card(screen(640, 320, 1, false))).toBeCloseTo((296 * 48) / 354)
  })

  it('makes every stack fit: the portraits under the toolbar too', () => {
    const s = screen(800, 360, 3, true)
    const portraits = { count: 6, available: 336 - 56 }
    expect(stackScale(s, [verbs(360), portraits])).toBeCloseTo(280 / (6 * 48 + 5 * 3))
    expect(stackScale(s, [verbs(360), { ...portraits, count: 5 }])).toBeCloseTo(336 / 354)
    expect(stackScale(s, [{ count: 1, available: 48 }])).toBe(1)
  })
})

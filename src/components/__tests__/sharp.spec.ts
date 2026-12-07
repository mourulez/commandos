import { describe, it, expect } from 'vitest'

import { sharpFactor, upscaled } from '../sharp'

describe('sharpFactor', () => {
  it('is the device pixels per pixel, rounded up', () => {
    // 57 px cards of 48 pixels on a ×3 phone: 3.56 device px a pixel, blown up ×4.
    expect(sharpFactor(57 / 48, 3)).toBe(4)
    expect(sharpFactor(1.5, 2)).toBe(3)
    expect(sharpFactor(2, 1)).toBe(2)
  })

  it('takes a hair under a whole number as that number', () => {
    expect(sharpFactor(1 / 3, 3)).toBe(1)
    expect(sharpFactor(4 / 2.625, 2.625)).toBe(4)
  })

  it('is never under 1', () => {
    expect(sharpFactor(0.2, 1)).toBe(1)
  })
})

describe('upscaled', () => {
  it('leaves an image as it is at factor 1', async () => {
    expect(await upscaled('/marco.png', 1)).toBe('/marco.png')
  })
})

import { describe, expect, it } from 'vitest'

import ui from '@assets/ui/ui.json'
import { LENS_RADIUS, lensOffset, RETICLE_RADIUS, Scope, SCOPE_DOUBLE_TAP_MS } from '../scope'

const VIEW = { width: 800, height: 360, zoom: 4 / 3 }

function shown() {
  const scope = new Scope()
  scope.update(true, VIEW)
  return scope
}

describe('the lens (docs/motor/mirilla.md §1.3, §3.5 test 14)', () => {
  it('shows at x pixels from its centre the map at d(x)', () => {
    const table: [number, number][] = [
      [0, 0],
      [5, 2.23],
      [10, 4.5],
      [20, 9.33],
      [30, 15.12],
      [39, 24.01],
      [40, 28],
    ]
    for (const [x, d] of table) {
      expect(lensOffset(x)).toBeCloseTo(d, 1)
      expect(lensOffset(-x)).toBeCloseTo(-d, 1)
    }
  })

  it('magnifies 2.24 times at its centre, and squeezes less of the map in the shorter rows', () => {
    expect(1 / lensOffset(1)).toBeCloseTo(2.24, 2)
    // Row 24: half its width is 32, and shows 0.7 of it.
    expect(lensOffset(32, 24)).toBeCloseTo(22.4)
    expect(lensOffset(0, LENS_RADIUS)).toBe(0)
  })

  it('has the reticle of the game over it, centred and wider than the lens', () => {
    expect(ui.reticle).toEqual({
      file: 'cursors/C_MIRILL.png',
      width: 95,
      height: 95,
      hotspot: [RETICLE_RADIUS, RETICLE_RADIUS],
    })
  })
})

describe('the scope on the screen (OURS, §3.1 and §3.5 test 13)', () => {
  it('comes out in the middle of the screen each time, not blocked, and only while the rifle is out', () => {
    const scope = new Scope()
    scope.update(false, VIEW)
    expect(scope.hits(400, 180)).toBe(false)
    scope.update(true, VIEW)
    expect([scope.x, scope.y, scope.shown]).toEqual([400, 180, true])
    scope.take(400, 180)
    scope.dragBy(50, 20)
    scope.blocked = true
    scope.update(true, VIEW)
    expect([scope.x, scope.y, scope.blocked]).toEqual([450, 200, true])
    scope.update(false, VIEW)
    expect(scope.hits(450, 200)).toBe(false)
    scope.update(true, VIEW)
    expect([scope.x, scope.y, scope.blocked]).toEqual([400, 180, false])
  })

  it('is taken by its ring, and never by less than on a phone', () => {
    const scope = shown()
    const ring = RETICLE_RADIUS * VIEW.zoom
    expect(scope.hits(400 + ring - 1, 180)).toBe(true)
    expect(scope.hits(400 + ring + 1, 180)).toBe(false)
    scope.update(true, { ...VIEW, zoom: 0.5 })
    expect(scope.hits(400 + 53, 180)).toBe(true)
    expect(scope.hits(400 + 54, 180)).toBe(false)
  })

  it('keeps its centre on the screen when dragged and when the screen shrinks', () => {
    const scope = shown()
    scope.take(400, 180)
    scope.dragBy(-1000, 1000)
    expect([scope.x, scope.y]).toEqual([0, 360])
    scope.take(0, 360)
    scope.dragBy(790, 0)
    scope.update(true, { ...VIEW, width: 640, height: 300 })
    expect([scope.x, scope.y]).toEqual([640, 300])
  })

  it('taken by its edge and pushed past the screen, it comes back at the same distance', () => {
    const scope = shown()
    expect(scope.take(430, 180)).toBe(true)
    for (let i = 0; i < 38; i++) scope.dragBy(-11, 0)
    // The finger is at x 12, 30 px to the right of a centre that would be at -18.
    expect(scope.x).toBe(0)
    scope.dragBy(10, 0)
    expect(scope.x).toBe(0)
    scope.dragBy(78, 0)
    expect([scope.x, scope.y]).toEqual([70, 180])
    // Taken again, it starts from where it is.
    scope.dragBy(-500, 0)
    expect(scope.take(20, 180)).toBe(true)
    scope.dragBy(5, 0)
    expect(scope.x).toBe(5)
  })

  it('a tap while it is not there does nothing', () => {
    const scope = new Scope()
    scope.update(false, VIEW)
    expect(scope.tap(400, 180, 1000)).toBe('none')
    expect(scope.tap(400, 180, 1100)).toBe('none')
  })

  it('a double tap on it is one shot; a lone tap or a slow second one, nothing', () => {
    const scope = shown()
    expect(scope.tap(400, 180, 1000)).toBe('none')
    expect(scope.tap(400, 180, 1001 + SCOPE_DOUBLE_TAP_MS)).toBe('none')
    // By the edge too: what it shoots at is its centre, which does not move.
    expect(scope.tap(440, 190, 1200 + SCOPE_DOUBLE_TAP_MS)).toBe('fire')
    expect([scope.x, scope.y]).toEqual([400, 180])
    // The third is the first of another pair.
    expect(scope.tap(400, 180, 1300 + SCOPE_DOUBLE_TAP_MS)).toBe('none')
    expect(scope.tap(400, 180, 1400 + SCOPE_DOUBLE_TAP_MS)).toBe('fire')
  })

  it('red, a double tap on it does not shoot; the colour is the one drawn at the second tap', () => {
    const scope = shown()
    scope.blocked = true
    expect(scope.tap(400, 180, 1000)).toBe('none')
    expect(scope.tap(400, 180, 1100)).toBe('refused')
    // Red at the first tap, normal at the second one; and the other way round.
    expect(scope.tap(400, 180, 2000)).toBe('none')
    scope.blocked = false
    expect(scope.tap(400, 180, 2100)).toBe('fire')
    expect(scope.tap(400, 180, 3000)).toBe('none')
    scope.blocked = true
    expect(scope.tap(400, 180, 3100)).toBe('refused')
  })

  it('a tap off it takes it there and is not half a double tap', () => {
    const scope = shown()
    expect(scope.tap(400, 180, 1000)).toBe('none')
    expect(scope.tap(100, 100, 1100)).toBe('moved')
    expect([scope.x, scope.y]).toEqual([100, 100])
    expect(scope.tap(100, 100, 1200)).toBe('none')
    expect(scope.tap(100, 100, 1300)).toBe('fire')
  })

  it('a drag between two taps breaks the pair', () => {
    const scope = shown()
    expect(scope.tap(400, 180, 1000)).toBe('none')
    scope.take(400, 180)
    scope.dragBy(5, 0)
    expect(scope.tap(400, 180, 1200)).toBe('none')
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'

import { Camera } from '../camera'
import { attachCameraInput } from '../cameraInput'

function setup(desktop = true) {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: desktop && query === '(pointer: fine)',
  }))
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => new DOMRect(30, 40, 800, 600)
  const camera = new Camera({ mapWidth: 1600, mapHeight: 1800 })
  camera.setViewport(800, 600)
  camera.centerOn(800, 900)
  const events = {
    onChange: vi.fn<() => void>(),
    onZoomEnd: vi.fn<() => void>(),
    onUserMove: vi.fn<() => void>(),
    onTap: vi.fn<(x: number, y: number) => void>(),
    onLongPress: vi.fn<(x: number, y: number) => void>(),
  }
  const detach = attachCameraInput(canvas, camera, events)
  function wheel(deltaY: number, deltaMode = 0) {
    const event = new WheelEvent('wheel', {
      deltaY,
      deltaMode,
      cancelable: true,
      clientX: 230,
      clientY: 190,
    })
    canvas.dispatchEvent(event)
    return event.defaultPrevented
  }
  return { camera, canvas, wheel, events, detach }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('discards a cancelled touch and any gesture interrupted by the pause menu', () => {
  const { canvas, camera, events, detach } = setup(false)
  const finger = { pointerId: 7, pointerType: 'touch', clientX: 40, clientY: 80 }
  canvas.dispatchEvent(new PointerEvent('pointerdown', finger))
  canvas.dispatchEvent(new PointerEvent('pointercancel', finger))
  canvas.dispatchEvent(new PointerEvent('pointerdown', finger))
  detach()
  vi.advanceTimersByTime(1000)
  const finish = attachCameraInput(canvas, camera, events)
  canvas.dispatchEvent(new PointerEvent('pointermove', { ...finger, clientX: 300 }))
  canvas.dispatchEvent(new PointerEvent('pointerup', finger))
  expect(events.onChange).not.toHaveBeenCalled()
  expect(events.onLongPress).not.toHaveBeenCalled()
  expect(events.onTap).not.toHaveBeenCalled()
  canvas.dispatchEvent(new PointerEvent('pointerdown', finger))
  canvas.dispatchEvent(new PointerEvent('pointerup', finger))
  expect(events.onTap).toHaveBeenCalledOnce()
  finish()
})

describe('Desktop camera wheel', () => {
  it('anchors zoom at the cursor with reversible pixel, line and page steps', () => {
    const { camera, wheel, events } = setup()
    const [x, y] = camera.screenToWorld(200, 150)
    expect(wheel(-100)).toBe(true)
    expect(camera.zoom).toBeCloseTo(camera.baseZoom * 1.1)
    const [sx, sy] = camera.worldToScreen(x, y)
    expect(sx).toBeCloseTo(200)
    expect(sy).toBeCloseTo(150)
    expect(events.onUserMove).toHaveBeenCalledOnce()
    expect(events.onChange).toHaveBeenCalledOnce()
    wheel(3, WheelEvent.DOM_DELTA_LINE)
    expect(camera.zoom).toBeCloseTo(camera.baseZoom)
    wheel(-1, WheelEvent.DOM_DELTA_PAGE)
    wheel(25)
    wheel(75)
    expect(camera.zoom).toBeCloseTo(camera.baseZoom)
  })

  it('uses the pinch limits and applies the sharp resolution once per burst', () => {
    const { camera, wheel, events, detach } = setup()
    wheel(-10000)
    expect(camera.zoom).toBe(camera.maxZoom)
    vi.advanceTimersByTime(80)
    wheel(10000)
    expect(camera.zoom).toBe(camera.minZoom)
    vi.advanceTimersByTime(80)
    expect(events.onZoomEnd).not.toHaveBeenCalled()
    vi.advanceTimersByTime(100)
    expect(events.onZoomEnd).toHaveBeenCalledOnce()
    wheel(-100)
    detach()
    expect(wheel(-100)).toBe(false)
    vi.advanceTimersByTime(500)
    expect(events.onZoomEnd).toHaveBeenCalledOnce()
  })

  it('never sends a pending mouse order when using the wheel', () => {
    const { canvas, wheel, events } = setup()
    const pointer = { pointerId: 1, pointerType: 'mouse', button: 0 }
    canvas.dispatchEvent(new PointerEvent('pointerdown', pointer))
    wheel(-100)
    canvas.dispatchEvent(new PointerEvent('pointerup', pointer))
    expect(events.onTap).not.toHaveBeenCalled()
  })

  it('keeps coarse-pointer devices on pinch zoom only', () => {
    const { camera, canvas, wheel, events } = setup(false)
    expect(wheel(-100)).toBe(true)
    expect(camera.zoom).toBe(camera.baseZoom)
    expect(events.onChange).not.toHaveBeenCalled()
    function touch(type: string, pointerId: number, clientX: number) {
      canvas.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId, clientX }))
    }
    touch('pointerdown', 1, 200)
    touch('pointerdown', 2, 400)
    touch('pointermove', 2, 420)
    touch('pointerup', 2, 420)
    expect(camera.zoom).toBeCloseTo(camera.baseZoom * 1.1)
    expect(events.onZoomEnd).toHaveBeenCalledOnce()
  })
})

describe('What a finger takes over the map (the scope lens)', () => {
  /** A thing of 50 px around (200, 150) of the canvas, which follows the drag. */
  function withThing() {
    const base = setup(false)
    base.detach()
    const thing = { x: 200, y: 150 }
    const onDrag = vi.fn<(dx: number, dy: number) => void>((dx, dy) => {
      thing.x += dx
      thing.y += dy
    })
    const detach = attachCameraInput(base.canvas, base.camera, {
      ...base.events,
      grab: { take: (x, y) => Math.hypot(x - thing.x, y - thing.y) <= 50, onDrag },
    })
    const touch = (type: string, x: number, y: number, pointerId = 1) =>
      base.canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId,
          pointerType: 'touch',
          clientX: 30 + x,
          clientY: 40 + y,
        }),
      )
    return { ...base, thing, onDrag, detach, touch, at: () => [base.camera.x, base.camera.y] }
  }

  it('dragging it from inside, by its edge too, moves it without a jump and not the map', () => {
    const { thing, touch, at, events } = withThing()
    const before = at()
    touch('pointerdown', 240, 150)
    touch('pointermove', 245, 150)
    expect(thing).toEqual({ x: 200, y: 150 })
    touch('pointermove', 260, 150)
    touch('pointermove', 300, 170)
    touch('pointerup', 300, 170)
    expect(thing).toEqual({ x: 255, y: 170 })
    expect(at()).toEqual(before)
    for (const event of [events.onChange, events.onUserMove, events.onTap, events.onLongPress])
      expect(event).not.toHaveBeenCalled()
  })

  it('dragging from outside moves the map and not it, though the finger goes over it', () => {
    const { thing, touch, at, camera } = withThing()
    const [x, y] = at()
    touch('pointerdown', 400, 150)
    touch('pointermove', 300, 150)
    touch('pointermove', 200, 150)
    touch('pointerup', 200, 150)
    expect(thing).toEqual({ x: 200, y: 150 })
    expect(at()).toEqual([x! + 200 / camera.zoom, y])
  })

  it('a second finger lets go of it: a pinch, wherever the fingers are', () => {
    const { onDrag, touch, camera, events } = withThing()
    touch('pointerdown', 200, 150)
    touch('pointermove', 220, 150)
    expect(onDrag).toHaveBeenCalledOnce()
    touch('pointerdown', 420, 150, 2)
    touch('pointermove', 440, 150, 2)
    expect(camera.zoom).toBeCloseTo(camera.baseZoom * 1.1)
    // The finger that is left moves the map, as after any pinch.
    touch('pointerup', 440, 150, 2)
    events.onChange.mockClear()
    touch('pointermove', 230, 150)
    expect(onDrag).toHaveBeenCalledOnce()
    expect(events.onChange).toHaveBeenCalledOnce()
  })

  it('a press on it is a tap; held, it is no long press but moves it at once', () => {
    const { thing, touch, events } = withThing()
    touch('pointerdown', 200, 150)
    touch('pointerup', 200, 150)
    expect(events.onTap).toHaveBeenCalledExactlyOnceWith(200, 150)
    touch('pointerdown', 200, 150)
    vi.advanceTimersByTime(1000)
    touch('pointermove', 203, 150)
    touch('pointerup', 203, 150)
    expect(thing).toEqual({ x: 203, y: 150 })
    expect(events.onLongPress).not.toHaveBeenCalled()
    expect(events.onTap).toHaveBeenCalledOnce()
  })

  it('the pause lets go of it', () => {
    const { onDrag, touch, detach, canvas, camera, events } = withThing()
    touch('pointerdown', 200, 150)
    touch('pointermove', 230, 150)
    detach()
    onDrag.mockClear()
    const finish = attachCameraInput(canvas, camera, {
      ...events,
      grab: { take: () => true, onDrag },
    })
    touch('pointermove', 300, 150)
    touch('pointerup', 300, 150)
    expect(onDrag).not.toHaveBeenCalled()
    expect(events.onTap).not.toHaveBeenCalled()
    finish()
  })
})

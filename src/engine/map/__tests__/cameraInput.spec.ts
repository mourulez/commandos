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

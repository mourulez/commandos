// Pointer input for the camera: one finger (or mouse) drags, two fingers pinch, the wheel zooms.
// Native DOM events on the canvas: they cover the empty areas too, and the coordinates are CSS
// pixels, the same units as `app.screen`.

import type { Camera } from './camera'

export interface CameraInputOptions {
  /** Called after every camera change. */
  onChange: () => void
  /** A short press without movement, in CSS pixels relative to the canvas. */
  onTap?: (x: number, y: number) => void
}

/** Movement (CSS px) under which a press still counts as a tap. */
const TAP_SLOP = 8
const TAP_MAX_MS = 500
/** Zoom per wheel pixel; exponential so zooming in and out are symmetric. */
const WHEEL_ZOOM_SPEED = 0.0015

export function attachCameraInput(
  element: HTMLElement,
  camera: Camera,
  { onChange, onTap }: CameraInputOptions,
): () => void {
  const pointers = new Map<number, { x: number; y: number }>()
  // Tap tracking: only a gesture that never had a second pointer and never moved is a tap.
  let tap: { id: number; x: number; y: number; time: number } | null = null

  const local = (e: PointerEvent | WheelEvent) => {
    const rect = element.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  // Centroid and spread of the active pointers.
  const gesture = () => {
    const points = [...pointers.values()]
    const cx = points.reduce((s, p) => s + p.x, 0) / points.length
    const cy = points.reduce((s, p) => s + p.y, 0) / points.length
    const [a, b] = points
    const spread = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
    return { cx, cy, spread }
  }

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    element.setPointerCapture?.(e.pointerId)
    const p = local(e)
    pointers.set(e.pointerId, p)
    tap = pointers.size === 1 ? { id: e.pointerId, ...p, time: performance.now() } : null
  }

  const onPointerMove = (e: PointerEvent) => {
    const previous = pointers.get(e.pointerId)
    if (!previous) return
    const before = gesture()
    const p = local(e)
    pointers.set(e.pointerId, p)
    const after = gesture()

    if (tap && Math.hypot(p.x - tap.x, p.y - tap.y) > TAP_SLOP) tap = null
    if (tap) return // still within the tap slop: do not nudge the map

    if (pointers.size >= 2 && before.spread > 0 && after.spread > 0) {
      camera.zoomAt(before.cx, before.cy, after.spread / before.spread)
    }
    camera.panBy(after.cx - before.cx, after.cy - before.cy)
    onChange()
  }

  const onPointerUp = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return
    if (tap && tap.id === e.pointerId && performance.now() - tap.time <= TAP_MAX_MS) {
      onTap?.(tap.x, tap.y)
    }
    tap = null
  }

  const onWheel = (e: WheelEvent) => {
    e.preventDefault() // the page must not scroll or zoom
    const p = local(e)
    // deltaMode 1 = lines (Firefox), roughly 16 px each.
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
    camera.zoomAt(p.x, p.y, Math.exp(-delta * WHEEL_ZOOM_SPEED))
    onChange()
  }

  element.addEventListener('pointerdown', onPointerDown)
  element.addEventListener('pointermove', onPointerMove)
  element.addEventListener('pointerup', onPointerUp)
  element.addEventListener('pointercancel', onPointerUp)
  element.addEventListener('wheel', onWheel, { passive: false })

  return () => {
    element.removeEventListener('pointerdown', onPointerDown)
    element.removeEventListener('pointermove', onPointerMove)
    element.removeEventListener('pointerup', onPointerUp)
    element.removeEventListener('pointercancel', onPointerUp)
    element.removeEventListener('wheel', onWheel)
  }
}

// Pointer input for the camera: pan only. One finger (or the mouse) drags the map; with more
// fingers it follows their midpoint. There is no zoom: the game has none, and the scale comes from
// the viewport (see camera.ts).
// Native DOM events on the canvas: they cover the empty areas too, and the coordinates are CSS
// pixels, the same units as `app.screen`.

import type { Camera } from './camera'

export interface CameraInputOptions {
  /** Called after every camera change. */
  onChange: () => void
  /** A short press without movement, in CSS pixels relative to the canvas. */
  onTap?: (x: number, y: number) => void
}

/**
 * Movement (CSS px) under which a press still counts as a tap, and not as a pan. A tap gives an
 * order, so a finger, which wobbles more than a mouse, gets more room; past it the gesture pans
 * and gives no order.
 */
const TAP_SLOP_TOUCH = 12
const TAP_SLOP_MOUSE = 5
const TAP_MAX_MS = 500

export function attachCameraInput(
  element: HTMLElement,
  camera: Camera,
  { onChange, onTap }: CameraInputOptions,
): () => void {
  const pointers = new Map<number, { x: number; y: number }>()
  // Tap tracking: only a gesture that never had a second pointer and never moved is a tap.
  let tap: { id: number; x: number; y: number; time: number; slop: number } | null = null

  const local = (e: PointerEvent) => {
    const rect = element.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  // Midpoint of the active pointers. A finger going down or up changes it without a move, so the
  // map never jumps: only the change between two moves pans.
  const midpoint = () => {
    const points = [...pointers.values()]
    return {
      x: points.reduce((s, p) => s + p.x, 0) / points.length,
      y: points.reduce((s, p) => s + p.y, 0) / points.length,
    }
  }

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    try {
      element.setPointerCapture?.(e.pointerId)
    } catch {
      // The pointer is already gone (cancelled, or synthetic): without capture the drag only stops
      // following it outside the canvas, so keep tracking it anyway.
    }
    const p = local(e)
    pointers.set(e.pointerId, p)
    const slop = e.pointerType === 'mouse' ? TAP_SLOP_MOUSE : TAP_SLOP_TOUCH
    tap = pointers.size === 1 ? { id: e.pointerId, ...p, time: performance.now(), slop } : null
  }

  const onPointerMove = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return
    const before = midpoint()
    const p = local(e)
    pointers.set(e.pointerId, p)
    const after = midpoint()

    if (tap && Math.hypot(p.x - tap.x, p.y - tap.y) > tap.slop) tap = null
    if (tap) return // still within the tap slop: do not nudge the map

    camera.panBy(after.x - before.x, after.y - before.y)
    onChange()
  }

  const onPointerUp = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return
    if (tap && tap.id === e.pointerId && performance.now() - tap.time <= TAP_MAX_MS) {
      onTap?.(tap.x, tap.y)
    }
    tap = null
  }

  // No zoom: swallow the wheel so the page neither scrolls nor zooms (ctrl + wheel) over the map.
  const onWheel = (e: WheelEvent) => e.preventDefault()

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

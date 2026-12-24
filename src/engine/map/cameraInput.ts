// Pointer input for the camera. One finger (or the mouse) drags the map; with more fingers it
// follows their midpoint. Pinch or use the desktop wheel to zoom within camera.ts's limits.
// Native DOM events on the canvas: they cover the empty areas too, and the coordinates are CSS
// pixels, the same units as `app.screen`.

import { LONG_PRESS_MS } from '@/bridge/bus'
import type { Camera } from './camera'

export interface CameraInputOptions {
  /** Called after every camera change. */
  onChange: () => void
  /** A pinch or a burst of wheel events has ended. */
  onZoomEnd?: () => void
  /** A short press without movement, in CSS pixels relative to the canvas. */
  onTap?: (x: number, y: number) => void
  /**
   * A press held LONG_PRESS_MS without movement, while the finger is still down. It is not a tap
   * as well when the finger lifts.
   */
  onLongPress?: (x: number, y: number) => void
  /** The player moved or zoomed the camera. */
  onUserMove?: () => void
  /**
   * What lies over the map and is dragged by taking it (the scope's lens). A lone pointer that
   * goes down on it moves it and not the map; its short press is a tap, as anywhere, and its long
   * one is nothing. A second pointer lets go of it: from then on it is a pinch.
   */
  grab?: {
    /** Whether the point (CSS px relative to the canvas) is on it: then that pointer has it. */
    take: (x: number, y: number) => boolean
    onDrag: (dx: number, dy: number) => void
  }
}

/**
 * Movement (CSS px) under which a press still counts as a tap, and not as a pan. A tap gives an
 * order, so a finger, which wobbles more than a mouse, gets more room; past it the gesture pans
 * and gives no order.
 */
const TAP_SLOP_TOUCH = 12
const TAP_SLOP_MOUSE = 5
const TAP_MAX_MS = 500
const WHEEL_END_MS = 120

// One typical notch is 100 CSS pixels or three lines. Keep fractional trackpad steps.
function wheelSteps(event: WheelEvent): number {
  switch (event.deltaMode) {
    case WheelEvent.DOM_DELTA_LINE:
      return event.deltaY / 3
    case WheelEvent.DOM_DELTA_PAGE:
      return event.deltaY
    default:
      return event.deltaY / 100
  }
}

export function attachCameraInput(
  element: HTMLElement,
  camera: Camera,
  { onChange, onZoomEnd, onTap, onLongPress, onUserMove, grab }: CameraInputOptions,
): () => void {
  const pointers = new Map<number, { x: number; y: number }>()
  let zooming = false
  let wheelEnd: ReturnType<typeof setTimeout> | undefined
  // Tap tracking: only a gesture that never had a second pointer and never moved is a tap.
  let tap: { id: number; x: number; y: number; time: number; slop: number } | null = null
  let longPress: ReturnType<typeof setTimeout> | null = null
  /** Whether the lone pointer down has taken what `grab` is. */
  let grabbed = false

  const stopLongPress = () => {
    if (longPress !== null) clearTimeout(longPress)
    longPress = null
  }

  const local = (e: MouseEvent) => {
    const rect = element.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  // Midpoint of the active pointers. A finger going down or up changes it without a move, so the
  // map never jumps: only the change between two moves pans.
  // The pinch uses the distance between the first two.
  const gesture = () => {
    const points = [...pointers.values()]
    const [a, b] = points
    return {
      x: points.reduce((s, p) => s + p.x, 0) / points.length,
      y: points.reduce((s, p) => s + p.y, 0) / points.length,
      spread: a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0,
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
    grabbed = tap !== null && (grab?.take(p.x, p.y) ?? false)
    stopLongPress()
    if (tap && (onLongPress || grabbed)) {
      const pressed = tap
      longPress = setTimeout(() => {
        longPress = null
        if (tap !== pressed) return
        // On what it has taken, only the slop is over: a finger held on it moves it finely.
        tap = null
        if (!grabbed) onLongPress?.(pressed.x, pressed.y)
      }, LONG_PRESS_MS)
    }
  }

  const onPointerMove = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return
    const before = gesture()
    const p = local(e)
    pointers.set(e.pointerId, p)
    const after = gesture()

    if (tap && Math.hypot(p.x - tap.x, p.y - tap.y) > tap.slop) {
      tap = null
      stopLongPress()
    }
    if (tap) return // still within the tap slop: do not nudge the map

    if (grabbed) {
      grab?.onDrag(after.x - before.x, after.y - before.y)
      return
    }

    // Zoom around the fingers, then follow them: the map point under them stays under them.
    if (before.spread > 0 && after.spread > 0) {
      camera.zoomAt(before.x, before.y, after.spread / before.spread)
      zooming = true
    }
    camera.panBy(after.x - before.x, after.y - before.y)
    onUserMove?.()
    onChange()
  }

  const onPointerUp = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return
    stopLongPress()
    grabbed = false
    if (zooming && pointers.size < 2) {
      zooming = false
      onZoomEnd?.()
    }
    if (
      e.type === 'pointerup' &&
      tap?.id === e.pointerId &&
      performance.now() - tap.time <= TAP_MAX_MS
    ) {
      onTap?.(tap.x, tap.y)
    }
    tap = null
  }

  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    if (!window.matchMedia('(pointer: fine)').matches || pointers.size >= 2) return

    const steps = wheelSteps(e)
    if (!steps) return
    const { x, y } = local(e)
    const previous = camera.zoom
    camera.zoomAt(x, y, 1.1 ** -steps)
    if (camera.zoom === previous) return

    tap = null
    stopLongPress()
    onUserMove?.()
    onChange()
    // As with pinch, defer the canvas reallocation until zooming stops.
    clearTimeout(wheelEnd)
    wheelEnd = setTimeout(() => {
      if (!zooming) onZoomEnd?.()
    }, WHEEL_END_MS)
  }

  element.addEventListener('pointerdown', onPointerDown)
  element.addEventListener('pointermove', onPointerMove)
  element.addEventListener('pointerup', onPointerUp)
  element.addEventListener('pointercancel', onPointerUp)
  element.addEventListener('wheel', onWheel, { passive: false })

  return () => {
    stopLongPress()
    clearTimeout(wheelEnd)
    for (const id of pointers.keys()) {
      if (element.hasPointerCapture?.(id)) element.releasePointerCapture(id)
    }
    pointers.clear()
    tap = null
    grabbed = false
    element.removeEventListener('pointerdown', onPointerDown)
    element.removeEventListener('pointermove', onPointerMove)
    element.removeEventListener('pointerup', onPointerUp)
    element.removeEventListener('pointercancel', onPointerUp)
    element.removeEventListener('wheel', onWheel)
  }
}

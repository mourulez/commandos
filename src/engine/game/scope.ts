// The sniper's scope: its lens and the finger's gesture on it (docs/motor/mirilla.md §1.3, §3.1).
// Pure: the layer that draws it is scopeLayer.ts.
//
// The lens is the game's (FUN_0059e0d0 → FUN_0059f2d0): a circle over the map that magnifies as a
// fisheye what is under its centre. The gesture is OURS: with a mouse the lens is the cursor; a
// finger has none, so it is a thing on the screen, there while the rifle is out. It is dragged by
// taking it, and a double tap on it shoots at what its centre shows.

import type { Unit } from '@/sim/world'

import { weaponOut } from './unitPick'

/** The lens' radius (FUN_0059e9a0(40, 0.7), 0x6cf710), in map pixels. */
export const LENS_RADIUS = 40
/** How much of the lens' width the map it shows takes: 28 pixels of the map in its 40. */
export const LENS_SHRINK = 0.7
/** How far from its centre the lens shows the map, at most (map pixels). */
export const LENS_REACH = LENS_RADIUS * LENS_SHRINK
/** From the lens' centre to the outer edge of the reticle's ring (C_MIRILL.RLE). */
export const RETICLE_RADIUS = 47
/** What a finger takes the lens by is never smaller: its radius on a phone (CSS px). */
export const MIN_GRAB_RADIUS = (LENS_RADIUS * 4) / 3

/** Two taps on the lens within this time (ms) are a shot. */
export const SCOPE_DOUBLE_TAP_MS = 350

/**
 * How far from the lens' centre is the map pixel it shows `x` pixels from its centre, in the row
 * (or column) `across` pixels off the middle one: `0.7 · w · (2/π) · asin(x / w)`, with `w` half
 * the row's width. The same for the rows and the columns. The game truncates it and dithers what
 * it cuts off; not here, the lens has more pixels than the game's.
 */
export function lensOffset(x: number, across = 0): number {
  const w = Math.sqrt(Math.max(0, LENS_RADIUS ** 2 - across ** 2))
  if (w === 0) return 0
  return LENS_SHRINK * w * (2 / Math.PI) * Math.asin(Math.min(1, Math.max(-1, x / w)))
}

/** Whether the commando has the rifle out. */
export function scopeOut(u: Unit): boolean {
  return weaponOut(u) === 'MIRILLA'
}

/**
 * What a tap does with the scope out: the lens goes there, nothing yet, it is a shot, or it would
 * be but the lens is red.
 */
export type ScopeTap = 'moved' | 'none' | 'fire' | 'refused'

/** The lens on the screen (CSS px): it stays put when the map moves or zooms. */
export class Scope {
  /** Whether the rifle is out, so the lens is there. */
  shown = false
  x = 0
  y = 0
  /** Whether it is drawn dark red: its centre cannot be shot. */
  blocked = false
  private width = 0
  private height = 0
  private zoom = 1
  /** Where the finger that has it would have its centre, off the screen too. */
  private held: readonly [number, number] = [0, 0]
  /** When the lens was last tapped: half a double tap. */
  private tapped = -Infinity

  /**
   * On every frame: whether the rifle is out, and the screen it is on (CSS px, and per map
   * pixel). It comes out in the middle of the screen, and its centre never leaves it.
   */
  update(shown: boolean, view: { width: number; height: number; zoom: number }): void {
    this.width = view.width
    this.height = view.height
    this.zoom = view.zoom
    if (shown && !this.shown) {
      this.moveTo(view.width / 2, view.height / 2)
      this.tapped = -Infinity
      this.blocked = false
    } else if (shown) this.moveTo(this.x, this.y)
    this.shown = shown
  }

  /** Whether the screen point is on the lens: a finger there takes it, not the map. */
  hits(x: number, y: number): boolean {
    const radius = Math.max(RETICLE_RADIUS * this.zoom, MIN_GRAB_RADIUS)
    return this.shown && Math.hypot(x - this.x, y - this.y) <= radius
  }

  /** A finger goes down at the screen point: whether it is on the lens, and has it from now on. */
  take(x: number, y: number): boolean {
    this.held = [this.x, this.y]
    return this.hits(x, y)
  }

  /**
   * The finger that took it moves by (dx, dy): so does it, without jumping under the finger. Its
   * centre stops at the edge of the screen and, when the finger comes back, waits for it: the
   * lens keeps its distance to the finger.
   */
  dragBy(dx: number, dy: number): void {
    this.tapped = -Infinity
    const [x, y] = this.held
    this.held = [x + dx, y + dy]
    this.moveTo(...this.held)
  }

  /**
   * A tap at time `now` (ms): off the lens, it goes there; on it, the second one is a shot,
   * unless the lens is drawn red (decided by the user). The third is not a second shot: it is the
   * first of another pair.
   */
  tap(x: number, y: number, now: number): ScopeTap {
    if (!this.shown) return 'none'
    if (!this.hits(x, y)) {
      this.tapped = -Infinity
      this.moveTo(x, y)
      return 'moved'
    }
    const second = now - this.tapped <= SCOPE_DOUBLE_TAP_MS
    this.tapped = second ? -Infinity : now
    if (!second) return 'none'
    return this.blocked ? 'refused' : 'fire'
  }

  private moveTo(x: number, y: number): void {
    this.x = Math.min(Math.max(x, 0), this.width)
    this.y = Math.min(Math.max(y, 0), this.height)
  }
}

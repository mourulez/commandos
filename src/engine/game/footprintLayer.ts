// Snow marks, drawn on the ground: between the baked ground (BASE) and the baked objects, so a
// house or a tree covers them as in the game, where they darken the BASE surface (FUN_0057b2a0).

import { Graphics } from 'pixi.js'

import { FOOTPRINT_FRESH_LIFE, type FootprintPool } from '@/sim/footprints'

/**
 * The 6 pixels of each pattern as rectangles `[dx, dy, w, h]` from the mark's pixel (normal zoom
 * in FUN_0057b2a0). The game also has a 2-pixel and a ~20-pixel pattern for its own zoom levels;
 * the camera here only scales the finished image, so it always takes this one.
 */
const PATTERNS: readonly (readonly (readonly [number, number, number, number])[])[] = [
  [[-1, -1, 3, 2]], // 3 × 2
  [
    [-1, -1, 2, 1],
    [0, 0, 2, 1],
    [1, 1, 2, 1],
  ], // ↘
  [[-1, -1, 2, 3]], // 2 × 3
  [
    [1, -1, 2, 1],
    [0, 0, 2, 1],
    [-1, 1, 2, 1],
  ], // ↗
]

/**
 * Multiplied over the ground. The game halves each RGB565 channel of a fresh mark
 * (`(p >> 1) & 0x7BEF`) and takes a quarter off an old one (`p − ((p >> 2) & 0x39E7)`); 8-bit
 * multiplication is the same up to the rounding of the low bits.
 */
const FRESH_COLOR = 0x808080
const OLD_COLOR = 0xbfbfbf

export class FootprintLayer {
  readonly view = new Graphics({ label: 'footprints' })
  private drawnKey = ''

  constructor() {
    this.view.blendMode = 'multiply'
  }

  /** Redraws only when a pool changed: a new mark, one turning old, one running out. */
  update(pools: readonly FootprintPool[]): void {
    if (!this.view.visible) return
    const key = pools.map((p) => p.version).join(',')
    if (key === this.drawnKey) return
    this.drawnKey = key

    const g = this.view.clear()
    for (const fresh of [true, false]) {
      let any = false
      for (const pool of pools) {
        pool.forEachDrawn((x, y, dir, life) => {
          if (life >= FOOTPRINT_FRESH_LIFE !== fresh) return
          // Direction 4 reads past the end of the game's table: not drawn here.
          for (const [dx, dy, w, h] of PATTERNS[dir] ?? []) {
            g.rect(x + dx, y + dy, w, h)
            any = true
          }
        })
      }
      if (any) g.fill(fresh ? FRESH_COLOR : OLD_COLOR)
    }
  }

  setVisible(visible: boolean): void {
    this.view.visible = visible
    this.drawnKey = ''
  }

  destroy(): void {
    this.view.destroy()
  }
}

// The boats' wakes (AcPSTail): each live particle a 2 × 2 square of solid colour, drawn on the
// ground like the footprints, as the game draws them on its BASE element (FUN_004867b0, type 4).

import { Container, Sprite, Texture } from 'pixi.js'

import { forEachWakeDot, rgb565ToRgb, type WakeState } from '@/sim/wake'

/** The game's square: two pixels a side, from the particle's pixel. */
const DOT = 2

export class WakeLayer {
  readonly view = new Container({ label: 'wakes' })
  /** One per particle of every wake; the ones not drawn are hidden. */
  private readonly dots: Sprite[]

  constructor(wakes: readonly WakeState[]) {
    const texture = Texture.WHITE
    const total = wakes.reduce((n, w) => n + w.count, 0)
    this.dots = Array.from({ length: total }, () => {
      const dot = new Sprite(texture)
      dot.scale.set(DOT / texture.width, DOT / texture.height)
      dot.visible = false
      return dot
    })
    if (this.dots.length > 0) this.view.addChild(...this.dots)
  }

  update(wakes: readonly WakeState[]): void {
    let i = 0
    for (const wake of wakes) {
      forEachWakeDot(wake, (x, y, rgb565) => {
        const dot = this.dots[i++]
        if (!dot) return
        dot.position.set(x, y)
        dot.tint = rgb565ToRgb(rgb565)
        dot.visible = true
      })
    }
    for (; i < this.dots.length; i++) this.dots[i]!.visible = false
  }

  destroy(): void {
    this.view.destroy({ children: true })
  }
}

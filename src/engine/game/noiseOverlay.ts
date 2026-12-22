// Debug layer "noises": each noise of the last ticks as the circle it is heard in, its code and
// who makes it, and a line to each one who hears it (noiseMarks.ts). In map pixels, over
// everything.

import { Container, Graphics, Text } from 'pixi.js'

import type { Unit, World } from '@/sim/world'
import { PROJECTION_Y_SCALE, worldToScreen } from '../map/projection'
import { noiseLabel, NoiseMarks, NOISE_SHOWN_TICKS } from './noiseMarks'

const COLOR = 0xffd23f

export class NoiseOverlay {
  readonly view = new Container({ label: 'noises' })
  private readonly shapes = new Graphics()
  private readonly labels: Text[] = []
  private readonly marks = new NoiseMarks()
  private drawn = -1

  constructor() {
    this.view.addChild(this.shapes)
    this.view.visible = false
  }

  /** After each tick of the simulation: a frame may run several. */
  record(world: World): void {
    if (this.view.visible) this.marks.record(world)
  }

  update(world: World): void {
    if (!this.view.visible || world.tick === this.drawn) return
    this.drawn = world.tick
    const g = this.shapes.clear()
    const units = new Map<string, Unit>(world.units.map((u) => [u.id, u]))
    const marks = this.marks.list()
    // One under another, for the noises made at the same place.
    const rows = new Map<string, number>()
    marks.forEach((mark, i) => {
      // Faded as it gets old.
      const alpha = 1 - 0.7 * Math.min(1, (world.tick - mark.tick) / NOISE_SHOWN_TICKS)
      const [x, y] = worldToScreen(...mark.at)
      // A circle on the ground: an ellipse on screen.
      g.ellipse(x, y, mark.radius, mark.radius * PROJECTION_Y_SCALE).stroke({
        color: COLOR,
        alpha,
        width: 1.5,
      })
      g.circle(x, y, 3).fill({ color: COLOR, alpha })
      for (const id of mark.heardBy) {
        const unit = units.get(id)
        if (!unit) continue
        const [ux, uy] = worldToScreen(unit.x, unit.y, unit.z)
        g.moveTo(x, y)
          .lineTo(ux, uy)
          .stroke({ color: COLOR, alpha: alpha * 0.6, width: 1 })
        g.circle(ux, uy, 8).stroke({ color: COLOR, alpha, width: 1.5 })
      }
      const place = `${Math.round(x)},${Math.round(y)}`
      const row = rows.get(place) ?? 0
      rows.set(place, row + 1)
      const label = this.label(i)
      label.text = noiseLabel(mark)
      label.alpha = alpha
      label.position.set(x, y + 4 + row * 11)
      label.visible = true
    })
    for (const label of this.labels.slice(marks.length)) label.visible = false
  }

  private label(i: number): Text {
    let label = this.labels[i]
    if (!label) {
      label = new Text({
        style: {
          fontFamily: 'sans-serif',
          fontSize: 10,
          fill: COLOR,
          stroke: { color: 0x000000, width: 3 },
        },
        anchor: { x: 0.5, y: 0 },
        resolution: 3,
      })
      this.labels.push(label)
      this.view.addChild(label)
    }
    return label
  }

  setVisible(visible: boolean): void {
    this.view.visible = visible
    this.marks.clear()
    this.drawn = -1
    this.shapes.clear()
    for (const label of this.labels) label.visible = false
  }

  destroy(): void {
    this.view.destroy({ children: true })
  }
}

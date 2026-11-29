// Debug layer "route": the computed route, the sectors it crosses and the sector under the unit.

import { Graphics } from 'pixi.js'

import type { NavMesh } from '@/sim/nav/navMesh'
import type { Unit } from '@/sim/world'
import { worldToScreen } from '../map/projection'

export class RouteOverlay {
  readonly view = new Graphics({ label: 'nav-route' })
  private key = ''

  constructor(private readonly mesh: NavMesh) {
    this.view.visible = false
  }

  update(unit: Unit): void {
    if (!this.view.visible) return
    // Redraw only when the route, the sector or the unit (to the pixel) changes.
    const key = `${unit.route?.sectors.join(',') ?? ''}|${unit.sector}|${Math.round(unit.x)},${Math.round(unit.y)}`
    if (key === this.key) return
    this.key = key
    const g = this.view.clear()
    const flat = (points: readonly (readonly [number, number])[]) =>
      points.flatMap(([x, y]) => worldToScreen(x, y))

    // The route only while it is being walked.
    const route = unit.path.length > 0 ? unit.route : null
    for (const index of route?.sectors ?? []) {
      g.poly(flat(this.mesh.sectors[index]!.points)).fill({ color: 0x3fa9ff, alpha: 0.18 })
    }
    const here = this.mesh.sectors[unit.sector]
    if (here) g.poly(flat(here.points)).stroke({ color: 0xffd23f, width: 2 })

    if (route) {
      // From the unit to the end, through the corners still ahead.
      g.poly(flat([[unit.x, unit.y], ...unit.path]), false).stroke({ color: 0xff3fd2, width: 2 })
      for (const [x, y] of route.points) {
        g.circle(...worldToScreen(x, y), 2.5).fill(0xff3fd2)
      }
    }
  }

  setVisible(visible: boolean): void {
    this.view.visible = visible
    this.key = ''
  }
}

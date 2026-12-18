// What the world throws or lights as elements of its own, drawn live and sorted with the map and the
// characters (as the game sorts every element): the debris (DEBRIS_RADIUS round, DEBRIS_HEIGHT
// high) and a vehicle's flames (`Flash.element`; OURS: as a point, the game gives them no volume).
// One view each, made when it appears and dropped when it goes. Reads the simulation.

import type { Container, Spritesheet } from 'pixi.js'

import type { AnmFile } from '@/formats/anm'
import { frameAt, sequenceTable, type SequenceInfo } from '@/sim/animation'
import { DEBRIS_RADIUS, type Debris } from '@/sim/debris'
import type { Flash } from '@/sim/world'
import { LiveUnitView, type LiveScenery, type OccluderSource } from './liveUnitView'

export class LiveEffects {
  private readonly views = new Map<string, LiveUnitView>()
  private readonly sequences = new Map<string, Record<string, SequenceInfo>>()

  constructor(
    private readonly anims: Readonly<Record<string, AnmFile>>,
    private readonly sheet: Spritesheet,
    private readonly source: OccluderSource,
    /** Where the views go: the characters' container, sorted with them. */
    private readonly live: Container,
  ) {}

  /**
   * Draws the debris between their last two ticks (`alpha`) and the vehicles' flames on the frame
   * of the simulation's `tick` (as `FlashLayer`); drops the views of the ones gone. The views
   * shown, to sort them with the others.
   */
  update(
    debris: readonly Debris[],
    flashes: readonly Flash[],
    tick: number,
    alpha: number,
  ): LiveUnitView[] {
    const shown: LiveUnitView[] = []
    const live = new Set<string>()
    // One whose sprite cannot be drawn is hidden and left out of the sort.
    const show = (view: LiveUnitView) => {
      view.root.visible = view.sortable !== null
      if (view.root.visible) shown.push(view)
    }
    for (const d of debris) {
      live.add(d.id)
      const view = this.viewOf(d.id, d.anim, DEBRIS_RADIUS)
      view.update(d, alpha)
      show(view)
    }
    for (const f of flashes) {
      if (!f.element) continue
      live.add(f.id)
      const view = this.viewOf(f.id, f.anim, 0)
      view.update(this.flame(f, tick), 1)
      show(view)
    }
    for (const [id, view] of this.views) {
      if (live.has(id)) continue
      view.destroy()
      this.views.delete(id)
    }
    return shown
  }

  /** The baked map changed: the views clone its items again. */
  invalidate(): void {
    for (const view of this.views.values()) view.invalidate()
  }

  destroy(): void {
    for (const view of this.views.values()) view.destroy()
    this.views.clear()
  }

  private viewOf(id: string, anim: string, radius: number): LiveUnitView {
    let view = this.views.get(id)
    if (!view) {
      view = new LiveUnitView(anim, this.anims[anim], this.sheet, this.source, radius, false)
      this.views.set(id, view)
      this.live.addChild(view.root)
    }
    return view
  }

  /** A flame where it is, on the frame of its sequence it plays now (a point: no height). */
  private flame(f: Flash, tick: number): LiveScenery {
    const anm = this.anims[f.anim]
    let table = this.sequences.get(f.anim)
    if (!table) {
      table = anm ? sequenceTable(anm) : {}
      this.sequences.set(f.anim, table)
    }
    const seq = table[f.sequence]
    const elapsed = Math.max(0, tick - 1 - f.tick)
    return {
      id: f.id,
      x: f.x,
      y: f.y,
      z: f.z,
      prevX: f.x,
      prevY: f.y,
      prevZ: f.z,
      angle: f.angle,
      sequence: f.sequence,
      frame: seq ? frameAt(elapsed, seq.duration, seq.frames, false) : 0,
      height: 0,
    }
  }
}

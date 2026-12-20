// What the world throws or lights as elements of its own, drawn live and sorted with the map and the
// characters (as the game sorts every element), each with the volume its graph is sorted with
// (FUN_00558d40): the debris (DEBRIS_SORT, a flat circle 20 round; a house's go into the order
// after the rest) with their sparks under them, and a vehicle's flames (`Flash.element`, 40 round
// and 40 high). One view each, made when it appears and dropped when it goes. Reads the simulation.

import { Container, Sprite, Texture, type Spritesheet } from 'pixi.js'

import type { AnmFile } from '@/formats/anm'
import { frameAt, sequenceTable, type SequenceInfo } from '@/sim/animation'
import { DEBRIS_SORT, type Debris } from '@/sim/debris'
import type { Sparks } from '@/sim/sparks'
import type { Flash } from '@/sim/world'
import { LiveUnitView, type LiveScenery, type OccluderSource } from './liveUnitView'

/** A vehicle's flame is sorted 40 round and 40 high (FUN_005020b0: FUN_00558d40(40, 40)). */
const FLAME_SORT = { radius: 40, height: 40 } as const
/** A spark is 2 by 2 pixels (`.PARTICLETYPE DPIXEL`, FUN_004867b0). */
export const SPARK_SIZE = 2

/** The views shown: in order, and those that go into the order after everything else. */
export interface EffectViews {
  shown: LiveUnitView[]
  late: LiveUnitView[]
}

export class LiveEffects {
  private readonly views = new Map<string, LiveUnitView>()
  /** The sparks' pixels of each piece that has them, under its sprite. */
  private readonly sparks = new Map<string, Sprite[]>()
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
  ): EffectViews {
    const out: EffectViews = { shown: [], late: [] }
    const live = new Set<string>()
    // One whose sprite cannot be drawn is hidden and left out of the sort.
    const show = (view: LiveUnitView, late: boolean) => {
      view.root.visible = view.sortable !== null
      if (view.root.visible) (late ? out.late : out.shown).push(view)
    }
    for (const d of debris) {
      live.add(d.id)
      const view = this.viewOf(d.id, d.anim, DEBRIS_SORT.radius)
      view.sortHeight = DEBRIS_SORT.height
      this.drawSparks(d.id, view, d.sparks)
      view.update(d, alpha)
      show(view, d.late)
    }
    for (const f of flashes) {
      if (!f.element) continue
      live.add(f.id)
      const view = this.viewOf(f.id, f.anim, FLAME_SORT.radius)
      view.update(this.flame(f, tick), 1)
      show(view, false)
    }
    for (const [id, view] of this.views) {
      if (live.has(id)) continue
      view.destroy()
      this.views.delete(id)
      this.sparks.delete(id)
    }
    return out
  }

  /** The baked map changed: the views clone its items again. */
  invalidate(): void {
    for (const view of this.views.values()) view.invalidate()
  }

  destroy(): void {
    for (const view of this.views.values()) view.destroy()
    this.views.clear()
    this.sparks.clear()
  }

  /**
   * A piece's live sparks, 2 by 2 pixels each at its pixel (FUN_004867b0: its fixed point `>> 8`),
   * in its colour; nothing once they are all gone. As the simulation left them: the game moves
   * them once a tick and draws them where they are.
   */
  private drawSparks(id: string, view: LiveUnitView, sparks: Sparks | null): void {
    let pixels = this.sparks.get(id)
    if (!sparks) {
      if (pixels) for (const p of pixels) p.visible = false
      view.underBounds = null
      return
    }
    if (!pixels) {
      pixels = sparks.sparks.map(() => {
        const pixel = new Sprite(Texture.WHITE)
        pixel.setSize(SPARK_SIZE, SPARK_SIZE)
        return pixel
      })
      view.under.addChild(...pixels)
      this.sparks.set(id, pixels)
    }
    let bounds: { x0: number; y0: number; x1: number; y1: number } | null = null
    sparks.sparks.forEach((spark, i) => {
      const pixel = pixels[i]!
      pixel.visible = spark.live
      if (!spark.live) return
      const x = spark.xi >> 8
      const y = spark.yi >> 8
      pixel.position.set(x, y)
      pixel.tint = spark.color
      if (!bounds) bounds = { x0: x, y0: y, x1: x + SPARK_SIZE, y1: y + SPARK_SIZE }
      else {
        bounds.x0 = Math.min(bounds.x0, x)
        bounds.y0 = Math.min(bounds.y0, y)
        bounds.x1 = Math.max(bounds.x1, x + SPARK_SIZE)
        bounds.y1 = Math.max(bounds.y1, y + SPARK_SIZE)
      }
    })
    view.underBounds = bounds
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

  /** A flame where it is, on the frame of its sequence it plays now (40 high, to sort it). */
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
      height: FLAME_SORT.height,
    }
  }
}

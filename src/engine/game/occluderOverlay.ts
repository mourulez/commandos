// The parts of the baked map drawn again over something drawn live (a character, a flame), clipped
// to its rectangle: inside it, the baked map with that thing put in its place. Reads the baked
// map's sprites, never changes them.

import { Container, Graphics, Sprite } from 'pixi.js'

import { prepareOccluders, type OccluderItem } from '../map/occlusion'
import type { SortablePoly } from '../map/sortPolys'

/** What the baked map is made of, to draw parts of it again. */
export interface OccluderSource {
  /** Current draw order of the baked map. */
  order(): readonly SortablePoly[]
  /** The sprites the baked map drew for an item (cloned, never moved). */
  sprites(item: SortablePoly): readonly Sprite[]
}

/** A box on the screen, in map pixels. */
export interface ScreenRect {
  x0: number
  y0: number
  x1: number
  y1: number
}

export class OccluderOverlay {
  /** The clones of the items in front; masked by `clip`. Both go in the owner's container. */
  readonly view = new Container({ label: 'occluders' })
  readonly clip = new Graphics()
  private prepared: OccluderItem[] | null = null
  private readonly clones = new Map<SortablePoly, Container>()
  private key = ''
  private clipKey = ''

  constructor(private readonly source: OccluderSource) {
    this.view.mask = this.clip
  }

  /** The baked map's items, ready for the per-frame tests. */
  get items(): readonly OccluderItem[] {
    this.prepared ??= prepareOccluders(this.source.order())
    return this.prepared
  }

  /** Draws `front` (in draw order) again, clipped to `rect`. Whether there is any. */
  show(front: readonly OccluderItem[], rect: ScreenRect): boolean {
    const key = front.map((e) => e.index).join(',')
    if (key !== this.key) {
      this.key = key
      this.view.removeChildren()
      for (const { item } of front) this.view.addChild(this.cloneOf(item))
    }
    const clipKey = `${rect.x0},${rect.y0},${rect.x1},${rect.y1}`
    if (clipKey !== this.clipKey) {
      this.clipKey = clipKey
      this.clip
        .clear()
        .rect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0)
        .fill(0xffffff)
    }
    this.view.visible = front.length > 0
    return front.length > 0
  }

  /** The baked map changed (layers, hidden tiles): rebuild the items and the clones. */
  invalidate(): void {
    this.prepared = null
    this.key = ''
    this.view.removeChildren()
    for (const clone of this.clones.values()) clone.destroy({ children: true })
    this.clones.clear()
  }

  private cloneOf(item: SortablePoly): Container {
    let clone = this.clones.get(item)
    if (!clone) {
      clone = new Container({ label: item.name })
      for (const s of this.source.sprites(item)) {
        if (!s.visible) continue
        const copy = new Sprite(s.texture)
        copy.position.copyFrom(s.position)
        copy.scale.copyFrom(s.scale)
        copy.blendMode = s.blendMode
        copy.tint = s.tint
        clone.addChild(copy)
      }
      this.clones.set(item, clone)
    }
    return clone
  }
}

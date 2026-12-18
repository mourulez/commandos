// The flames of what burns (AnimLlamaradasTiles): each flame is a tile of the `.VOLTOKENLLAMAS`
// polygon whose sprite starts with `-E`, and the game sets on it, every tick, the frame of
// EXPLCASA.ANM's flame its counter is on (FUN_00502ff0), at the tile's middle. Being the polygon's
// tiles, they are drawn where the polygon is in the map's order: the items the baked map draws
// after the polygon are drawn again over them, and the characters are sorted with the polygon.
// The ANM's sprites carry the bit 2 of their flags: drawn added to what is behind. Reads the
// simulation.

import { Container, Sprite, type Spritesheet } from 'pixi.js'

import type { AnmFile } from '@/formats/anm'
import type { VolPoly } from '@/formats/vol'
import { FLAME, type Destructible } from '@/sim/destructible'
import { framePlacement } from '../map/entityPose'
import { itemsInFront, type OccluderItem } from '../map/occlusion'
import { tileScreenY } from '../map/projection'
import { rectsOverlap, type SortablePoly } from '../map/sortPolys'
import { OccluderOverlay, type OccluderSource, type ScreenRect } from './occluderOverlay'

/** A flame: where its frames are anchored, its sprite and the box it covers now. */
interface Flame {
  anchor: [number, number]
  sprite: Sprite
  box: ScreenRect | null
}

/**
 * The baked items drawn over a polygon's flames, which cover `rect`: the ones after it in the map's
 * order that overlap it. With its tiles all hidden the polygon is not among the items: then the
 * sort decides, as for a character (OURS).
 */
export function itemsOverPoly(
  items: readonly OccluderItem[],
  poly: SortablePoly,
  rect: ScreenRect,
): OccluderItem[] {
  const at = items.find((e) => e.item === poly)?.index
  if (at === undefined) return itemsInFront(items, poly, rect)
  return items.filter((e) => e.index > at && rectsOverlap(e.bounds, rect))
}

/** The flames of one polygon, drawn as it in the map's order. */
class FlameGroup {
  readonly root = new Container({ label: 'flames' })
  private readonly overlay: OccluderOverlay

  constructor(
    /** The polygon whose tiles they are: sorted as it. */
    readonly sortable: VolPoly,
    readonly flames: readonly Flame[],
    source: OccluderSource,
  ) {
    this.overlay = new OccluderOverlay(source)
    const sprites = new Container({ label: 'flame-sprites' })
    for (const { sprite } of flames) sprites.addChild(sprite)
    this.root.addChild(sprites, this.overlay.view, this.overlay.clip)
  }

  /** Draws again over the flames shown the baked items after the polygon. */
  cover(): void {
    let rect: ScreenRect | null = null
    for (const { sprite, box } of this.flames) {
      if (!sprite.visible || !box) continue
      rect = rect
        ? {
            x0: Math.min(rect.x0, box.x0),
            y0: Math.min(rect.y0, box.y0),
            x1: Math.max(rect.x1, box.x1),
            y1: Math.max(rect.y1, box.y1),
          }
        : { ...box }
    }
    if (!rect) this.overlay.show([], { x0: 0, y0: 0, x1: 0, y1: 0 })
    else this.overlay.show(itemsOverPoly(this.overlay.items, this.sortable, rect), rect)
  }

  invalidate(): void {
    this.overlay.invalidate()
  }

  destroy(): void {
    this.overlay.invalidate()
    this.root.destroy({ children: true, context: true })
  }
}

export class FlameLayer {
  /** Per destructible with flames, its group. */
  private readonly groups = new Map<string, FlameGroup>()

  constructor(
    destructibles: readonly Destructible[],
    polys: readonly VolPoly[],
    private readonly anm: AnmFile | undefined,
    private readonly sheet: Spritesheet,
    source: OccluderSource,
    /** Where the groups go: the characters' container, sorted with them. */
    live: Container,
  ) {
    // The table at 0x769650 puts frame k at the middle minus its offset from frame 0, which is
    // the ANM's frame k drawn from the middle minus frame 0's offset.
    const first = anm?.sequences.find((s) => s.name === FLAME.sequence)?.frames[0]?.[0]
    const [dx, dy] = first ? [first.dx, first.dy] : [0, 0]
    const byName = new Map(polys.map((p) => [p.name, p]))
    for (const d of destructibles) {
      const poly = d.flamePoly ? byName.get(d.flamePoly) : undefined
      if (!poly || d.flameCount === 0) continue
      const tiles = poly.tiles.filter((t) => t.sprite.toUpperCase().startsWith('-E'))
      const flames = tiles.map((t): Flame => {
        const sprite = new Sprite()
        sprite.visible = false
        sprite.blendMode = 'add'
        const cx = t.x + Math.trunc(t.width / 2)
        const cy = tileScreenY(t.y) + Math.trunc(t.height / 2)
        return { anchor: [cx - dx, cy - dy], sprite, box: null }
      })
      const group = new FlameGroup(poly, flames, source)
      group.root.visible = false
      live.addChild(group.root)
      this.groups.set(d.id, group)
    }
  }

  /**
   * Each flame on the frame its destructible shows now; out, not drawn. The groups with a flame
   * lit, to sort them with the characters.
   */
  update(destructibles: readonly Destructible[]): FlameGroup[] {
    const shown: FlameGroup[] = []
    for (const d of destructibles) {
      const group = this.groups.get(d.id)
      if (!group) continue
      let lit = false
      group.flames.forEach((flame, i) => {
        const frame = d.flames[i] ?? -1
        flame.sprite.visible = frame >= 0 && this.place(flame, frame)
        lit ||= flame.sprite.visible
      })
      group.root.visible = lit
      if (!lit) continue
      group.cover()
      shown.push(group)
    }
    return shown
  }

  /** The baked map changed (the ruins): the groups clone its items again. */
  invalidate(): void {
    for (const group of this.groups.values()) group.invalidate()
  }

  private place(flame: Flame, frame: number): boolean {
    const placement = framePlacement(
      FLAME.anim,
      this.anm,
      FLAME.sequence,
      frame,
      0,
      flame.anchor,
      (n) => {
        const texture = this.sheet.textures[n]
        return texture && { width: texture.frame.width, height: texture.frame.height }
      },
    )
    if (!placement) return false
    const { sprite } = flame
    sprite.texture = this.sheet.textures[placement.frame]!
    sprite.scale.x = placement.mirror ? -1 : 1
    sprite.position.set(placement.x + (placement.mirror ? placement.width : 0), placement.y)
    flame.box = {
      x0: placement.x,
      y0: placement.y,
      x1: placement.x + placement.width,
      y1: placement.y + placement.height,
    }
    return true
  }

  destroy(): void {
    for (const group of this.groups.values()) group.destroy()
    this.groups.clear()
  }
}

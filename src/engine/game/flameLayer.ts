// The flames of what burns (AnimLlamaradasTiles): each flame is a tile of the `.VOLTOKENLLAMAS`
// polygon whose sprite starts with `-E`, and the game sets on it, every tick, the frame of
// EXPLCASA.ANM's flame its counter is on (FUN_00502ff0), at the tile's middle. OURS: drawn over the
// baked map and under the characters, not sorted with the map as the tile would be. The ANM's
// sprites carry the bit 2 of their flags: drawn added to what is behind. Reads the simulation.

import { Container, Sprite, type Spritesheet } from 'pixi.js'

import type { AnmFile } from '@/formats/anm'
import type { VolPoly } from '@/formats/vol'
import { FLAME, type Destructible } from '@/sim/destructible'
import { framePlacement } from '../map/entityPose'
import { tileScreenY } from '../map/projection'

export class FlameLayer {
  readonly view = new Container({ label: 'flames' })
  /** Per destructible with flames: the anchor of each flame and its sprite. */
  private readonly flames = new Map<string, { anchor: [number, number]; sprite: Sprite }[]>()

  constructor(
    destructibles: readonly Destructible[],
    polys: readonly VolPoly[],
    private readonly anm: AnmFile | undefined,
    private readonly sheet: Spritesheet,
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
      this.flames.set(
        d.id,
        tiles.map((t) => {
          const sprite = new Sprite()
          sprite.visible = false
          sprite.blendMode = 'add'
          this.view.addChild(sprite)
          const cx = t.x + Math.trunc(t.width / 2)
          const cy = tileScreenY(t.y) + Math.trunc(t.height / 2)
          return { anchor: [cx - dx, cy - dy], sprite }
        }),
      )
    }
  }

  /** Each flame on the frame its destructible shows now; out, not drawn. */
  update(destructibles: readonly Destructible[]): void {
    for (const d of destructibles) {
      const flames = this.flames.get(d.id)
      if (!flames) continue
      flames.forEach(({ anchor, sprite }, i) => {
        const frame = d.flames[i] ?? -1
        sprite.visible = frame >= 0 && this.place(sprite, frame, anchor)
      })
    }
  }

  private place(sprite: Sprite, frame: number, anchor: [number, number]): boolean {
    const placement = framePlacement(
      FLAME.anim,
      this.anm,
      FLAME.sequence,
      frame,
      0,
      anchor,
      (n) => {
        const texture = this.sheet.textures[n]
        return texture && { width: texture.frame.width, height: texture.frame.height }
      },
    )
    if (!placement) return false
    sprite.texture = this.sheet.textures[placement.frame]!
    sprite.scale.x = placement.mirror ? -1 : 1
    sprite.position.set(placement.x + (placement.mirror ? placement.width : 0), placement.y)
    return true
  }

  destroy(): void {
    this.view.destroy({ children: true })
  }
}

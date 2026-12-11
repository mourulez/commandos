// The holes the explosions leave (BOQUETET.ANM), drawn on the ground: under the characters and the
// baked objects, as the snow marks. Reads the simulation, never changes it.

import { Container, Sprite, type Spritesheet } from 'pixi.js'

import type { AnmFile } from '@/formats/anm'
import { CRATER } from '@/sim/objects'
import type { Crater } from '@/sim/world'
import { framePlacement, screenAnchor } from '../map/entityPose'

export class CraterLayer {
  readonly view = new Container({ label: 'craters' })
  /** How many of the world's craters are drawn: they are only ever added. */
  private drawn = 0

  constructor(
    private readonly anm: AnmFile | undefined,
    private readonly sheet: Spritesheet,
  ) {}

  /** Draws the craters made since the last call. NADA has an empty sprite: nothing to draw. */
  update(craters: readonly Crater[]): void {
    for (; this.drawn < craters.length; this.drawn++) {
      const crater = craters[this.drawn]!
      const placement = framePlacement(
        CRATER.anim,
        this.anm,
        crater.sequence,
        0,
        0,
        screenAnchor(crater.x, crater.y, crater.z),
        (frame) => {
          const texture = this.sheet.textures[frame]
          return texture && { width: texture.frame.width, height: texture.frame.height }
        },
      )
      if (!placement) continue
      const sprite = new Sprite(this.sheet.textures[placement.frame]!)
      sprite.scale.x = placement.mirror ? -1 : 1
      sprite.position.set(placement.x + (placement.mirror ? placement.width : 0), placement.y)
      this.view.addChild(sprite)
    }
  }

  destroy(): void {
    this.view.destroy({ children: true })
  }
}

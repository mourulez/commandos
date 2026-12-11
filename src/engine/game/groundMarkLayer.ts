// Marks the world leaves on the ground, drawn under the characters and the baked objects as the
// snow marks: the holes the explosions leave (BOQUETET.ANM) and the pools of blood under the
// bodies (SANGRE.ANM, which spreads once). Reads the simulation, never changes it.

import { Container, Sprite, type Spritesheet } from 'pixi.js'

import type { AnmFile } from '@/formats/anm'
import { frameAt, sequenceTable, type SequenceInfo } from '@/sim/animation'
import { framePlacement, screenAnchor } from '../map/entityPose'

/** A mark on the ground: where, its sequence, and the tick its animation started (none: still). */
export interface GroundMark {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly sequence: string
  readonly tick?: number
}

export class GroundMarkLayer {
  readonly view: Container
  private readonly sequences: Record<string, SequenceInfo>
  /** One sprite per mark drawn, in the world's order: marks are only ever added. */
  private readonly sprites: (Sprite | null)[] = []
  /** The marks whose animation has not reached its last frame yet, by index. */
  private readonly playing = new Set<number>()

  constructor(
    private readonly anim: string,
    private readonly anm: AnmFile | undefined,
    private readonly sheet: Spritesheet,
  ) {
    this.view = new Container({ label: anim })
    this.sequences = anm ? sequenceTable(anm) : {}
  }

  /**
   * Draws the marks made since the last call and moves on the ones still playing, to the frame of
   * the world's `tick`. A sequence with an empty sprite (the crater's NADA) draws nothing.
   */
  update(marks: readonly GroundMark[], tick: number): void {
    for (let i = this.sprites.length; i < marks.length; i++) {
      const sprite = new Sprite()
      this.sprites.push(sprite)
      this.view.addChild(sprite)
      this.playing.add(i)
    }
    for (const i of this.playing) {
      const mark = marks[i]!
      const seq = this.sequences[mark.sequence]
      const elapsed = mark.tick === undefined ? 0 : tick - mark.tick
      const frame = seq ? frameAt(elapsed, seq.duration, seq.frames, seq.loop) : 0
      if (!this.place(this.sprites[i]!, mark, frame)) {
        this.sprites[i]!.destroy()
        this.sprites[i] = null
        this.playing.delete(i)
      } else if (!seq || seq.loop || frame >= seq.frames - 1) this.playing.delete(i)
    }
  }

  /** Puts the sprite on the mark's frame; false if it has nothing to draw. */
  private place(sprite: Sprite, mark: GroundMark, frame: number): boolean {
    const placement = framePlacement(
      this.anim,
      this.anm,
      mark.sequence,
      frame,
      0,
      screenAnchor(mark.x, mark.y, mark.z),
      (name) => {
        const texture = this.sheet.textures[name]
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

// The effects of the shots, drawn once each over the characters (OURS: not sorted with them): the
// muzzle flash (DISPARO.ANM's DISPAROPISTOLA), on the hot spot of the shooter's DISPARAPISTOLA (a
// commando's) or DISPARAR (a soldier's), and the dust where a shot misses (DISPFALL.ANM's ANDAR). Their sprites carry the bit 1 of the
// ANM's flags (the `L` of the VOL): drawn added to what is behind, as the viewer assumes for the
// `L` tiles (docs/formatos/anm.md, open). Reads the simulation, never changes it.

import { Container, Sprite, type Spritesheet } from 'pixi.js'

import { angleToDir, type AnmFile } from '@/formats/anm'
import { frameAt, sequenceTable, type SequenceInfo } from '@/sim/animation'
import { SEQ, type Flash } from '@/sim/world'
import { framePlacement, screenAnchor } from '../map/entityPose'

/**
 * The muzzle's hot spot (screen pixels from the shooter's point) in the direction it faces: the
 * first HOTSPOT of the sprite of the first frame of its firing sequence (DISPARAPISTOLA unless
 * told) in its ANM. [0, 0] without one.
 */
export function muzzleOffset(
  anm: AnmFile | undefined,
  angle: number,
  firing: string = SEQ.firePistol,
): [number, number] {
  const sequence = anm?.sequences.find((s) => s.name === firing)
  const sprites = sequence?.frames[0]
  if (!sprites || sprites.length === 0) return [0, 0]
  const hotspot = sprites[angleToDir(angle, sprites.length)]?.hotspots[0]
  return hotspot ? [hotspot[0], hotspot[1]] : [0, 0]
}

export class FlashLayer {
  readonly view = new Container({ label: 'shots' })
  /** One sprite per effect still playing, by its id. */
  private readonly sprites = new Map<string, Sprite>()
  private readonly sequences = new Map<string, Record<string, SequenceInfo>>()

  constructor(
    private readonly anims: Readonly<Record<string, AnmFile>>,
    private readonly sheet: Spritesheet,
  ) {}

  /**
   * Draws the world's effects on the frame of the simulation's `tick` (they appeared in the tick
   * before the one they are drawn after first), and drops the ones the world has let go.
   * `shooterAnim` is the ANM of the character a flash comes out of.
   */
  update(flashes: readonly Flash[], tick: number, shooterAnim: (id: string) => string | null) {
    const live = new Set<string>()
    for (const f of flashes) {
      // The elements of the world are sorted with the characters (`LiveEffects`).
      if (f.element) continue
      live.add(f.id)
      let sprite = this.sprites.get(f.id)
      if (!sprite) {
        sprite = new Sprite()
        this.sprites.set(f.id, sprite)
        this.view.addChild(sprite)
      }
      sprite.visible = this.place(sprite, f, tick, shooterAnim)
    }
    for (const [id, sprite] of this.sprites) {
      if (live.has(id)) continue
      sprite.destroy()
      this.sprites.delete(id)
    }
  }

  private place(
    sprite: Sprite,
    f: Flash,
    tick: number,
    shooterAnim: (id: string) => string | null,
  ): boolean {
    const anm = this.anims[f.anim]
    if (!anm) return false
    let table = this.sequences.get(f.anim)
    if (!table) {
      table = sequenceTable(anm)
      this.sequences.set(f.anim, table)
    }
    const seq = table[f.sequence]
    const elapsed = Math.max(0, tick - 1 - f.tick)
    const frame = seq ? frameAt(elapsed, seq.duration, seq.frames, false) : 0
    let [ax, ay] = screenAnchor(f.x, f.y, f.z)
    const shooter = f.shooter ? shooterAnim(f.shooter) : null
    if (shooter) {
      const [hx, hy] = muzzleOffset(this.anims[shooter], f.angle, f.muzzle)
      ax += hx
      ay += hy
    }
    const placement = framePlacement(f.anim, anm, f.sequence, frame, f.angle, [ax, ay], (name) => {
      const texture = this.sheet.textures[name]
      return texture && { width: texture.frame.width, height: texture.frame.height }
    })
    if (!placement) return false
    const drawn = anm.sequences.find((q) => q.name === f.sequence)?.frames[frame]?.[placement.dir]
    sprite.blendMode = drawn && drawn.flags & 2 ? 'add' : 'normal'
    sprite.texture = this.sheet.textures[placement.frame]!
    sprite.scale.x = placement.mirror ? -1 : 1
    sprite.position.set(placement.x + (placement.mirror ? placement.width : 0), placement.y)
    return true
  }

  destroy(): void {
    this.view.destroy({ children: true })
  }
}

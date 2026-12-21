// The effects of the shots, drawn once each over the characters (OURS: not sorted with them): the
// muzzle flash (DISPARO.ANM's DISPAROPISTOLA, DISPAROMETRALLETA), on the hot spot of the
// shooter's DISPARAPISTOLA, DISPARAMETRALLETA (a commando's) or DISPARAR (a soldier's), the dust
// where a shot misses (DISPFALL.ANM's ANDAR) and the sparks a commando's bullet raises there
// (ClassAcPuff's ClassAcPSChispas, FUN_005d1380). Their sprites carry the bit 1 of the ANM's
// flags (the `L` of the VOL): drawn added to what is behind, as the viewer assumes for the `L`
// tiles (docs/formatos/anm.md, open). Reads the simulation, never changes it.

import { Container, Sprite, Texture, type Spritesheet } from 'pixi.js'

import { angleToDir, type AnmFile } from '@/formats/anm'
import { frameAt, sequenceTable, type SequenceInfo } from '@/sim/animation'
import { SEQ, type Dust, type Flash } from '@/sim/world'
import { framePlacement, screenAnchor } from '../map/entityPose'
import { SPARK_SIZE } from './liveEffects'

/**
 * The muzzle's hot spot (screen pixels from the shooter's point) in the direction it faces: the
 * HOTSPOT `index` (the first unless told) of the sprite of the first frame of its firing sequence
 * (DISPARAPISTOLA unless told) in its ANM. [0, 0] without one.
 */
export function muzzleOffset(
  anm: AnmFile | undefined,
  angle: number,
  firing: string = SEQ.firePistol,
  index = 0,
): [number, number] {
  const sequence = anm?.sequences.find((s) => s.name === firing)
  const sprites = sequence?.frames[0]
  if (!sprites || sprites.length === 0) return [0, 0]
  const hotspot = sprites[angleToDir(angle, sprites.length)]?.hotspots[index]
  return hotspot ? [hotspot[0], hotspot[1]] : [0, 0]
}

export class FlashLayer {
  readonly view = new Container({ label: 'shots' })
  /** One sprite per effect still playing, by its id. */
  private readonly sprites = new Map<string, Sprite>()
  /** The sparks' pixels of each dust that has them, by its id. */
  private readonly sparks = new Map<string, Sprite[]>()
  private readonly sequences = new Map<string, Record<string, SequenceInfo>>()

  constructor(
    private readonly anims: Readonly<Record<string, AnmFile>>,
    private readonly sheet: Spritesheet,
  ) {}

  /**
   * Draws the world's effects on the frame of the simulation's `tick` (they appeared in the tick
   * before the one they are drawn after first), and drops the ones the world has let go.
   * `shooterAnim` is the ANM of the character a flash comes out of. `dusts`: the sparks of the
   * commandos' bullets.
   */
  update(
    flashes: readonly Flash[],
    tick: number,
    shooterAnim: (id: string) => string | null,
    dusts: readonly Dust[] = [],
  ) {
    this.drawSparks(dusts)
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
    // A turret's flash comes out of its own graphic's hot spots.
    const shooter = f.muzzleAnim ?? (f.shooter ? shooterAnim(f.shooter) : null)
    if (shooter) {
      const [hx, hy] = muzzleOffset(this.anims[shooter], f.angle, f.muzzle, f.hotspot)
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

  /**
   * Each dust's live sparks, 2 by 2 pixels at their pixel (FUN_004867b0: the fixed point `>> 8`),
   * in their colour, as the simulation left them; a dust that is gone takes its pixels away.
   */
  private drawSparks(dusts: readonly Dust[]): void {
    const live = new Set<string>()
    for (const d of dusts) {
      if (!d.sparks) continue
      live.add(d.id)
      let pixels = this.sparks.get(d.id)
      if (!pixels) {
        pixels = d.sparks.sparks.map(() => {
          const pixel = new Sprite(Texture.WHITE)
          pixel.setSize(SPARK_SIZE, SPARK_SIZE)
          return pixel
        })
        this.view.addChild(...pixels)
        this.sparks.set(d.id, pixels)
      }
      d.sparks.sparks.forEach((spark, i) => {
        const pixel = pixels[i]!
        pixel.visible = spark.live
        if (!spark.live) return
        pixel.position.set(spark.xi >> 8, spark.yi >> 8)
        pixel.tint = spark.color
      })
    }
    for (const [id, pixels] of this.sparks) {
      if (live.has(id)) continue
      for (const p of pixels) p.destroy()
      this.sparks.delete(id)
    }
  }

  destroy(): void {
    this.view.destroy({ children: true })
  }
}

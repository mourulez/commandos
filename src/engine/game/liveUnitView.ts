// A character drawn live over the baked map: selection ring, sprite (and the body it carries on its
// back), the map items in front of it drawn again (clipped to its rectangle) and the destination
// marker; a vehicle's turret (the patrol boat's TLANC) over it, by its own facing. An object of the world (the decoy), animated scenery (a flag) and what the world throws
// or lights (debris, a vehicle's flames) are drawn the same way, never selected. A sprite with the
// bit 2 of its ANM flags is drawn added to what is behind (docs/formatos/anm.md, open). The
// punctured raft sinks: from its `sinkRow` down, its rows are drawn at 50 % (the blitter's half
// blend from the row in `bicho+0x21c`, FUN_0064a220). Reads the simulation, never changes it.

import { Container, Graphics, Rectangle, Sprite, Texture, type Spritesheet } from 'pixi.js'

import type { AnmFile } from '@/formats/anm'
import type { WorldObject } from '@/sim/objects'
import { seeThrough, type Unit } from '@/sim/world'
import { framePlacement, screenAnchor } from '../map/entityPose'
import { itemsInFront } from '../map/occlusion'
import { PROJECTION_Y_SCALE } from '../map/projection'
import type { SortablePoly } from '../map/sortPolys'
import { OccluderOverlay, type OccluderSource, type ScreenRect } from './occluderOverlay'
import type { PickBox } from './unitPick'

export type { OccluderSource } from './occluderOverlay'

/** Scenery drawn live (a flag): where it stands, and the frame of its loop. */
export interface LiveScenery {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly prevX: number
  readonly prevY: number
  readonly prevZ: number
  readonly angle: number
  readonly sequence: string
  frame: number
  /** Its height as a volume for the draw order. */
  readonly height: number
}

/** Radius of the selection ring, world units (the commando's collision radius). */
const RING_RADIUS = 12
/** Height of a character as a volume for the draw order (`.VOLCOLISION .H`). */
const UNIT_HEIGHT = 40
/** The body on the back (MUERTO-C.ANM): its one frame of ANDAR, by the carrier's direction. */
const RIDER_SEQUENCE = 'ANDAR'

/** The ANM of the body a character can carry on its back (`BODY_ON_BACK`), or of its turret. */
export interface RiderAnim {
  anim: string
  anm: AnmFile | undefined
}

/**
 * A turret as it is drawn now (ClassAcTorreta's graphic): its sequence, where it faces and where
 * it is from the vehicle's point (`.POSICION`, turned by the vehicle's facing).
 */
export interface TurretPose {
  readonly sequence: string
  readonly angle: number
  readonly position: readonly [number, number, number]
}

type Rect = ScreenRect

export class LiveUnitView {
  readonly root = new Container({ label: 'live-unit' })
  private readonly destination = new Graphics()
  private readonly ring = new Graphics()
  /** The ring again, faint, over the occluders: the selected unit never gets lost behind a tree. */
  private readonly ringOver = new Graphics()
  private readonly sprite = new Sprite()
  /** The rows of a sinking raft from its `sinkRow` down, at 50 %; the sprite has the rest. */
  private readonly sunk = new Sprite()
  /** The pieces of the sheet's frames the sinking raft is drawn with, by frame, row and half. */
  private readonly cuts = new Map<string, Texture>()
  /** The body carried on the back, over the sprite. */
  private readonly riderSprite = new Sprite()
  private riding = false
  /** Its turret, over the sprite. */
  private readonly turretSprite = new Sprite()
  private turretPose: TurretPose | null = null
  private readonly occluders: OccluderOverlay
  /** The character as a volume on its last drawn frame, to sort it among the others. */
  private volume: SortablePoly | null = null
  /**
   * The height it is sorted with, instead of its body's: the raft's `.RENDERVOL` (0.01), so that
   * the passengers drawn on it go in front. Null: its body's.
   */
  sortHeight: number | null = null
  /** The radius it is sorted with, instead of its body's (an exploded barrel's 40). Null: its body's. */
  sortRadius: number | null = null
  /**
   * Drawn under its sprite, in its place in the order (a piece's sparks: the game draws them before
   * the piece, FUN_00520df0), in map pixels.
   */
  readonly under = new Container()
  /** What `under` covers now, for what is in front to cover it too; null if nothing. */
  underBounds: Rect | null = null
  /**
   * The box a tap takes it with as it was last drawn (FUN_0055c370, `bicho+0xe8`): its
   * `.BOXSELECCIONREL` around its point, or the sprite's rectangle. Null: not drawn.
   */
  private drawnBox: PickBox | null = null

  constructor(
    private anim: string,
    private anm: AnmFile | undefined,
    private readonly sheet: Spritesheet,
    source: OccluderSource,
    private readonly radius: number,
    /** A selected character: selection ring and destination marker. */
    private selected = true,
    /**
     * Its `.VOLCOLISION` polygon, around its point before turning (a vehicle's hull): it is sorted
     * with it, turned by its facing, as the baked entities are (`entitySortable`). Empty: a circle.
     */
    private readonly footprint: readonly (readonly [number, number])[] = [],
    /** The body it draws on its back while it carries one; null if it never does. */
    private readonly rider: RiderAnim | null = null,
    /** Its `.BOXSELECCIONREL [ x y ancho alto ]` (`selectionBoxOf`); null: its sprite's box. */
    private readonly selectionBox: readonly [number, number, number, number] | null = null,
    /** Its turret's graphic (`.TORRETA .ANIM`); null without one. */
    private readonly turret: RiderAnim | null = null,
  ) {
    for (const [ring, alpha] of [
      [this.ring, 0.9],
      [this.ringOver, 0.45],
    ] as const) {
      ring.ellipse(0, 0, RING_RADIUS, RING_RADIUS * PROJECTION_Y_SCALE).stroke({
        color: 0x6dff7a,
        width: 1.5,
        alpha,
      })
    }
    this.destination
      .ellipse(0, 0, 6, 6 * PROJECTION_Y_SCALE)
      .stroke({ color: 0xffffff, width: 1.5 })
      .moveTo(-4, 0)
      .lineTo(4, 0)
      .moveTo(0, -3)
      .lineTo(0, 3)
      .stroke({ color: 0xffffff, width: 1 })
    this.destination.visible = false
    this.ringOver.visible = false
    this.ring.visible = selected
    this.riderSprite.visible = false
    this.turretSprite.visible = false
    this.occluders = new OccluderOverlay(source)
    this.root.addChild(
      this.destination,
      this.ring,
      this.under,
      this.sprite,
      this.sunk,
      this.riderSprite,
      this.turretSprite,
      this.occluders.view,
      this.occluders.clip,
      this.ringOver,
    )
  }

  /** The ANM it is drawn with now: an exploding bomb's changes to EXPLOS1. */
  get animName(): string {
    return this.anim
  }

  /** Draws it with another ANM from now on (the bomb's explosion). */
  setAnim(anim: string, anm: AnmFile | undefined): void {
    this.anim = anim
    this.anm = anm
  }

  /** The box a tap takes it with, as it was last drawn; null if it is not drawn now. */
  pickBox(): PickBox | null {
    return this.root.visible ? this.drawnBox : null
  }

  /** Selects or deselects it: the ring and the destination marker show only on the selected. */
  setSelected(selected: boolean): void {
    this.selected = selected
    this.ring.visible = selected
    if (!selected) {
      this.ringOver.visible = false
      this.destination.visible = false
    }
  }

  /** Whether it carries a body on its back (AuGarfio): drawn over it, if it has one to draw. */
  setRiding(riding: boolean): void {
    this.riding = riding && this.rider !== null
    if (!this.riding) this.riderSprite.visible = false
  }

  /** How its turret is drawn from now on (it has one); null: not drawn. */
  setTurret(pose: TurretPose | null): void {
    this.turretPose = this.turret ? pose : null
    if (!this.turretPose) this.turretSprite.visible = false
  }

  /** The baked map changed (layers, hidden tiles): rebuild the occluder data and clones. */
  invalidate(): void {
    this.occluders.invalidate()
  }

  /**
   * Draws `unit` between its last two ticks (`alpha` 0 → previous, 1 → current); its destination
   * marker at the height `destinationZ` (on the top of a wall, not on the ground under it), unless
   * `showDestination` is false (a tap's mark says where it goes: tapMarks.ts).
   */
  update(
    unit: Unit | WorldObject | LiveScenery,
    alpha: number,
    destinationZ = 0,
    showDestination = true,
  ): void {
    const x = unit.prevX + (unit.x - unit.prevX) * alpha
    const y = unit.prevY + (unit.y - unit.prevY) * alpha
    const z = unit.prevZ + (unit.z - unit.prevZ) * alpha
    const anchor = screenAnchor(x, y, z)
    const rel = this.selectionBox
    this.drawnBox = rel
      ? { x: anchor[0] + rel[0], y: anchor[1] + rel[1], width: rel[2], height: rel[3] }
      : null
    this.ring.position.set(...anchor)
    this.ringOver.position.set(...anchor)

    // The order's destination, not the end of the points being walked: that one moves to the
    // cells of a local search and back.
    const end = 'destination' in unit ? unit.destination : null
    this.destination.visible = this.selected && showDestination && end !== null
    if (end) this.destination.position.set(...screenAnchor(end[0], end[1], destinationZ))

    const frameSize = (frame: string) => {
      const texture = this.sheet.textures[frame]
      return texture && { width: texture.frame.width, height: texture.frame.height }
    }
    const placement = framePlacement(
      this.anim,
      this.anm,
      unit.sequence,
      unit.frame,
      unit.angle,
      anchor,
      frameSize,
    )
    if (!placement) {
      this.sprite.visible = false
      this.sunk.visible = false
      this.riderSprite.visible = false
      this.turretSprite.visible = false
      return
    }
    this.drawnBox ??= {
      x: placement.x,
      y: placement.y,
      width: placement.width,
      height: placement.height,
    }
    this.sprite.visible = true
    this.sprite.texture = this.sheet.textures[placement.frame]!
    const sequence = this.anm?.sequences.find((s) => s.name === unit.sequence)
    const drawn =
      sequence?.frames[Math.min(unit.frame, sequence.frames.length - 1)]?.[placement.dir]
    this.sprite.blendMode = drawn && drawn.flags & 2 ? 'add' : 'normal'
    // The game's 50 % blend with what is behind (camouflaged).
    this.sprite.alpha = 'camouflaged' in unit && seeThrough(unit) ? 0.5 : 1
    // A mirrored sprite is flipped in place, inside the same rectangle (docs/formatos/anm.md).
    this.sprite.scale.x = placement.mirror ? -1 : 1
    this.sprite.position.set(placement.x + (placement.mirror ? placement.width : 0), placement.y)
    this.drawSunk(
      placement.frame,
      'sinkRow' in unit ? unit.sinkRow : 0,
      placement.height,
      this.sprite.blendMode,
    )

    // Clip rectangle: the sprite, the body on its back and the ring.
    const rx = RING_RADIUS + 2
    const ry = rx * PROJECTION_Y_SCALE
    const box: Rect = {
      x0: Math.min(placement.x, anchor[0] - rx),
      y0: Math.min(placement.y, anchor[1] - ry),
      x1: Math.max(placement.x + placement.width, anchor[0] + rx),
      y1: Math.max(placement.y + placement.height, anchor[1] + ry),
    }
    this.drawRider(unit.angle, anchor, frameSize, box)
    this.drawTurret(x, y, z, unit.angle, frameSize, box)
    const { x0, y0, x1, y1 } = box
    this.volume = {
      name: unit.id,
      cx: x,
      cy: y,
      cz: z,
      // An object's own `.VOLCOLISION .H` (the decoy's is 5).
      height: this.sortHeight ?? ('kit' in unit ? UNIT_HEIGHT : unit.height),
      radius: this.sortRadius ?? this.radius,
      points: this.turnedFootprint(unit.angle),
      tiles: [{ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }],
    }
    const under = this.underBounds
    this.updateOccluders(
      this.volume,
      under
        ? {
            x0: Math.min(x0, under.x0),
            y0: Math.min(y0, under.y0),
            x1: Math.max(x1, under.x1),
            y1: Math.max(y1, under.y1),
          }
        : { x0, y0, x1, y1 },
    )
  }

  /**
   * The body on the back, on the carrier's point and direction (offset 0, as the game's sprite
   * over the commando); grows `box` to take it in.
   */
  private drawRider(
    angle: number,
    anchor: readonly [number, number],
    frameSize: (frame: string) => { width: number; height: number } | undefined,
    box: Rect,
  ): void {
    const placement =
      this.riding && this.rider
        ? framePlacement(
            this.rider.anim,
            this.rider.anm,
            RIDER_SEQUENCE,
            0,
            angle,
            anchor,
            frameSize,
          )
        : null
    this.riderSprite.visible = placement !== null
    if (!placement) return
    this.riderSprite.texture = this.sheet.textures[placement.frame]!
    this.riderSprite.scale.x = placement.mirror ? -1 : 1
    this.riderSprite.position.set(
      placement.x + (placement.mirror ? placement.width : 0),
      placement.y,
    )
    box.x0 = Math.min(box.x0, placement.x)
    box.y0 = Math.min(box.y0, placement.y)
    box.x1 = Math.max(box.x1, placement.x + placement.width)
    box.y1 = Math.max(box.y1, placement.y + placement.height)
  }

  /**
   * The turret, at its `.POSICION` from the vehicle's point (turned by the vehicle's facing), with
   * its own sequence and facing (its 24 directions); grows `box` to take it in.
   */
  private drawTurret(
    x: number,
    y: number,
    z: number,
    angle: number,
    frameSize: (frame: string) => { width: number; height: number } | undefined,
    box: Rect,
  ): void {
    const pose = this.turretPose
    const turret = this.turret
    if (!pose || !turret) return
    const a = (angle * Math.PI) / 180
    const [px, py, pz] = pose.position
    const anchor = screenAnchor(
      x + px * Math.cos(a) - py * Math.sin(a),
      y + px * Math.sin(a) + py * Math.cos(a),
      z + pz,
    )
    const placement = framePlacement(
      turret.anim,
      turret.anm,
      pose.sequence,
      0,
      pose.angle,
      anchor,
      frameSize,
    )
    this.turretSprite.visible = placement !== null
    if (!placement) return
    this.turretSprite.texture = this.sheet.textures[placement.frame]!
    this.turretSprite.scale.x = placement.mirror ? -1 : 1
    this.turretSprite.position.set(
      placement.x + (placement.mirror ? placement.width : 0),
      placement.y,
    )
    box.x0 = Math.min(box.x0, placement.x)
    box.y0 = Math.min(box.y0, placement.y)
    box.x1 = Math.max(box.x1, placement.x + placement.width)
    box.y1 = Math.max(box.y1, placement.y + placement.height)
  }

  /** The footprint turned by `angle` (degrees, clockwise), as `entitySortable` turns it. */
  private turnedFootprint(angle: number): [number, number][] {
    if (this.footprint.length < 3) return []
    const a = (angle * Math.PI) / 180
    const cos = Math.cos(a)
    const sin = Math.sin(a)
    return this.footprint.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos])
  }

  /** The character as a volume where it was last drawn (null before the first frame). */
  get sortable(): SortablePoly | null {
    return this.volume
  }

  /**
   * A sinking raft (`sinkRow` > 0 and inside its frame): the sprite keeps the rows above it and
   * `sunk`, at 50 %, the rest, both on pieces of the frame's texture; otherwise the whole frame.
   */
  private drawSunk(frame: string, row: number, height: number, blendMode: Sprite['blendMode']) {
    const sunk = row > 0 && row < height
    this.sunk.visible = sunk
    if (!sunk) return
    this.sprite.texture = this.cut(frame, 0, row)
    this.sunk.texture = this.cut(frame, row, height - row)
    this.sunk.alpha = 0.5
    this.sunk.blendMode = blendMode
    this.sunk.scale.x = this.sprite.scale.x
    this.sunk.position.set(this.sprite.x, this.sprite.y + row)
  }

  /** The rows `top` to `top + rows` of the sheet's `frame`, as a texture (kept). */
  private cut(frame: string, top: number, rows: number): Texture {
    const key = `${frame}:${top}:${rows}`
    let texture = this.cuts.get(key)
    if (!texture) {
      const whole = this.sheet.textures[frame]!
      const f = whole.frame
      texture = new Texture({
        source: whole.source,
        frame: new Rectangle(f.x, f.y + top, f.width, rows),
      })
      this.cuts.set(key, texture)
    }
    return texture
  }

  destroy(): void {
    // The pieces share the sheet's source: only they go.
    for (const texture of this.cuts.values()) texture.destroy(false)
    this.cuts.clear()
    this.invalidate()
    // Its Graphics' own contexts too: views come and go (the debris).
    this.root.destroy({ children: true, context: true })
  }

  private updateOccluders(unit: SortablePoly, rect: Rect) {
    const front = itemsInFront(this.occluders.items, unit, rect)
    const any = this.occluders.show(front, rect)
    this.ringOver.visible = this.selected && any
  }
}

// A character drawn live over the baked map: selection ring, sprite (and the body it carries on its
// back), the map items in front of it drawn again (clipped to its rectangle) and the destination
// marker. An object of the world (the
// decoy) and animated scenery (a flag) are drawn the same way, never selected. Reads the
// simulation, never changes it.

import { Container, Graphics, Sprite, type Spritesheet } from 'pixi.js'

import type { AnmFile } from '@/formats/anm'
import type { WorldObject } from '@/sim/objects'
import { seeThrough, type Unit } from '@/sim/world'
import { framePlacement, screenAnchor } from '../map/entityPose'
import { itemsInFront, prepareOccluders, type OccluderItem } from '../map/occlusion'
import { PROJECTION_Y_SCALE } from '../map/projection'
import type { SortablePoly } from '../map/sortPolys'

/** What the baked map is made of, to draw parts of it again. */
export interface OccluderSource {
  /** Current draw order of the baked map. */
  order(): readonly SortablePoly[]
  /** The sprites the baked map drew for an item (cloned, never moved). */
  sprites(item: SortablePoly): readonly Sprite[]
}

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

/** The ANM of the body a character can carry on its back (`BODY_ON_BACK`). */
export interface RiderAnim {
  anim: string
  anm: AnmFile | undefined
}

/** A box on the screen, in map pixels. */
interface Rect {
  x0: number
  y0: number
  x1: number
  y1: number
}

export class LiveUnitView {
  readonly root = new Container({ label: 'live-unit' })
  private readonly destination = new Graphics()
  private readonly ring = new Graphics()
  /** The ring again, faint, over the occluders: the selected unit never gets lost behind a tree. */
  private readonly ringOver = new Graphics()
  private readonly sprite = new Sprite()
  /** The body carried on the back, over the sprite. */
  private readonly riderSprite = new Sprite()
  private riding = false
  private readonly occluders = new Container({ label: 'occluders' })
  private readonly clip = new Graphics()
  private items: OccluderItem[] | null = null
  private readonly clones = new Map<SortablePoly, Container>()
  private occluderKey = ''
  private clipKey = ''
  /** The character as a volume on its last drawn frame, to sort it among the others. */
  private volume: SortablePoly | null = null
  /**
   * The height it is sorted with, instead of its body's: the raft's `.RENDERVOL` (0.01), so that
   * the passengers drawn on it go in front. Null: its body's.
   */
  sortHeight: number | null = null

  constructor(
    private anim: string,
    private anm: AnmFile | undefined,
    private readonly sheet: Spritesheet,
    private readonly source: OccluderSource,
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
    this.occluders.mask = this.clip
    this.root.addChild(
      this.destination,
      this.ring,
      this.sprite,
      this.riderSprite,
      this.occluders,
      this.clip,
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

  /** The baked map changed (layers, hidden tiles): rebuild the occluder data and clones. */
  invalidate(): void {
    this.items = null
    this.occluderKey = ''
    this.occluders.removeChildren()
    for (const clone of this.clones.values()) clone.destroy({ children: true })
    this.clones.clear()
  }

  /**
   * Draws `unit` between its last two ticks (`alpha` 0 → previous, 1 → current); its destination
   * marker at the height `destinationZ` (on the top of a wall, not on the ground under it).
   */
  update(unit: Unit | WorldObject | LiveScenery, alpha: number, destinationZ = 0): void {
    const x = unit.prevX + (unit.x - unit.prevX) * alpha
    const y = unit.prevY + (unit.y - unit.prevY) * alpha
    const z = unit.prevZ + (unit.z - unit.prevZ) * alpha
    const anchor = screenAnchor(x, y, z)
    this.ring.position.set(...anchor)
    this.ringOver.position.set(...anchor)

    // The order's destination, not the end of the points being walked: that one moves to the
    // cells of a local search and back.
    const end = 'destination' in unit ? unit.destination : null
    this.destination.visible = this.selected && end !== null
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
      this.riderSprite.visible = false
      return
    }
    this.sprite.visible = true
    this.sprite.texture = this.sheet.textures[placement.frame]!
    // The game's 50 % blend with what is behind (camouflaged).
    this.sprite.alpha = 'camouflaged' in unit && seeThrough(unit) ? 0.5 : 1
    // A mirrored sprite is flipped in place, inside the same rectangle (docs/formatos/anm.md).
    this.sprite.scale.x = placement.mirror ? -1 : 1
    this.sprite.position.set(placement.x + (placement.mirror ? placement.width : 0), placement.y)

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
    const { x0, y0, x1, y1 } = box
    this.volume = {
      name: unit.id,
      cx: x,
      cy: y,
      cz: z,
      // An object's own `.VOLCOLISION .H` (the decoy's is 5).
      height: this.sortHeight ?? ('kit' in unit ? UNIT_HEIGHT : unit.height),
      radius: this.radius,
      points: this.turnedFootprint(unit.angle),
      tiles: [{ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }],
    }
    this.updateOccluders(this.volume, { x0, y0, x1, y1 })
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

  destroy(): void {
    this.invalidate()
    this.root.destroy({ children: true })
  }

  private updateOccluders(
    unit: SortablePoly,
    rect: { x0: number; y0: number; x1: number; y1: number },
  ) {
    this.items ??= prepareOccluders(this.source.order())
    const front = itemsInFront(this.items, unit, rect)
    const key = front.map((e) => e.index).join(',')
    if (key !== this.occluderKey) {
      this.occluderKey = key
      this.occluders.removeChildren()
      for (const { item } of front) this.occluders.addChild(this.cloneOf(item))
    }
    const clipKey = `${rect.x0},${rect.y0},${rect.x1},${rect.y1}`
    if (clipKey !== this.clipKey) {
      this.clipKey = clipKey
      this.clip
        .clear()
        .rect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0)
        .fill(0xffffff)
    }
    this.occluders.visible = front.length > 0
    this.ringOver.visible = this.selected && front.length > 0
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

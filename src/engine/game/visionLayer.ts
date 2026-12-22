// The vision cone of the watched soldier (the game's eye, ClassVisionVista), drawn as the game
// draws it: each piece filled on the map's own pixels (vertices cut to whole pixels, FUN_005fe920)
// with its zone's colour at half over what is under it (FUN_00636460 → FUN_006346d0), on the
// plane of its sector. The pieces are volumes in the draw order, so the map items the sort puts
// in front of them are drawn again over the cone. See docs/motor/vision.md.

import { Container, Graphics, Matrix, RenderTexture, Sprite, type Renderer } from 'pixi.js'

import { sectorZ, type NavMesh, type Point } from '@/sim/nav/navMesh'
import { VISION_COLORS, visionCone, type Rgb } from '@/sim/vision'
import { conePieces, type ConePiece } from '@/sim/visionCone'
import type { Unit } from '@/sim/world'
import { itemsInFront, prepareOccluders, type OccluderItem } from '../map/occlusion'
import { worldToScreen } from '../map/projection'
import { rectsOverlap, type Rect, type SortablePoly } from '../map/sortPolys'
import type { OccluderSource } from './liveUnitView'

/**
 * A colour as the game's 16-bit screen holds it: cut to RGB565 and widened back to 8 bits, the
 * way the display shows it.
 */
export function toScreenColor([r, g, b]: Rgb): number {
  const r5 = r & 0xf8
  const g6 = g & 0xfc
  const b5 = b & 0xf8
  return ((r5 | (r5 >> 5)) << 16) | ((g6 | (g6 >> 6)) << 8) | (b5 | (b5 >> 5))
}

/** A piece on the screen: whole map pixels, as the game rounds them before filling. */
interface ScreenPiece {
  piece: ConePiece
  points: number[]
  rect: { x0: number; y0: number; x1: number; y1: number }
}

export class VisionLayer {
  readonly view = new Container({ label: 'vision-cone' })
  /** Off the stage: the pieces, drawn into `texture` at one texel per map pixel. */
  private readonly shapes = new Graphics()
  private texture: RenderTexture | null = null
  /** The cone at half over the map. */
  private readonly cone = new Sprite()
  /** Map items in front of the cone, drawn again inside its shape only. */
  private readonly front = new Container({ label: 'vision-front' })
  private readonly mask = new Sprite()
  private items: OccluderItem[] | null = null
  private readonly clones = new Map<SortablePoly, Container>()
  private frontKey = ''
  private key = ''
  private readonly colors: { near: number; far: number }
  private readonly alertColors: { near: number; far: number }

  constructor(
    private readonly renderer: Renderer,
    private readonly mesh: NavMesh,
    private readonly source: OccluderSource,
    colors = VISION_COLORS[0],
    alertColors = VISION_COLORS[1],
  ) {
    this.colors = { near: toScreenColor(colors.near), far: toScreenColor(colors.far) }
    this.alertColors = {
      near: toScreenColor(alertColors.near),
      far: toScreenColor(alertColors.far),
    }
    this.cone.alpha = 0.5
    this.front.setMask({ mask: this.mask, channel: 'alpha' })
    this.view.addChild(this.cone, this.front, this.mask)
    this.view.visible = false
    renderer.canvas.addEventListener('webglcontextrestored', this.onContextRestored)
  }

  /** The texture lives only in the GPU: the next update draws it again, even if nothing moved. */
  private readonly onContextRestored = () => {
    this.key = ''
  }

  /**
   * Draws the cone of `unit`, or nothing (null, no vision). As in the game, from where the unit
   * is at the tick, not between ticks. `alert` (OURS): it sees a commando, and the cone takes the
   * other colours of the game (`TIPOTERRENO` 1).
   */
  update(unit: Unit | null, alert = false): void {
    if (!unit?.vision) {
      this.hide()
      return
    }
    const cone = visionCone(unit, unit.vision)
    const key = `${unit.id}|${unit.x},${unit.y},${unit.z},${unit.sector}|${cone.angle}|${cone.range}|${cone.aperture}|${alert}`
    if (key === this.key) return
    this.key = key

    const pieces = conePieces(this.mesh, cone, unit.sector).map((piece) => this.toScreen(piece))
    if (pieces.length === 0) {
      this.view.visible = false
      return
    }
    const x0 = Math.min(...pieces.map((p) => p.rect.x0))
    const y0 = Math.min(...pieces.map((p) => p.rect.y0))
    const x1 = Math.max(...pieces.map((p) => p.rect.x1))
    const y1 = Math.max(...pieces.map((p) => p.rect.y1))

    const g = this.shapes.clear()
    const colors = alert ? this.alertColors : this.colors
    for (const { piece, points } of pieces)
      g.poly(points).fill(piece.near ? colors.near : colors.far)
    const texture = this.textureFor(x1 - x0, y1 - y0)
    this.renderer.render({
      container: this.shapes,
      target: texture,
      clear: true,
      transform: new Matrix().translate(-x0, -y0),
    })
    this.cone.position.set(x0, y0)
    this.mask.position.set(x0, y0)
    this.updateFront(pieces, { x0, y0, x1, y1 })
    this.view.visible = true
  }

  /** The baked map changed (layers, hidden tiles): its items must be read again. */
  invalidate(): void {
    this.items = null
    this.frontKey = ''
    this.key = ''
    this.front.removeChildren()
    for (const clone of this.clones.values()) clone.destroy({ children: true })
    this.clones.clear()
  }

  setVisible(visible: boolean): void {
    this.view.renderable = visible
  }

  destroy(): void {
    this.renderer.canvas.removeEventListener('webglcontextrestored', this.onContextRestored)
    this.invalidate()
    this.view.destroy({ children: true })
    this.shapes.destroy()
    this.texture?.destroy(true)
  }

  private hide() {
    this.view.visible = false
    this.key = ''
  }

  /** Map pixels of a piece: each point on its sector's plane, cut to a whole pixel. */
  private toScreen(piece: ConePiece): ScreenPiece {
    const sector = this.mesh.sectors[piece.sector]!
    const points: number[] = []
    const rect = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
    for (const [x, y] of piece.points) {
      const [sx, sy] = worldToScreen(x, y, sectorZ(sector, x, y)).map(Math.trunc) as [
        number,
        number,
      ]
      points.push(sx, sy)
      rect.x0 = Math.min(rect.x0, sx)
      rect.y0 = Math.min(rect.y0, sy)
      rect.x1 = Math.max(rect.x1, sx + 1)
      rect.y1 = Math.max(rect.y1, sy + 1)
    }
    return { piece, points, rect }
  }

  /**
   * A render texture of at least `width × height`, kept while it is big enough; made a quarter
   * bigger, so a cone that turns does not ask for a new one every tick.
   */
  private textureFor(width: number, height: number): RenderTexture {
    const t = this.texture
    if (t && t.width >= width && t.height >= height) return t
    t?.destroy(true)
    const texture = RenderTexture.create({
      width: Math.ceil(Math.max(width, t?.width ?? 0) * 1.25),
      height: Math.ceil(Math.max(height, t?.height ?? 0) * 1.25),
      resolution: 1,
    })
    this.texture = texture
    this.cone.texture = texture
    this.mask.texture = texture
    return texture
  }

  /**
   * Each piece is a flat volume a little under its plane (FUN_006292f0 with the lowest z less
   * 0.002, FUN_005fe380), sorted against the map like a character; here its hull. What is in
   * front of any of them is drawn again over the cone. Only the map items over the cone's
   * rectangle (`bounds`) can be in front of a piece.
   */
  private updateFront(pieces: readonly ScreenPiece[], bounds: Rect) {
    this.items ??= prepareOccluders(this.source.order())
    const candidates = this.items.filter((entry) => rectsOverlap(entry.bounds, bounds))
    const front = new Map<number, OccluderItem>()
    for (const { piece, rect } of pieces) {
      const sector = this.mesh.sectors[piece.sector]!
      const hull = convexHull(piece.points)
      let lx = Infinity
      let ly = Infinity
      let hx = -Infinity
      let hy = -Infinity
      let cz = Infinity
      for (const [x, y] of hull) {
        lx = Math.min(lx, x)
        ly = Math.min(ly, y)
        hx = Math.max(hx, x)
        hy = Math.max(hy, y)
        cz = Math.min(cz, sectorZ(sector, x, y))
      }
      const cx = (lx + hx) * 0.5
      const cy = (ly + hy) * 0.5
      const volume: SortablePoly = {
        name: 'VISION',
        cx,
        cy,
        cz: cz - 0.002,
        height: 0,
        radius: 0,
        points: hull.map(([x, y]) => [x - cx, y - cy]),
        tiles: [{ x: rect.x0, y: rect.y0, width: rect.x1 - rect.x0, height: rect.y1 - rect.y0 }],
      }
      for (const entry of itemsInFront(candidates, volume, rect)) front.set(entry.index, entry)
    }
    const order = [...front.values()].sort((a, b) => a.index - b.index)
    const key = order.map((e) => e.index).join(',')
    if (key === this.frontKey) return
    this.frontKey = key
    this.front.removeChildren()
    for (const { item } of order) this.front.addChild(this.cloneOf(item))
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

/** Convex hull (monotone chain), turning the way of a positive shoelace area. */
function convexHull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (sorted.length < 3) return sorted
  const cross = (o: Point, a: Point, b: Point) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: Point[]) => {
    const out: Point[] = []
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop()
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...half(sorted), ...half([...sorted].reverse())]
}

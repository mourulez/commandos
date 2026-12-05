// The animated sea (`.WATER`): the tiles of one ground texture drawn live from a texture that is
// redrawn after every tick, under the baked ground (docs/motor/agua.md).
//
// The game redraws the texture in place, so every tile that uses it changes at once. Here the
// baked ground keeps those tiles as holes (drawn with `erase` in their place in the order: the
// shore sprites drawn after them still cover the water) and this layer shows through them.

import { BufferImageSource, Container, Rectangle, Sprite, Texture, type Renderer } from 'pixi.js'

import type { VolTile } from '@/formats/vol'
import { tileScreenY } from './projection'
import { placePiece, tilePieces } from './tileLayout'
import { WATER_SIZE, warpWater } from './waterWarp'

export class WaterLayer {
  readonly view = new Container({ label: 'water' })
  /** The untouched texture (the game's copy renamed `OLVIDAME`) and the one that is drawn. */
  private readonly original: Uint8Array
  private readonly pixels: Uint8Array
  private readonly source: BufferImageSource
  private readonly textures: Texture[] = []
  private drawn = ''

  /** Null if `texture` is not 256 × 256: the game's loop only covers that size. */
  static create(
    renderer: Renderer,
    texture: Texture,
    tiles: readonly VolTile[],
  ): WaterLayer | null {
    if (texture.frame.width !== WATER_SIZE || texture.frame.height !== WATER_SIZE) return null
    const { pixels } = renderer.extract.pixels({ target: texture, resolution: 1 })
    return new WaterLayer(new Uint8Array(pixels), tiles)
  }

  private constructor(original: Uint8Array, tiles: readonly VolTile[]) {
    this.original = original
    // Until the first tick the game shows the texture as it is in the WAD.
    this.pixels = original.slice()
    this.source = new BufferImageSource({
      resource: this.pixels,
      width: WATER_SIZE,
      height: WATER_SIZE,
      scaleMode: 'nearest',
    })
    for (const tile of tiles) {
      if (tile.hidden) continue
      const { flipX, flipY } = tile.transform
      // Same pieces as the baked tile (a BMP texture repeats across the tile).
      for (const piece of tilePieces({ ...tile, flipX, flipY }, WATER_SIZE, WATER_SIZE, true)) {
        const texture = new Texture({
          source: this.source,
          frame: new Rectangle(piece.srcX, piece.srcY, piece.width, piece.height),
        })
        this.textures.push(texture)
        const sprite = new Sprite(texture)
        const at = placePiece(piece, { flipX, flipY })
        sprite.position.set(tile.x + at.x, tileScreenY(tile.y) + at.y)
        sprite.scale.set(at.scaleX, at.scaleY)
        this.view.addChild(sprite)
      }
    }
  }

  /** Redraws the texture for this tick's ripple phase and drift (only if they changed). */
  draw(phase: number, driftX: number, driftY: number): void {
    const key = `${phase & 0xff},${driftX & 0xff},${driftY & 0xff}`
    if (key === this.drawn) return
    this.drawn = key
    warpWater(this.original, this.pixels, phase, driftX, driftY)
    this.source.update()
  }

  destroy(): void {
    this.view.destroy({ children: true })
    for (const texture of this.textures) texture.destroy(false)
    this.source.destroy()
  }
}

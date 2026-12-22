// Draws a static layer once, at 1:1, into render textures, and shows those instead of its sprites.
//
// Why: the map is made of hundreds of atlas sub-frames side by side, and the ground leaves holes
// under objects. Drawn scaled, each sub-frame's edge could sample the next atlas texel and the
// background could show through where an object's edge sits over a ground hole: thin lines either
// way (they showed with linear filtering; nearest filtering at a whole scale should avoid them, but
// baking does not depend on it). Composited at scale 1 on integer positions, every pixel samples a
// texel centre and every layer is resolved first, as the game does; the chunks are then scaled as
// whole images (clamp-to-edge, so their borders only touch themselves). It is also one sprite per
// chunk to draw instead of hundreds.

import { Container, Matrix, RenderTexture, Sprite, type Renderer } from 'pixi.js'

/** Chunk side in pixels. 1024 stays well under the texture limit of any mobile GPU. */
export const BAKE_CHUNK_SIZE = 1024

export interface ChunkRect {
  x: number
  y: number
  width: number
  height: number
}

/** Splits `width × height` into chunks of at most `size`, row by row. */
export function chunkRects(width: number, height: number, size = BAKE_CHUNK_SIZE): ChunkRect[] {
  const rects: ChunkRect[] = []
  for (let y = 0; y < height; y += size) {
    for (let x = 0; x < width; x += size) {
      rects.push({ x, y, width: Math.min(size, width - x), height: Math.min(size, height - y) })
    }
  }
  return rects
}

export interface BakedLayer {
  /** Chunk sprites to add to the scene, in map pixels. */
  readonly view: Container
  /** Draws `source` again (after changing what is visible in it). */
  rebake(): void
  destroy(): void
}

/**
 * Bakes `source` (not on the stage) over the area `width × height` from the origin.
 * Anything outside that area is cut.
 */
export function bakeLayer(
  renderer: Renderer,
  source: Container,
  width: number,
  height: number,
): BakedLayer {
  const view = new Container({ label: 'baked' })
  const chunks = chunkRects(width, height).map((rect) => {
    // Resolution 1: one texel per map pixel, exactly like the source sprites.
    const texture = RenderTexture.create({ width: rect.width, height: rect.height, resolution: 1 })
    const sprite = new Sprite(texture)
    sprite.position.set(rect.x, rect.y)
    view.addChild(sprite)
    return { rect, texture }
  })

  const rebake = () => {
    for (const { rect, texture } of chunks) {
      renderer.render({
        container: source,
        target: texture,
        clear: true,
        transform: new Matrix().translate(-rect.x, -rect.y),
      })
    }
  }
  rebake()
  // Pixi restores the atlas textures first, but GPU-only targets lose their pixels.
  // Draw the current source, including any destruction, without resetting the mission.
  const canvas = renderer.canvas
  canvas.addEventListener('webglcontextrestored', rebake)

  return {
    view,
    rebake,
    destroy() {
      canvas.removeEventListener('webglcontextrestored', rebake)
      view.destroy({ children: true })
      for (const { texture } of chunks) texture.destroy(true)
    },
  }
}

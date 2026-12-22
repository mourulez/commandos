// Packs RGBA images into a single atlas page (shelf packing) and writes the Pixi spritesheet JSON.

export interface AtlasInput {
  name: string
  width: number
  height: number
  rgba: Uint8Array
  /**
   * How the border is filled: `wrap` copies the opposite edge (textures that tile, so sub-frames
   * sampled at the seam blend with the right neighbour), `clamp` repeats the edge pixel.
   */
  edge: 'wrap' | 'clamp'
}

export interface AtlasFrame {
  x: number
  y: number
  w: number
  h: number
}

export interface Atlas {
  width: number
  height: number
  rgba: Uint8Array
  frames: Map<string, AtlasFrame>
}

/** Border around every image, filled per `edge`, so linear filtering never bleeds between frames. */
export const ATLAS_PADDING = 2

/** Width of the page. */
export const ATLAS_WIDTH = 2048

/**
 * Tallest page allowed. Some maps and their characters need more than 2048 px; 4096 is a side that
 * the GPUs of today's devices take (WebGL2 only guarantees 2048).
 */
export const ATLAS_MAX_HEIGHT = 4096

export function packAtlas(
  inputs: readonly AtlasInput[],
  width = ATLAS_WIDTH,
  maxHeight = ATLAS_MAX_HEIGHT,
): Atlas {
  const pad = ATLAS_PADDING
  // Tallest first, then by name, so the layout is deterministic.
  const order = [...inputs].sort((a, b) => b.height - a.height || (a.name < b.name ? -1 : 1))

  const placed: { input: AtlasInput; x: number; y: number }[] = []
  let x = 0
  let y = 0
  let shelfHeight = 0
  for (const input of order) {
    const cellW = input.width + 2 * pad
    const cellH = input.height + 2 * pad
    if (cellW > width)
      throw new Error(`atlas: ${input.name} (${input.width} px) is wider than the page`)
    if (x + cellW > width) {
      y += shelfHeight
      x = 0
      shelfHeight = 0
    }
    placed.push({ input, x: x + pad, y: y + pad })
    x += cellW
    shelfHeight = Math.max(shelfHeight, cellH)
  }
  // Multiple of 4 keeps the texture friendly to every GPU without wasting a power of two.
  const height = Math.ceil((y + shelfHeight) / 4) * 4
  if (height > maxHeight)
    throw new Error(`atlas: needs ${height} px of height, the limit is ${maxHeight}`)

  const rgba = new Uint8Array(width * height * 4)
  const frames = new Map<string, AtlasFrame>()
  for (const { input, x: fx, y: fy } of placed) {
    const { width: w, height: h, rgba: src, edge } = input
    const pick = (v: number, size: number) =>
      edge === 'wrap' ? ((v % size) + size) % size : Math.min(Math.max(v, 0), size - 1)
    for (let dy = -pad; dy < h + pad; dy++) {
      const sy = pick(dy, h)
      for (let dx = -pad; dx < w + pad; dx++) {
        const sx = pick(dx, w)
        const s = (sy * w + sx) * 4
        const d = ((fy + dy) * width + (fx + dx)) * 4
        rgba[d] = src[s]!
        rgba[d + 1] = src[s + 1]!
        rgba[d + 2] = src[s + 2]!
        rgba[d + 3] = src[s + 3]!
      }
    }
    if (frames.has(input.name)) throw new Error(`atlas: duplicate name ${input.name}`)
    frames.set(input.name, { x: fx, y: fy, w, h })
  }
  return { width, height, rgba, frames }
}

/** Pixi `SpritesheetData`. Frame keys are the original WAD names. */
export function spritesheetJson(atlas: Atlas, image: string) {
  const frames: Record<string, unknown> = {}
  for (const [name, f] of [...atlas.frames].sort(([a], [b]) => (a < b ? -1 : 1))) {
    frames[name] = {
      frame: f,
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: f.w, h: f.h },
      sourceSize: { w: f.w, h: f.h },
    }
  }
  return {
    frames,
    meta: {
      app: 'commandos tools/convert-mission.ts',
      image,
      format: 'RGBA8888',
      size: { w: atlas.width, h: atlas.height },
      scale: 1,
    },
  }
}

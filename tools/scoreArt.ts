// Cuts the drawings of the score screen (FUN_005741d0) out of its backgrounds, without them: ours
// is another.

import type { Picture } from './bmp.ts'

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export function crop(source: Picture, { x, y, width, height }: Box): Picture {
  const rgba = new Uint8Array(width * height * 4)
  for (let row = 0; row < height; row++) {
    const at = 4 * ((y + row) * source.width + x)
    rgba.set(source.rgba.subarray(at, at + 4 * width), 4 * row * width)
  }
  return { width, height, rgba }
}

/**
 * An icon of PUNT000.BMP, which is drawn inside a light grey outline: what the background reaches
 * from the box's edges without crossing that outline is cleared, and the box is cut to the rest.
 */
export function outlinedIcon(source: Picture, box: Box): Picture {
  const icon = crop(source, box)
  const { width, height, rgba } = icon
  const outline = (i: number) => {
    const r = rgba[4 * i]!
    const g = rgba[4 * i + 1]!
    const b = rgba[4 * i + 2]!
    return Math.min(r, g, b) > 90 && Math.max(r, g, b) - Math.min(r, g, b) < 24
  }
  const outside = new Uint8Array(width * height)
  const queue: number[] = []
  const visit = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const i = y * width + x
    if (outside[i] || outline(i)) return
    outside[i] = 1
    queue.push(i)
  }
  for (let x = 0; x < width; x++) for (const y of [0, height - 1]) visit(x, y)
  for (let y = 0; y < height; y++) for (const x of [0, width - 1]) visit(x, y)
  while (queue.length) {
    const i = queue.pop()!
    const x = i % width
    const y = (i - x) / width
    visit(x - 1, y)
    visit(x + 1, y)
    visit(x, y - 1)
    visit(x, y + 1)
  }
  // Specks of the background as light as the outline: keep only the biggest piece.
  const piece = new Int32Array(width * height)
  const sizes = [0]
  for (let start = 0; start < piece.length; start++) {
    if (outside[start] || piece[start]) continue
    const label = sizes.push(0) - 1
    const stack = [start]
    piece[start] = label
    while (stack.length) {
      const i = stack.pop()!
      sizes[label]!++
      const x = i % width
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ] as const) {
        const nx = x + dx
        const j = i + dy * width + dx
        if (nx < 0 || nx >= width || j < 0 || j >= piece.length || outside[j] || piece[j]) continue
        piece[j] = label
        stack.push(j)
      }
    }
  }
  const biggest = sizes.indexOf(Math.max(...sizes))
  let left = width
  let right = 0
  let top = height
  let bottom = 0
  for (let i = 0; i < piece.length; i++) {
    if (piece[i] !== biggest) {
      rgba[4 * i + 3] = 0
      continue
    }
    const x = i % width
    const y = (i - x) / width
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  return crop(icon, { x: left, y: top, width: right - left + 1, height: bottom - top + 1 })
}

/**
 * A figure cut along `outline` (pixel coordinates of `source`), fading out over `fade` pixels
 * towards the right and bottom edges of `box`, where the drawing is cut off.
 */
export function figure(
  source: Picture,
  box: Box,
  outline: readonly (readonly [number, number])[],
  fade = { right: 1, bottom: 1 },
): Picture {
  const out = crop(source, box)
  for (let row = 0; row < box.height; row++) {
    const y = box.y + row + 0.5
    // Where the outline crosses this row: inside between each pair.
    const crossings: number[] = []
    for (let i = 0; i < outline.length; i++) {
      const [x1, y1] = outline[i]!
      const [x2, y2] = outline[(i + 1) % outline.length]!
      if (y1 <= y !== y2 <= y) crossings.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1))
    }
    crossings.sort((a, b) => a - b)
    for (let col = 0; col < box.width; col++) {
      const x = box.x + col + 0.5
      const inside = crossings.filter((c) => c < x).length % 2 === 1
      const alpha = inside
        ? Math.min(1, (box.width - col) / fade.right, (box.height - row) / fade.bottom)
        : 0
      out.rgba[4 * (row * box.width + col) + 3] = Math.round(255 * alpha)
    }
  }
  return out
}

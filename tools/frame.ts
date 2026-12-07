// The portrait frame for the interface, from the game's MARC0000.RLE. The game drew it at the top of
// the screen, against the edge, so it has a one-pixel top and a thick bevelled bottom. Floating over
// the map it looks cut off: the bottom strip, mirrored, takes the place of the top row.

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Frame {
  width: number
  height: number
  /** Straight RGBA, `width × height × 4` bytes. */
  rgba: Uint8Array
  /** The transparent window the portrait shows through. */
  window: Rect
  /** Where the energy bar goes. */
  bar: Rect
}

/**
 * The frame with a top strip mirroring its bottom one: the rows under the window, flipped, replace
 * the rows above it. The window and the bar move down with them.
 */
export function mirrorBottomStrip(frame: Frame): Frame {
  const { width, height, rgba, window, bar } = frame
  const stride = width * 4
  const below = window.y + window.height
  const strip = height - below
  const rows = (from: number, to: number) => rgba.subarray(from * stride, to * stride)

  const out = new Uint8Array((strip + window.height + strip) * stride)
  for (let i = 0; i < strip; i++) out.set(rows(height - 1 - i, height - i), i * stride)
  out.set(rows(window.y, below), strip * stride)
  out.set(rows(below, height), (strip + window.height) * stride)

  const shift = strip - window.y
  return {
    width,
    height: out.length / stride,
    rgba: out,
    window: { ...window, y: window.y + shift },
    bar: { ...bar, y: bar.y + shift },
  }
}

/**
 * The verb frame, from the portrait frame (after `mirrorBottomStrip`): its left border and its
 * window, and on the right the left border mirrored, so it is symmetric. The window stays where it
 * is, the same size as the portrait's, so both stacks are as tall. The energy bar's slot is gone.
 */
export function verbFrame(portrait: Frame): Omit<Frame, 'bar'> {
  const { window, rgba } = portrait
  const right = window.x + window.width
  const width = right + window.x
  const out = new Uint8Array(width * portrait.height * 4)
  for (let y = 0; y < portrait.height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = x < right ? x : width - 1 - x
      const from = (y * portrait.width + sx) * 4
      out.set(rgba.subarray(from, from + 4), (y * width + x) * 4)
    }
  }
  return { width, height: portrait.height, rgba: out, window: { ...window } }
}

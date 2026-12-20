/** At 1024 × 768 the original HUD occupies 47 rows, leaving 721 rows of map (measured in-game). */
export const GAME_SCREEN_ROWS = 768
export const GAME_VISIBLE_ROWS = GAME_SCREEN_ROWS - 47

/** Touch screens need larger map pixels. Fractional device scales use sharp bilinear. */
export const TOUCH_MIN_PIXEL_SIZE = 4 / 3

/** Device pixels per game pixel before map coverage constraints and pinch zoom. */
export function basePixelScale(
  deviceHeight: number,
  pixelRatio: number,
  visibleRows: number,
  minPixelSize?: number,
): number {
  return Math.max(
    1,
    Math.round(deviceHeight / visibleRows),
    minPixelSize === undefined ? Math.round(pixelRatio) : pixelRatio * minPixelSize,
  )
}

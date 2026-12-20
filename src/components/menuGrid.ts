import {
  basePixelScale,
  GAME_SCREEN_ROWS,
  GAME_VISIBLE_ROWS,
  TOUCH_MIN_PIXEL_SIZE,
} from '@/bridge/pixelScale'
import type { ViewportInfo } from './squad'

export interface MenuGrid {
  /** CSS pixels per design unit in the full 768-row menu, including the former HUD area. */
  layout: number
  /** CSS pixels per raster pixel, as at the camera's base zoom. */
  pixel: number
}

export function menuGrid({ width, height, pixelRatio, coarse }: ViewportInfo): MenuGrid {
  const scale = basePixelScale(
    height * pixelRatio,
    pixelRatio,
    GAME_VISIBLE_ROWS,
    coarse ? TOUCH_MIN_PIXEL_SIZE : undefined,
  )
  return {
    layout: Math.min(height / GAME_SCREEN_ROWS, width / 630),
    pixel: scale / pixelRatio,
  }
}

/** Size in whole game pixels before sharp bilinear enlargement. */
export function menuFontSize(size: number, grid: MenuGrid): number {
  // Below 13 pixels the counters of the version digits close up on short touch screens.
  return Math.max(13, Math.round((size * grid.layout) / grid.pixel))
}

/** Match sprite transparency: the browser's antialiasing only determines coverage. */
export function maskLettering(rgba: Uint8ClampedArray): void {
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = rgba[i]! >= 128 ? 255 : 0
}

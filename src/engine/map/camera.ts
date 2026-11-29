// 2D camera over the map: pure maths, no Pixi. `x`, `y` are the map pixel at the viewport's
// top-left corner; `zoom` is screen (CSS) pixels per map pixel.
//
// There is no player zoom: panning is the core mechanic and the game has no zoom. The scale is
// derived from the viewport, and it is a whole number of device pixels per map pixel: textures
// are sampled with nearest filtering, so every map pixel is drawn as a sharp block of the same
// size, as in the game (which drew the map at 1:1).

/**
 * Map rows the original game shows: at 1024×768 (4:3, one game pixel per map pixel) the top HUD
 * bar takes ≈47 rows, leaving 721 rows of map. Measured on a capture of the real game.
 */
export const GAME_VISIBLE_ROWS = 721

/**
 * Smallest map pixel, in CSS pixels, on a touch screen. A CSS pixel on a phone or a tablet is
 * physically much smaller than on a desktop monitor, so at one CSS pixel the characters are too
 * small to play: there the map pixel is at least this big, and the screen shows fewer rows.
 */
export const TOUCH_MIN_PIXEL_SIZE = 1.5

export interface CameraOptions {
  mapWidth: number
  mapHeight: number
  /** Map rows to show vertically; defaults to the original game's. */
  visibleRows?: number
}

export interface ViewportOptions {
  /** Device pixels per CSS pixel. */
  pixelRatio?: number
  /** Smallest map pixel in CSS pixels (TOUCH_MIN_PIXEL_SIZE on a touch screen). */
  minPixelSize?: number
}

export class Camera {
  x = 0
  y = 0
  zoom = 1
  /** Device pixels per map pixel: always a whole number. */
  scale = 1
  viewWidth = 1
  viewHeight = 1
  readonly mapWidth: number
  readonly mapHeight: number
  readonly visibleRows: number

  constructor({ mapWidth, mapHeight, visibleRows = GAME_VISIBLE_ROWS }: CameraOptions) {
    this.mapWidth = mapWidth
    this.mapHeight = mapHeight
    this.visibleRows = visibleRows
  }

  /**
   * Device pixels per map pixel for a viewport of `deviceWidth × deviceHeight` device pixels: the
   * whole number closest to showing the game's rows, raised if needed so that
   * - a map pixel is not smaller than `minPixelSize` CSS pixels (rounded), or the sprites shrink on
   *   a phone;
   * - the map covers the screen: no empty bands beside a narrow map or below a short one.
   */
  static scaleFor(
    deviceWidth: number,
    deviceHeight: number,
    pixelRatio: number,
    mapWidth: number,
    mapHeight: number,
    visibleRows: number,
    minPixelSize = 1,
  ): number {
    return Math.max(
      1,
      Math.round(deviceHeight / visibleRows),
      Math.round(pixelRatio * minPixelSize),
      Math.ceil(deviceWidth / mapWidth),
      Math.ceil(deviceHeight / mapHeight),
    )
  }

  /** `width × height` in CSS pixels. */
  setViewport(
    width: number,
    height: number,
    { pixelRatio = 1, minPixelSize = 1 }: ViewportOptions = {},
  ): void {
    // Keep the map point at the centre of the screen where it was.
    const [cx, cy] = this.screenToWorld(this.viewWidth / 2, this.viewHeight / 2)
    this.viewWidth = Math.max(1, width)
    this.viewHeight = Math.max(1, height)
    this.scale = Camera.scaleFor(
      this.viewWidth * pixelRatio,
      this.viewHeight * pixelRatio,
      pixelRatio,
      this.mapWidth,
      this.mapHeight,
      this.visibleRows,
      minPixelSize,
    )
    this.zoom = this.scale / pixelRatio
    this.centerOn(cx, cy)
  }

  centerOn(worldX: number, worldY: number): void {
    this.x = worldX - this.viewWidth / 2 / this.zoom
    this.y = worldY - this.viewHeight / 2 / this.zoom
    this.clamp()
  }

  /** Moves the map with the finger: a drag of (dx, dy) screen pixels. */
  panBy(dx: number, dy: number): void {
    this.x -= dx / this.zoom
    this.y -= dy / this.zoom
    this.clamp()
  }

  screenToWorld(sx: number, sy: number): [number, number] {
    return [this.x + sx / this.zoom, this.y + sy / this.zoom]
  }

  worldToScreen(wx: number, wy: number): [number, number] {
    return [(wx - this.x) * this.zoom, (wy - this.y) * this.zoom]
  }

  /** Keeps the map edges inside the viewport. The zoom always covers it, so no bands can show. */
  private clamp(): void {
    const visibleW = this.viewWidth / this.zoom
    const visibleH = this.viewHeight / this.zoom
    this.x = Math.min(Math.max(this.x, 0), Math.max(0, this.mapWidth - visibleW))
    this.y = Math.min(Math.max(this.y, 0), Math.max(0, this.mapHeight - visibleH))
  }
}

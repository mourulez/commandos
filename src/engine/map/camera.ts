// 2D camera over the map: pure maths, no Pixi. `x`, `y` are the map pixel at the viewport's
// top-left corner; `zoom` is screen (CSS) pixels per map pixel.
//
// The game has no zoom: the base scale (`baseZoom`) is derived from the viewport, to show as many
// map rows as the game. On top of it the player can pinch (our addition, not the game's): out until
// the map just covers the screen, in up to `MAX_ZOOM_IN` times the base. Textures are sampled with
// nearest filtering and the map is drawn at a whole number of canvas pixels per map pixel
// (`renderScale`), so every map pixel is a sharp block of the same size, as in the game (which drew
// the map at 1:1).
//
// At the base scale the canvas usually has one pixel per device pixel and that whole number is the
// scale on screen. A touch screen can ask for an in-between size (`minPixelSize`), and the player's
// zoom is any size: the canvas then gets more pixels than the screen (`resolution` above the
// device's ratio) and the browser shrinks it, with linear filtering, to the fractional scale. It is
// "sharp bilinear", as in emulators: blocks of the same size, sharp inside, with edges softened by
// at most a device pixel.

/**
 * Map rows the original game shows: at 1024×768 (4:3, one game pixel per map pixel) the top HUD
 * bar takes ≈47 rows, leaving 721 rows of map. Measured on a capture of the real game.
 */
export const GAME_VISIBLE_ROWS = 721

/**
 * Smallest map pixel, in CSS pixels, on a touch screen. A CSS pixel on a phone or a tablet is
 * physically much smaller than on a desktop monitor, so at one CSS pixel the characters are too
 * small to play: there the map pixel is at least this big, and the screen shows fewer rows.
 * Not a whole number of device pixels on most phones: drawn sharp bilinear.
 */
export const TOUCH_MIN_PIXEL_SIZE = 4 / 3

/** Closest the player can zoom in, relative to the base scale. */
export const MAX_ZOOM_IN = 1.5

/** Scales this close to a whole number are taken as that number (floating-point noise). */
const WHOLE_EPSILON = 1e-6

export interface CameraOptions {
  mapWidth: number
  mapHeight: number
  /** Map rows to show vertically; defaults to the original game's. */
  visibleRows?: number
}

export interface ViewportOptions {
  /** Device pixels per CSS pixel. */
  pixelRatio?: number
  /**
   * Smallest map pixel, in CSS pixels, exactly: the scale may become fractional. Without it, a
   * map pixel is not smaller than a CSS pixel rounded to whole device pixels.
   */
  minPixelSize?: number
}

export class Camera {
  x = 0
  y = 0
  /** CSS pixels per map pixel: the base scale times the player's zoom. */
  zoom = 1
  /** The game's scale for the viewport, in CSS pixels per map pixel, without the player's zoom. */
  baseZoom = 1
  /**
   * Device pixels per map pixel: a whole number at the base scale, unless `minPixelSize` asks for
   * less; any size with the player's zoom.
   */
  scale = 1
  /** Canvas pixels per map pixel: always a whole number, the scale rounded up. */
  renderScale = 1
  /** Canvas pixels per CSS pixel, for the renderer: the device's ratio when the scale is whole. */
  resolution = 1
  viewWidth = 1
  viewHeight = 1
  readonly mapWidth: number
  readonly mapHeight: number
  readonly visibleRows: number
  private pixelRatio = 1
  /** The player's zoom relative to the base scale: kept when the viewport changes (rotation). */
  private zoomFactor = 1

  constructor({ mapWidth, mapHeight, visibleRows = GAME_VISIBLE_ROWS }: CameraOptions) {
    this.mapWidth = mapWidth
    this.mapHeight = mapHeight
    this.visibleRows = visibleRows
  }

  /**
   * Device pixels per map pixel for a viewport of `deviceWidth × deviceHeight` device pixels: the
   * whole number closest to showing the game's rows, raised if needed so that
   * - a map pixel is not smaller than a CSS pixel (rounded), or the sprites shrink on a phone; or
   *   than `minPixelSize` CSS pixels, exactly, when given (the result can then be fractional);
   * - the map covers the screen: no empty bands beside a narrow map or below a short one.
   */
  static scaleFor(
    deviceWidth: number,
    deviceHeight: number,
    pixelRatio: number,
    mapWidth: number,
    mapHeight: number,
    visibleRows: number,
    minPixelSize?: number,
  ): number {
    const scale = Math.max(
      1,
      Math.round(deviceHeight / visibleRows),
      minPixelSize === undefined ? Math.round(pixelRatio) : pixelRatio * minPixelSize,
      Math.ceil(deviceWidth / mapWidth),
      Math.ceil(deviceHeight / mapHeight),
    )
    const whole = Math.round(scale)
    return Math.abs(scale - whole) < WHOLE_EPSILON ? whole : scale
  }

  /** `width × height` in CSS pixels. */
  setViewport(
    width: number,
    height: number,
    { pixelRatio = 1, minPixelSize }: ViewportOptions = {},
  ): void {
    // Keep the map point at the centre of the screen where it was.
    const [cx, cy] = this.screenToWorld(this.viewWidth / 2, this.viewHeight / 2)
    this.viewWidth = Math.max(1, width)
    this.viewHeight = Math.max(1, height)
    this.pixelRatio = pixelRatio
    const baseScale = Camera.scaleFor(
      this.viewWidth * pixelRatio,
      this.viewHeight * pixelRatio,
      pixelRatio,
      this.mapWidth,
      this.mapHeight,
      this.visibleRows,
      minPixelSize,
    )
    this.baseZoom = baseScale / pixelRatio
    this.setZoom(this.baseZoom * this.zoomFactor)
    this.centerOn(cx, cy)
  }

  /** Farthest the player can zoom out: the map just covers the screen, so no bands show. */
  get minZoom(): number {
    return Math.min(
      this.baseZoom,
      Math.max(this.viewWidth / this.mapWidth, this.viewHeight / this.mapHeight),
    )
  }

  /** Closest the player can zoom in. */
  get maxZoom(): number {
    return this.baseZoom * MAX_ZOOM_IN
  }

  /** Zooms by `factor` keeping the map point under (screenX, screenY) still. */
  zoomAt(screenX: number, screenY: number, factor: number): void {
    const [wx, wy] = this.screenToWorld(screenX, screenY)
    this.setZoom(this.zoom * factor)
    this.zoomFactor = this.zoom / this.baseZoom
    this.x = wx - screenX / this.zoom
    this.y = wy - screenY / this.zoom
    this.clamp()
  }

  /** Sets the zoom within its limits and derives the device and canvas scales from it. */
  private setZoom(zoom: number): void {
    this.zoom = Math.min(Math.max(zoom, this.minZoom), this.maxZoom)
    const scale = this.zoom * this.pixelRatio
    const whole = Math.round(scale)
    this.scale = Math.abs(scale - whole) < WHOLE_EPSILON ? whole : scale
    if (this.scale === whole) this.zoom = whole / this.pixelRatio
    // Below one device pixel per map pixel (zoomed out on a small screen) the canvas still draws
    // a map pixel as one canvas pixel, and the browser shrinks it.
    this.renderScale = Math.max(1, Math.ceil(this.scale))
    this.resolution =
      this.renderScale === this.scale ? this.pixelRatio : this.renderScale / this.zoom
  }

  centerOn(worldX: number, worldY: number): void {
    ;[this.x, this.y] = this.centeredPosition(worldX, worldY)
  }

  /**
   * Where the viewport's corner goes to centre the map point (worldX, worldY) at the current zoom,
   * or as near as the map edges allow (no bands).
   */
  centeredPosition(worldX: number, worldY: number): [number, number] {
    return this.clamped(
      worldX - this.viewWidth / 2 / this.zoom,
      worldY - this.viewHeight / 2 / this.zoom,
    )
  }

  /** Puts the viewport's corner at the map pixel (x, y), within the map edges. */
  moveTo(x: number, y: number): void {
    ;[this.x, this.y] = this.clamped(x, y)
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
    ;[this.x, this.y] = this.clamped(this.x, this.y)
  }

  private clamped(x: number, y: number): [number, number] {
    const visibleW = this.viewWidth / this.zoom
    const visibleH = this.viewHeight / this.zoom
    return [
      Math.min(Math.max(x, 0), Math.max(0, this.mapWidth - visibleW)),
      Math.min(Math.max(y, 0), Math.max(0, this.mapHeight - visibleH)),
    ]
  }
}

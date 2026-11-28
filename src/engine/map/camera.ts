// 2D camera over the map: pure maths, no Pixi. `x`, `y` are the map pixel at the viewport's
// top-left corner; `zoom` is screen pixels per map pixel.

export interface CameraOptions {
  mapWidth: number
  mapHeight: number
  maxZoom?: number
}

export class Camera {
  x = 0
  y = 0
  zoom = 1
  viewWidth = 1
  viewHeight = 1
  readonly mapWidth: number
  readonly mapHeight: number
  readonly maxZoom: number

  constructor({ mapWidth, mapHeight, maxZoom = 4 }: CameraOptions) {
    this.mapWidth = mapWidth
    this.mapHeight = mapHeight
    this.maxZoom = maxZoom
  }

  /** Smallest zoom: the map still covers the whole viewport, so no empty bands show. */
  get minZoom(): number {
    return Math.min(
      Math.max(this.viewWidth / this.mapWidth, this.viewHeight / this.mapHeight),
      this.maxZoom,
    )
  }

  setViewport(width: number, height: number): void {
    // Keep the map point at the centre of the screen where it was.
    const [cx, cy] = this.screenToWorld(this.viewWidth / 2, this.viewHeight / 2)
    this.viewWidth = Math.max(1, width)
    this.viewHeight = Math.max(1, height)
    this.zoom = this.clampZoom(this.zoom)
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

  /** Zooms by `factor` keeping the map point under (screenX, screenY) still. */
  zoomAt(screenX: number, screenY: number, factor: number): void {
    const [wx, wy] = this.screenToWorld(screenX, screenY)
    this.zoom = this.clampZoom(this.zoom * factor)
    this.x = wx - screenX / this.zoom
    this.y = wy - screenY / this.zoom
    this.clamp()
  }

  screenToWorld(sx: number, sy: number): [number, number] {
    return [this.x + sx / this.zoom, this.y + sy / this.zoom]
  }

  worldToScreen(wx: number, wy: number): [number, number] {
    return [(wx - this.x) * this.zoom, (wy - this.y) * this.zoom]
  }

  private clampZoom(zoom: number): number {
    return Math.min(Math.max(zoom, this.minZoom), this.maxZoom)
  }

  /** Keeps the map edges inside the viewport; centres the map on an axis where it is smaller. */
  private clamp(): void {
    const visibleW = this.viewWidth / this.zoom
    const visibleH = this.viewHeight / this.zoom
    this.x =
      visibleW >= this.mapWidth
        ? (this.mapWidth - visibleW) / 2
        : Math.min(Math.max(this.x, 0), this.mapWidth - visibleW)
    this.y =
      visibleH >= this.mapHeight
        ? (this.mapHeight - visibleH) / 2
        : Math.min(Math.max(this.y, 0), this.mapHeight - visibleH)
  }
}

// The camera travelling to a map point (a commando just selected), at the zoom it has. Ours: the game
// jumps. It eases out over GLIDE_MS and goes no further than the map edges allow, so no bands show.
// Pure maths on the camera, driven by the ticker; the player's own drag or pinch stops it.

import type { Camera } from './camera'

/** How long the camera takes to get there, ms. */
export const GLIDE_MS = 350

export class CameraGlide {
  private from: [number, number] = [0, 0]
  private target: [number, number] | null = null
  private elapsed = 0

  get active(): boolean {
    return this.target !== null
  }

  /** Starts travelling from where the camera is to centre the map point (x, y). */
  start(camera: Camera, x: number, y: number): void {
    this.from = [camera.x, camera.y]
    this.target = [x, y]
    this.elapsed = 0
  }

  cancel(): void {
    this.target = null
  }

  /**
   * Moves the camera `ms` further. The corner it heads for is worked out again each time, so a
   * resize or a change of zoom on the way does not leave it off target. Returns whether it moved.
   */
  update(camera: Camera, ms: number): boolean {
    if (!this.target) return false
    this.elapsed += ms
    const t = Math.min(1, this.elapsed / GLIDE_MS)
    const ease = 1 - (1 - t) ** 3
    const [tx, ty] = camera.centeredPosition(...this.target)
    camera.moveTo(
      this.from[0] + (tx - this.from[0]) * ease,
      this.from[1] + (ty - this.from[1]) * ease,
    )
    if (t >= 1) this.target = null
    return true
  }
}

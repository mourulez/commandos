// The mark of a tap that is not a point on the ground (OURS). With a mouse the game shows what a
// click would do before it is made: over a wall the commando climbs, the cursor is the ice axe
// (CUR_PIOLET, C_PICO.RLE: FUN_005e0f10). A finger has no cursor, so the map shows that cursor for
// a moment where the tap landed, with its hot spot on it: the commando climbs or comes down the
// wall, he does not walk to the ground near it. In map pixels, as the game draws its cursor at
// its scale of one.

import { Assets, Container, Sprite, type Texture } from 'pixi.js'

import ui from '@assets/ui/ui.json'

/** How long a mark stays (ms), and the last part of it, when it fades out. */
export const TAP_MARK_MS = 600
const TAP_MARK_FADE_MS = 200

const cursorUrls = import.meta.glob<string>('@assets/ui/cursors/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** The URL of a cursor's image (`ui.json`'s `cursors`). */
function cursorUrl(file: string): string {
  const found = Object.entries(cursorUrls).find(([path]) => path.endsWith(`/ui/${file}`))
  if (!found) throw new Error(`${file} has not been generated (pnpm convert:ui)`)
  return found[1]
}

/** How opaque a mark is `elapsed` ms after its tap: whole, then fading out; 0 when it is over. */
export function tapMarkAlpha(elapsed: number): number {
  if (elapsed < 0 || elapsed >= TAP_MARK_MS) return 0
  return Math.min(1, (TAP_MARK_MS - elapsed) / TAP_MARK_FADE_MS)
}

export class TapMarkLayer {
  readonly view = new Container({ label: 'tap-mark' })
  private readonly sprite = new Sprite()
  private readonly url: string
  private texture: Texture | null = null
  private since: number | null = null
  private destroyed = false

  constructor() {
    const cursor = ui.cursors.PIOLET
    this.url = cursorUrl(cursor.file)
    this.sprite.pivot.set(cursor.hotspot[0], cursor.hotspot[1])
    this.sprite.visible = false
    this.view.addChild(this.sprite)
    void Assets.load<Texture>(this.url).then((texture) => {
      if (this.destroyed) return
      this.texture = texture
      this.sprite.texture = texture
    })
  }

  /** Marks the tap at map pixel (`mx`, `my`), at time `now` (ms). */
  mark(mx: number, my: number, now: number): void {
    this.sprite.position.set(Math.round(mx), Math.round(my))
    this.since = now
  }

  /** Shows the mark as it is at time `now` (ms). */
  update(now: number): void {
    // Until its image has loaded the mark waits, hidden.
    const alpha = this.since === null || !this.texture ? 0 : tapMarkAlpha(now - this.since)
    if (alpha === 0 && this.texture) this.since = null
    this.sprite.visible = alpha > 0
    this.sprite.alpha = alpha
  }

  destroy(): void {
    this.destroyed = true
    this.view.destroy({ children: true })
    void Assets.unload(this.url)
  }
}

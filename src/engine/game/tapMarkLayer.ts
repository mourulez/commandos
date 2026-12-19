// The mark of a tap that is not a point on the ground (OURS). With a mouse the game shows what a
// click would do before it is made (FUN_005e0f10): over a wall the commando climbs, the cursor is
// the ice axe (CUR_PIOLET, C_PICO.RLE); over an element he uses (a barrel he lifts, a vehicle he
// gets in), a hand pulling a lever (CUR_USAR, C_USAR1.RLE and C_USAR2.RLE, animated). A finger has
// no cursor, so the map shows that cursor for a moment where the tap landed, with its hot spot on
// it: the commando climbs, or goes to use what was tapped; he does not walk to the ground near it.
// In map pixels, as the game draws its cursor at its scale of one, and with its frames at the
// game's pace.

import { Assets, Container, Sprite, type Texture } from 'pixi.js'

import ui from '@assets/ui/ui.json'

/** How long a mark stays (ms), and the last part of it, when it fades out. */
export const TAP_MARK_MS = 600
const TAP_MARK_FADE_MS = 200

/** A game frame (ms): the frame limiter's (FUN_00647540). A cursor's frame stays a few of them. */
const GAME_FRAME_MS = 50

/** The cursors a tap is marked with (`ui.json`'s `cursors`). */
export type TapCursor = keyof typeof ui.cursors

/** A frame of a cursor: how many game frames it stays. */
interface CursorTiming {
  ticks: number
}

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

/**
 * The frame of a cursor `elapsed` ms after its tap: from the first one, each one its game frames,
 * round and round (FUN_005ec3a0).
 */
export function cursorFrameAt(frames: readonly CursorTiming[], elapsed: number): number {
  const total = frames.reduce((sum, f) => sum + f.ticks, 0)
  if (frames.length <= 1 || total <= 0) return 0
  let tick = Math.floor(Math.max(0, elapsed) / GAME_FRAME_MS) % total
  for (let i = 0; i < frames.length; i++) {
    tick -= frames[i]!.ticks
    if (tick < 0) return i
  }
  return 0
}

/** A frame of a cursor, ready to draw: its texture once it has loaded, and its hot spot. */
interface LoadedFrame {
  url: string
  texture: Texture | null
  hotspot: readonly number[]
  ticks: number
}

export class TapMarkLayer {
  readonly view = new Container({ label: 'tap-mark' })
  private readonly sprite = new Sprite()
  private readonly cursors = new Map<TapCursor, LoadedFrame[]>()
  private cursor: TapCursor = 'PIOLET'
  private since: number | null = null
  private destroyed = false

  constructor() {
    this.sprite.visible = false
    this.view.addChild(this.sprite)
    for (const name of Object.keys(ui.cursors) as TapCursor[]) {
      const frames: LoadedFrame[] = ui.cursors[name].frames.map((frame) => ({
        url: cursorUrl(frame.file),
        texture: null,
        hotspot: frame.hotspot,
        ticks: frame.ticks,
      }))
      this.cursors.set(name, frames)
      for (const frame of frames)
        void Assets.load<Texture>(frame.url).then((texture) => {
          if (!this.destroyed) frame.texture = texture
        })
    }
  }

  /** Marks the tap at map pixel (`mx`, `my`) with `cursor`, at time `now` (ms). */
  mark(cursor: TapCursor, mx: number, my: number, now: number): void {
    this.cursor = cursor
    this.sprite.position.set(Math.round(mx), Math.round(my))
    this.since = now
  }

  /** Shows the mark as it is at time `now` (ms). */
  update(now: number): void {
    const frames = this.cursors.get(this.cursor)!
    const elapsed = this.since === null ? 0 : now - this.since
    const frame = frames[cursorFrameAt(frames, elapsed)]!
    // Until its image has loaded the mark waits, hidden.
    const alpha = this.since === null || !frame.texture ? 0 : tapMarkAlpha(elapsed)
    if (alpha === 0 && frame.texture) this.since = null
    if (frame.texture && this.sprite.texture !== frame.texture) {
      this.sprite.texture = frame.texture
      this.sprite.pivot.set(frame.hotspot[0], frame.hotspot[1])
    }
    this.sprite.visible = alpha > 0
    this.sprite.alpha = alpha
  }

  destroy(): void {
    this.destroyed = true
    this.view.destroy({ children: true })
    for (const frames of this.cursors.values())
      for (const frame of frames) void Assets.unload(frame.url)
  }
}

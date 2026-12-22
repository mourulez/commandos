// Draws the marks of the taps that are not a point on the ground (tapMarks.ts, OURS): the game's
// cursor over what the tap acts on, with its hot spot where the tap landed, for as long as what it
// started goes on. In map pixels, as the game draws its cursor at its scale of one, and with its
// frames at the game's pace: the ice axe (CUR_PIOLET, C_PICO.RLE) and the pistol with the stop
// sign (CUR_NPISTOLA, C_NPIPA.RLE) stay still, the hand on the lever (CUR_USAR, C_USAR1.RLE and
// C_USAR2.RLE) pulls it.

import { Assets, Container, Sprite, type Texture } from 'pixi.js'

import ui from '@assets/ui/ui.json'
import { TapMarks, type MarkHolds, type TapCursor } from './tapMarks'

/** A game frame (ms): the frame limiter's (FUN_00647540). A cursor's frame stays a few of them. */
const GAME_FRAME_MS = 50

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
  readonly ready: Promise<void>
  readonly view = new Container({ label: 'tap-mark' })
  readonly marks = new TapMarks()
  /** One sprite per mark, in the order of `marks.marks`; more are made as they are needed. */
  private readonly sprites: Sprite[] = []
  private readonly cursors = new Map<TapCursor, LoadedFrame[]>()
  private destroyed = false

  constructor() {
    const pending: Promise<void>[] = []
    for (const name of Object.keys(ui.cursors) as TapCursor[]) {
      const frames: LoadedFrame[] = ui.cursors[name].frames.map((frame) => ({
        url: cursorUrl(frame.file),
        texture: null,
        hotspot: frame.hotspot,
        ticks: frame.ticks,
      }))
      this.cursors.set(name, frames)
      for (const frame of frames)
        pending.push(
          Assets.load<Texture>(frame.url).then((texture) => {
            if (!this.destroyed) frame.texture = texture
          }),
        )
    }
    this.ready = Promise.all(pending).then(() => {})
  }

  /**
   * Shows the marks as they are at time `now` (ms) and simulation tick `tick`: first those whose
   * actions are over go (`holds`).
   */
  update(now: number, tick: number, holds: MarkHolds): void {
    this.marks.prune(tick, holds)
    const marks = this.marks.marks
    while (this.sprites.length < marks.length) {
      const sprite = new Sprite()
      this.sprites.push(sprite)
      this.view.addChild(sprite)
    }
    this.sprites.forEach((sprite, i) => {
      const mark = marks[i]
      const frames = mark && this.cursors.get(mark.cursor)!
      const frame = mark && frames![cursorFrameAt(frames!, now - mark.since)]!
      // Until its image has loaded the mark waits, hidden.
      sprite.visible = !!frame?.texture
      if (!mark || !frame?.texture) return
      sprite.position.set(Math.round(mark.x), Math.round(mark.y))
      if (sprite.texture !== frame.texture) {
        sprite.texture = frame.texture
        sprite.pivot.set(frame.hotspot[0], frame.hotspot[1])
      }
    })
  }

  destroy(): void {
    this.destroyed = true
    this.marks.clear()
    this.view.destroy({ children: true })
    for (const frames of this.cursors.values())
      for (const frame of frames) void Assets.unload(frame.url)
  }
}

import { describe, expect, it } from 'vitest'

import ui from '@assets/ui/ui.json'

import { cursorFrameAt, TAP_MARK_MS, tapMarkAlpha } from '../tapMarkLayer'

describe('tap mark', () => {
  it('stays whole, then fades out and is over', () => {
    expect(tapMarkAlpha(0)).toBe(1)
    expect(tapMarkAlpha(TAP_MARK_MS - 100)).toBeCloseTo(0.5)
    expect(tapMarkAlpha(TAP_MARK_MS)).toBe(0)
    expect(tapMarkAlpha(-1)).toBe(0)
  })

  it('goes round the hand on the lever at the game pace: each frame 3 game frames of 50 ms', () => {
    const frames = ui.cursors.USAR.frames
    expect(frames.map((f) => f.file)).toEqual(['cursors/C_USAR1.png', 'cursors/C_USAR2.png'])
    const at = (ms: number) => cursorFrameAt(frames, ms)
    expect([0, 149, 150, 299, 300, 450].map(at)).toEqual([0, 0, 1, 1, 0, 1])
  })

  it('keeps a cursor of one frame on it', () => {
    expect(cursorFrameAt(ui.cursors.PIOLET.frames, 0)).toBe(0)
    expect(cursorFrameAt(ui.cursors.PIOLET.frames, 1000)).toBe(0)
  })
})

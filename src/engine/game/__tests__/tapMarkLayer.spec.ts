import { describe, expect, it } from 'vitest'

import ui from '@assets/ui/ui.json'

import { cursorFrameAt } from '../tapMarkLayer'

describe('tap mark layer', () => {
  it('goes round the hand on the lever at the game pace: each frame 3 game frames of 50 ms', () => {
    const frames = ui.cursors.USAR.frames
    expect(frames.map((f) => f.file)).toEqual(['cursors/C_USAR1.png', 'cursors/C_USAR2.png'])
    const at = (ms: number) => cursorFrameAt(frames, ms)
    expect([0, 149, 150, 299, 300, 450].map(at)).toEqual([0, 0, 1, 1, 0, 1])
  })

  it('keeps the ice axe and the pistol with the stop sign still', () => {
    expect(cursorFrameAt(ui.cursors.PIOLET.frames, 0)).toBe(0)
    expect(cursorFrameAt(ui.cursors.PIOLET.frames, 1000)).toBe(0)
    expect(ui.cursors.NPISTOLA.frames.map((f) => [f.file, f.hotspot])).toEqual([
      ['cursors/C_NPIPA.png', [0, 11]],
    ])
    expect(cursorFrameAt(ui.cursors.NPISTOLA.frames, 1000)).toBe(0)
  })
})

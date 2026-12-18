// Animation clock of the original game (docs/motor/ejecutable-gameplay.md, §4).
// A sequence advances by distance walked (`a`, world units per cycle) or by time (`b`, ticks per
// cycle); the frame is `trunc(pos / length · frames)`, wrapped for looping sequences.

import type { AnmFile } from '@/formats/anm'

export interface SequenceInfo {
  name: string
  frames: number
  /** Sprites per frame: 8 or 16 directions (or 1). */
  directions: number
  /** `a`: world units walked over one cycle; 0 if it does not advance with distance. */
  distance: number
  /** `b`: ticks per cycle; 0 if it does not advance with time. */
  duration: number
  loop: boolean
  /** A CHAINSEQUENCE's: the sequences it goes from and on to (ESCALAR_EMPIEZA → ESCALAR_CICLICO). */
  from?: string
  to?: string
}

/** The sequences of an ANM, by name, with only what the simulation needs. */
export function sequenceTable(anm: AnmFile): Record<string, SequenceInfo> {
  const table: Record<string, SequenceInfo> = {}
  for (const s of anm.sequences) {
    // TPNZ3.ANM repeats REPOSO: keep the first, like a lookup by name in the game.
    if (table[s.name]) continue
    table[s.name] = {
      name: s.name,
      frames: s.frames.length,
      directions: s.frames[0]?.length ?? 0,
      distance: s.unknown[0],
      duration: s.unknown[1],
      loop: s.kind === 'loop',
      ...(s.kind === 'chain' && s.from !== undefined ? { from: s.from } : {}),
      ...(s.kind === 'chain' && s.to !== undefined ? { to: s.to } : {}),
    }
  }
  return table
}

/**
 * Frame for a position along a cycle of `length` (FUN_00553570). Looping sequences wrap;
 * the others stay on their last frame.
 */
export function frameAt(position: number, length: number, frames: number, loop: boolean): number {
  if (frames <= 1 || Math.abs(length) <= 0.001) return 0
  let pos = position
  if (loop) {
    pos %= length
    if (pos < 0) pos += length
  }
  return Math.min(frames - 1, Math.max(0, Math.trunc((pos / length) * frames)))
}

/** Whether a non-looping sequence has played to its end (by distance or by time). */
export function finished(seq: SequenceInfo, distancePos: number, timePos: number): boolean {
  if (seq.loop) return false
  if (seq.distance > 0) return distancePos >= seq.distance - 0.001
  if (seq.duration > 0) return timePos >= seq.duration - 0.001
  return true
}

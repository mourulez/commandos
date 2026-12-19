// Which taps the map marks, and until when (OURS). With a mouse the game shows what a click would
// do before it is made (FUN_005e0f10): over a wall the commando climbs, the ice axe (CUR_PIOLET);
// over an element he uses (a vehicle he gets in, a barrel he lifts), a hand pulling a lever
// (CUR_USAR); with the pistol out, where it cannot shoot, the pistol with a stop sign
// (CUR_NPISTOLA). A finger has no cursor, so the tap leaves that cursor where it landed, and it
// stays there for as long as what it started goes on: until the commandos it was for have got in,
// or lifted the barrel, or finished the climb, or until another order calls it off; the pistol's,
// until another shot, or until they are not selected or have put it away. The commandos with a
// mark show no destination marker: the mark says where they go.
//
// Pure: the layer that draws them is tapMarkLayer.ts.

import ui from '@assets/ui/ui.json'

/** The cursors a tap is marked with (`ui.json`'s `cursors`). */
export type TapCursor = keyof typeof ui.cursors

export interface TapMark {
  readonly cursor: TapCursor
  /** Where the tap landed, in map pixels: the cursor's hot spot goes there. */
  readonly x: number
  readonly y: number
  /** When it was made (ms), for the cursor's frames. */
  readonly since: number
  /** The simulation tick it was made in: its orders take effect in the next one. */
  readonly tick: number
  /** What it acts on: the object used (USAR); null for a climb or a shot. */
  readonly target: string | null
  /** The commandos it is for, while their action goes on. */
  readonly units: Set<string>
}

/** Whether `unit`'s action for `mark` goes on. */
export type MarkHolds = (unit: string, mark: TapMark) => boolean

export class TapMarks {
  private list: TapMark[] = []

  get marks(): readonly TapMark[] {
    return this.list
  }

  /** Whether `unit` has a mark: its destination marker does not show. */
  has(unit: string): boolean {
    return this.list.some((m) => m.units.has(unit))
  }

  /**
   * A tap that starts `units`' action on `target`: its mark, at map pixel (`x`, `y`). Their
   * earlier marks are theirs no more.
   */
  add(
    cursor: TapCursor,
    x: number,
    y: number,
    units: readonly string[],
    target: string | null,
    now: number,
    tick: number,
  ): void {
    this.release(units)
    if (units.length === 0) return
    this.list.push({ cursor, x, y, since: now, tick, target, units: new Set(units) })
  }

  /** `units` got another order: their marks are theirs no more, and a mark left with none goes. */
  release(units: readonly string[]): void {
    for (const m of this.list) for (const u of units) m.units.delete(u)
    this.list = this.list.filter((m) => m.units.size > 0)
  }

  /**
   * At simulation tick `tick`: each commando whose action is over leaves its mark, and a mark left
   * with none goes. Not in the tick it was made in: its orders have not taken effect yet.
   */
  prune(tick: number, holds: MarkHolds): void {
    for (const m of this.list) {
      if (tick <= m.tick) continue
      for (const u of m.units) if (!holds(u, m)) m.units.delete(u)
    }
    this.list = this.list.filter((m) => m.units.size > 0)
  }

  clear(): void {
    this.list = []
  }
}

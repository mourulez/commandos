// Which taps the map marks, and until when (OURS). With a mouse the game shows what a click would
// do before it is made (FUN_005e0f10): over a wall the commando climbs, the ice axe (CUR_PIOLET);
// over an element he uses (a vehicle he gets in, a barrel he lifts), a hand pulling a lever
// (CUR_USAR); with a weapon out, its cursor where it can shoot and its cursor of "no" where it
// cannot (the verb's `+0x78` and `+0x7c`, ClassAUDisparar's method 14): the pistol (CUR_PISTOLA)
// and the pistol with a stop sign (CUR_NPISTOLA), the sight (CUR_PTOMIRA) and the sight crossed
// out (CUR_NPTOMIRA). A finger has no cursor, so the tap leaves that cursor where it landed, and
// it stays there for as long as what it started goes on: until the commandos it was for have got
// in, or lifted the barrel, or finished the climb, or until another order calls it off; a weapon's
// "yes", while that shot goes on (`World.firing`); its "no", until another shot, or until they are
// not selected or have put it away. The commandos with a mark show no destination marker: the
// mark says where they go.
//
// Pure: the layer that draws them is tapMarkLayer.ts.

import ui from '@assets/ui/ui.json'
import type { GunVerb } from '@/sim/world'

/** The cursors a tap is marked with (`ui.json`'s `cursors`). */
export type TapCursor = keyof typeof ui.cursors

/**
 * Each weapon's cursors (its verb's `+0x78` and `+0x7c`, FUN_006d36f0): where it can shoot, and
 * where it cannot. The sniper's rifle has none: its lens says it (scope.ts).
 */
export const GUN_CURSORS: Readonly<Partial<Record<GunVerb, { yes: TapCursor; no: TapCursor }>>> = {
  PISTOLA: { yes: 'PISTOLA', no: 'NPISTOLA' },
  METRALLETA: { yes: 'PTOMIRA', no: 'NPTOMIRA' },
  MIRILLA: { yes: 'PTOMIRA', no: 'NPTOMIRA' },
}

/**
 * The marks of a tap with weapons out (OURS): for each shooter, its weapon's "no" where it
 * cannot shoot (`blocked`: out of range or with the line cut, whatever it is doing); its "yes"
 * where it can and the tap is a shot (`ready`: neither cooling down nor in a burst); no mark
 * otherwise. The shooters by cursor.
 */
export function shotMarks(
  shooters: readonly { unit: string; verb: GunVerb }[],
  blocked: (unit: string) => boolean,
  ready: (unit: string) => boolean,
): Map<TapCursor, string[]> {
  const out = new Map<TapCursor, string[]>()
  for (const { unit, verb } of shooters) {
    const cursors = GUN_CURSORS[verb]
    if (!cursors) continue
    const cursor = blocked(unit) ? cursors.no : ready(unit) ? cursors.yes : null
    if (cursor) out.set(cursor, [...(out.get(cursor) ?? []), unit])
  }
  return out
}

/**
 * Whether a weapon's mark still holds for `unit`, which has `verb` out (null: none): its "no"
 * while it is selected; its "yes" while that shot goes on (`firing`) too. Another weapon's
 * cursors no longer hold. Null for a cursor that is not a weapon's.
 */
export function gunMarkHolds(
  cursor: TapCursor,
  verb: GunVerb | null,
  selected: boolean,
  firing: boolean,
): boolean | null {
  const gun = (Object.keys(GUN_CURSORS) as GunVerb[]).find(
    (g) => GUN_CURSORS[g]?.yes === cursor || GUN_CURSORS[g]?.no === cursor,
  )
  if (!gun) return null
  if (verb !== gun || !selected) return false
  return cursor === GUN_CURSORS[gun]?.no || firing
}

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

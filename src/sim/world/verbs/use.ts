// The plain tap on an element (auUsar): what a commando can use, and going to it. What each thing does
// then is its own module's: houses.ts, vehicles/boarding.ts, ladders.ts, touch.ts.

import type { Reach } from './reach'

/** auUsar (ClassAUUsar), started by a plain tap on an element the commando can use. */
export interface UseAction extends Reach {
  /** The object, or the house (`house`). */
  object: string
  /**
   * A vehicle's or a house's: the point it gets in from (MSGA_POS_SUBIDA: FUN_00538de0, a house's
   * `.XYZENTRADA`), which it walks to instead of the element. Null for the others.
   */
  board: [number, number] | null
  /**
   * Into a house (`stepHouse`): `state` 2 walks to its door, 3 waits for it (acUsaHab's state 3,
   * `ticks` its count `+0x64`).
   */
  house?: boolean
  /**
   * To a ladder (`stepLadderUse`): `board` is the point of its side that MSGA_ESCALA_GET_PUNTOS
   * gives (FUN_00432720, `ladderApproach`), which it walks to.
   */
  ladder?: boolean
}

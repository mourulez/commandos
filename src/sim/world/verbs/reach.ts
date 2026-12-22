// How the hand and auUsar get to an element and turn to it.

/**
 * How an action of the commando gets to an element and faces it before acting on it: the hand's
 * (ClassAUCoger `+0x160`, `+0x178`, `+0x174`, `+0x170`) and auUsar's (FUN_00432c60), which go the
 * same way. The state is 2 while walking and 5 while turning.
 */
export interface Reach {
  state: number
  object: string | null
  /** A body instead of an object (the hand's `+0x17c`). */
  unit: string | null
  ticks: number
  angle: number
}

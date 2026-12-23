// The score of a mission (docs/motor/mision.md §6.2). Pure: what the player is shown is worked out
// from what the mission counted (`MissionScore`).

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

/** The energy lost that leaves a commando's share of the damage's stars at none. */
const COMMANDO_ENERGY = 200

/** What is counted for each class (`bicho+0x22c`, FUN_00467860). */
export interface MissionTally {
  soldiers: number
  vehicles: number
  buildings: number
}

/** What a mission has counted when it ends, or when it gives a warning (§6.1). */
export interface MissionScore {
  /** Ticks played (`+0x968`). */
  ticks: number
  /** `PAR_TICKS` (`+0x960`). */
  parTicks: number
  /** The energy the allies have lost: each impact's whole damage (`+0xbb8`). */
  lost: number
  /** How many commandos there were at the start. */
  commandos: number
  /** Shown, but they do not count for the stars. */
  destroyed: MissionTally
  /** How many of each there were at the start. */
  total: MissionTally
}

/** The stars for the damage, 0 to 3 (FUN_005c05b0, FUN_005c0780). */
export function damageStars({ lost, commandos }: Pick<MissionScore, 'lost' | 'commandos'>): number {
  const share = clamp(lost / (COMMANDO_ENERGY * commandos), 0, 1)
  return 3 - clamp(Math.floor(4 * share), 0, 3)
}

/** The stars for the time, 0 to 3 (FUN_005c0650, FUN_005c0750). */
export function timeStars({ ticks, parTicks }: Pick<MissionScore, 'ticks' | 'parTicks'>): number {
  return clamp(3 - Math.floor(ticks / parTicks - 0.5), 0, 3)
}

/** The mission's merits, 0 to 3 (FUN_005c07c0): what it adds to the campaign's when it is won. */
export function merits(score: MissionScore): number {
  return Math.floor((damageStars(score) + timeStars(score)) / 2)
}

/** The rank the campaign's merits give, 0 to 10 (FUN_005c0880). */
export function rankOf(total: number): number {
  return Math.min(10, Math.floor(total / 6))
}

/** How far it is on the way to the next rank, 0 to 5 (FUN_005c08b0). */
export function rankProgress(total: number): number {
  return Math.min(5, total - 6 * rankOf(total))
}

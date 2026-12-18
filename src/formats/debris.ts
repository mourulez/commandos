// The ANMs of the pieces a house throws when it starts burning, by the ids of its VOL polygons'
// EXTRAINFO (FUN_00628540, the table at `0x772bc8`). Pure: the sim and `tools/` use it.
// docs/motor/explosiones.md, "Los escombros".

/**
 * The ANMs of the debris, by the ids of a VOL polygon's EXTRAINFO (FUN_00628540, the table at
 * `0x772bc8`): 0 and the ids from 35 on are none.
 */
export const DEBRIS_ANIMS: readonly (string | null)[] = [
  null,
  'TEJAGRIS',
  'TEJAROJA',
  'HIERRAZU',
  'ANTENA',
  'HIERAMAR',
  'ALAMBRE',
  'HIEROXID',
  'CEMTOSCU',
  'CEMENTO',
  'ADOBCLAR',
  'ADOBOSCU',
  'CONGLOME',
  'LADRILLO',
  'LADRGRIS',
  'LADRAMAR',
  'MADERA',
  'MADEGRIS',
  'MADEOSCU',
  'HIERAZUL',
  'CHAPA',
  'CHAPAMAR',
  'CHAPBLAN',
  'CHAPOXID',
  'CHAPROJA',
  'CHAPVERD',
  'CHAPMARR',
  'CHAPGRIS',
  'ROCAS',
  'BISMROT1',
  'BISMROT2',
  'BISMROT3',
  'BISMROT4',
  'BISMROT5',
  'BISMROT6',
]

/** The ANM of an EXTRAINFO id (a byte, FUN_00500df0), or null. */
export function debrisAnim(id: number): string | null {
  return DEBRIS_ANIMS[id & 0xff] ?? null
}

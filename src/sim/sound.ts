// The sounds the simulation keeps on its bodies, as the game's sound objects (FUN_005d8b20): a
// code of the effects' table (0x770c00) and a volume, set by whoever owns the sound. The engine
// plays each in a loop where its body is and fades it with the distance. Pure.

/** A sound on a body: its code in the effects' table (`objeto+0x18`) and its volume (`+0`). */
export interface AttachedSound {
  effect: string
  volume: number
}

/** ClassAuBucear's sound, which loops on the diver (BUZO.WAV; its constructor, FUN_004228d0, 0.75). */
export const DIVE_SOUND: AttachedSound = { effect: 'BUCE', volume: 0.75 }

/**
 * ClassAcSegnuelo's sound while the decoy is on (SEGNUELO.WAV; its constructor, FUN_00528570,
 * 0.75).
 */
export const DECOY_SOUND: AttachedSound = { effect: 'DCOY', volume: 0.75 }

/**
 * The barrel's sounds (AuCogeBarril, FUN_005d7290 with 0.75): RABC (ESFUERZO.WAV, "aliado: coge
 * barril") when it is lifted, RABS (BARRIL.WAV, "aliado: suelta barril") when it is put down.
 * Played once, with no place (FUN_005d6e70): the distance does not change them.
 */
export const BARREL_LIFT_SOUND: AttachedSound = { effect: 'RABC', volume: 0.75 }
export const BARREL_PUT_SOUND: AttachedSound = { effect: 'RABS', volume: 0.75 }

// The game's sound effects that the port plays, and how a sound attached to something follows its
// distance to the listener. Pure. See docs/motor/voces.md (efectos).

/**
 * The effects, by their code in the game's table (0x770c00: `{code, WAV, description}`), with the
 * WAV of `DATOS/RECURSOS/SONIDO/WAVE/` they play and the volume they are created with.
 */
export const EFFECTS: Readonly<Record<string, { file: string; volume: number }>> = {
  /** "intfaz: buzo buceando": ClassAuBucear's sound (its constructor, FUN_004228d0, 0.75). */
  BUCE: { file: 'BUZO', volume: 0.75 },
  /**
   * "máquina: sonido del señuelo": ClassAcSegnuelo's, while the decoy is on (its constructor,
   * FUN_00528570, 0.75).
   */
  DCOY: { file: 'SEGNUELO', volume: 0.75 },
}

/** Farther than this from the listener, an attached sound is not heard (FUN_005d7ca0). */
export const HEARING_DISTANCE = 800

/**
 * FUN_005d7ca0, every frame for each attached sound (FUN_005d7dd0): `d` the distance from the
 * listener to the sound and `dx` its offset across; the volume falls linearly to 0 at 800 and the
 * pan is `dx / 800` (−1 left, 1 right).
 */
export function attachedLevel(
  volume: number,
  dx: number,
  dy: number,
): { volume: number; pan: number } {
  const d = Math.hypot(dx, dy)
  if (d >= HEARING_DISTANCE) return { volume: 0, pan: 0 }
  return { volume: volume * (1 - d / HEARING_DISTANCE), pan: dx / HEARING_DISTANCE }
}

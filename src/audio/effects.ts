// The game's sound effects that the port plays, and how a sound attached to something follows its
// distance to the listener. Pure. See docs/motor/voces.md (efectos).

/**
 * The effects the port plays, by their code in the game's table (0x770c00: `{code, WAV,
 * description}`), with the WAV of `DATOS/RECURSOS/SONIDO/WAVE/` they play. The volume is the
 * sound object's, which its owner sets (the simulation's `AttachedSound`). Attached in a loop, or
 * once (the barrel's, with no place; the explosion's, the trap's, the knife's and the shots', at a
 * place).
 */
export const EFFECTS: Readonly<Record<string, { file: string }>> = {
  /** "intfaz: buzo buceando": ClassAuBucear's sound. */
  BUCE: { file: 'BUZO' },
  /** "máquina: sonido del señuelo": ClassAcSegnuelo's, while the decoy is on. */
  DCOY: { file: 'SEGNUELO' },
  /**
   * "vehicu: camión en marcha": the `.WAV` of the vehicles' motors (the patrol boat's, the
   * truck's, the car's), while they move (MotorVehiculo method 38).
   */
  CAMN: { file: 'CAMION' },
  /** "aliado: coge barril": AuCogeBarril's, once, when the barrel is up (FUN_005d6e70). */
  RABC: { file: 'ESFUERZO' },
  /** "aliado: suelta barril": AuCogeBarril's, once, when the barrel is put down. */
  RABS: { file: 'BARRIL' },
  /** "máquina: tic-tac bomba": ClassAcBomba's, in a loop on the bomb while it counts. */
  TKTK: { file: 'TICTAC' },
  /** "explosión normal": once, where a bomb explodes (FUN_004e5480). */
  XPLO: { file: 'EXPLOSI' },
  /** "clak interruptor": once, where a trap springs (FUN_004f35d0). */
  SWCH: { file: 'SWITCH' },
  /** "alemán: acuchillado": once, where a character dies of a knife (FUN_00513210, type 7). */
  CUCH: { file: 'CUCHI' },
  /** "alemán: herido": once, where a character that is not a commando is hurt and lives. */
  HERI: { file: 'HERIDO' },
  /** "arma: disparo pistola": once, where the pistol is fired (FUN_005d18b0 → FUN_005d8520). */
  PIPA: { file: 'PISTOLA' },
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

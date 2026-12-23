// The game's sound effects that the port plays, and how a sound attached to something follows its
// distance to the listener. Pure. See docs/motor/voces.md (efectos).

/**
 * The effects the port plays, by their code in the game's table (0x770c00: `{code, WAV,
 * description}`), with the WAV of `DATOS/RECURSOS/SONIDO/WAVE/` they play. The volume is the
 * sound object's, which its owner sets (the simulation's `AttachedSound`). Attached in a loop, or
 * once (the barrel's, with no place; the explosion's, the trap's, the knife's, the shots' and the
 * soldiers' voices, at a place). The siren's loops with no place.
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
  /** "aliado: remada balsa en agua": the raft's `.WAV` (MotorBalsa method 38), while it is rowed. */
  REMA: { file: 'REMADA' },
  /** "aliado: coge barril": AuCogeBarril's, once, when the barrel is up (FUN_005d6e70). */
  RABC: { file: 'ESFUERZO' },
  /** "aliado: suelta barril": AuCogeBarril's, once, when the barrel is put down. */
  RABS: { file: 'BARRIL' },
  /** "máquina: tic-tac bomba": ClassAcBomba's, in a loop on the bomb while it counts. */
  TKTK: { file: 'TICTAC' },
  /** "explosión normal": once, where a bomb or a barrel explodes (FUN_004e5480, FUN_004e42f0). */
  XPLO: { file: 'EXPLOSI' },
  /**
   * "explosión casa pequeña", "mediana", "grande": once, where a house starts burning, by the
   * radius of its volume (ClassAcExplotaCasa's `.SONFIS` by default, FUN_00503b40).
   */
  XCA0: { file: 'OLEAJE' },
  XCA1: { file: 'DERRUMBE' },
  XCA2: { file: 'MEGAEXPL' },
  /** "ambien: fuego ardiendo": in a loop while a house burns (AnimLlamaradasTiles). */
  YAMA: { file: 'LLAMAS' },
  /** "clak interruptor": once, where a trap springs (FUN_004f35d0). */
  SWCH: { file: 'SWITCH' },
  /** "alemán: acuchillado": once, where a character dies of a knife (FUN_00513210, type 7). */
  CUCH: { file: 'CUCHI' },
  /** "alemán: herido": once, where a character that is not a commando is hurt and lives. */
  HERI: { file: 'HERIDO' },
  /** "arma: disparo pistola": once, where the pistol is fired (FUN_005d18b0 → FUN_005d8520). */
  PIPA: { file: 'PISTOLA' },
  /** "arma: disparo fusil": once, where a soldier fires its rifle (FUN_005d24b0). */
  FUSL: { file: 'FUSIL' },
  /** "metralleta de mano": once a burst of a soldier's submachine gun (FUN_004fd270). */
  MET0: { file: 'METRALL0' },
  /**
   * "metralleta pesada": the machine-gun nest's, in a loop while it fires its burst
   * (FUN_00514e80, ClassAcNidoMetralleta).
   */
  MET1: { file: 'AMETRALL' },
  /**
   * "metralleta lancha": the patrol boat's turret's (`acTorreta .SONIDOMETRALLETA LANCHA`, FUN_005343b0),
   * in a loop while it fires its burst.
   */
  METL: { file: 'METRLANC' },
  /** A German's "¡alto!": a soldier that sees a commando (FUN_004d9ca0). */
  ALTO: { file: 'ALTO' },
  /** The same voice, of a patrol's corporal that sends his men to attack (FUN_0054c720). */
  ATAK: { file: 'ALTO' },
  /** Loading the rifle: a soldier that takes aim, calm (state 7 of its brain). */
  CAFU: { file: 'CARGAFUSI' },
  /** "¿quién va?": a soldier that lost its enemy, after firing at the ground (FUN_004d9e40). */
  QIEN: { file: 'QUIENVA' },
  /** "¡un muerto!": a soldier that sees a body (FUN_004d9e70). */
  VMUE: { file: 'MUERTO' },
  /** "¡alarma!": a soldier that has looked round a body (FUN_004d9e00). */
  ALRM: { file: 'VOZALARM' },
  /** "máquina: sirena campamento": the general alarm's, in a loop while it lasts (FUN_00465470). */
  SIRN: { file: 'SIRENA01' },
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

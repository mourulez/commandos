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

/**
 * ClassAcBomba's sound, made by its constructor (FUN_004e49e0): TKTK (TICTAC.WAV, "máquina:
 * tic-tac bomba"), which loops on the bomb while it counts (FUN_005d7300, FUN_005d8570(1)).
 * INFERRED: at 0.75, as the other sounds attached to an object.
 */
export const TICKTOCK_SOUND: AttachedSound = { effect: 'TKTK', volume: 0.75 }

/** The explosion (FUN_004e5480 → FUN_005da680): XPLO (EXPLOSI.WAV, "explosión normal"), 0.75. */
export const EXPLOSION_SOUND: AttachedSound = { effect: 'XPLO', volume: 0.75 }

/** The trap springing (FUN_004f35d0 → FUN_005d8520): SWCH (SWITCH.WAV, "clak interruptor"), 0.75. */
export const TRAP_SOUND: AttachedSound = { effect: 'SWCH', volume: 0.75 }

/**
 * A sound played once (World.takeSounds): with no place (FUN_005d6e70, the barrel's), or at a
 * place of the world (`at`, FUN_005d8520, FUN_005da680), where the distance to the listener fades
 * it as it does the attached ones.
 */
export interface PlayedSound extends AttachedSound {
  at?: readonly [number, number]
}

/**
 * A character killed by a knife (ClassAcMuerte's damage, FUN_00513210, with an impact of type 7):
 * CUCH (CUCHI.WAV, "alemán: acuchillado") at its place (FUN_0040d535), 0.75.
 */
export const KNIFE_SOUND: AttachedSound = { effect: 'CUCH', volume: 0.75 }

/**
 * A character that is not a commando hurt and still alive (FUN_00513210): HERI (HERIDO.WAV,
 * "alemán: herido"). INFERRED: at its place and at 0.75, as the knife's.
 */
export const WOUND_SOUND: AttachedSound = { effect: 'HERI', volume: 0.75 }

/**
 * The pistol's shot (FUN_005d18b0 → FUN_005d8520, at 0.75 from `0x6dc8b8`): PIPA (PISTOLA.WAV,
 * "arma: disparo pistola") at the shooter's shot point.
 */
export const PISTOL_SOUND: AttachedSound = { effect: 'PIPA', volume: 0.75 }

/**
 * The sniper's rifle (FUN_005d3070, FUN_005d3280 → FUN_005d18b0): MIRI (FRANCO.WAV, "arma: disparo
 * fusil silencioso") at his shot point, 0.75.
 */
export const SCOPE_SOUND: AttachedSound = { effect: 'MIRI', volume: 0.75 }

/**
 * A soldier's rifle shot (FUN_005d24b0 → FUN_005d18b0): FUSL (FUSIL.WAV, "arma: disparo fusil")
 * at its shot point, 0.75.
 */
export const RIFLE_SOUND: AttachedSound = { effect: 'FUSL', volume: 0.75 }

/**
 * A soldier's submachine gun (FUN_004fd270, type 3): MET0 (METRALL0.WAV) once a burst, at its
 * place, 0.75.
 */
export const SMG_SOUND: AttachedSound = { effect: 'MET0', volume: 0.75 }

/**
 * The siren (`#SIRN`, FUN_005d8b20: only a sound, that no ear hears): SIRN (SIRENA01.WAV, "máquina:
 * sirena campamento"), with no place, at the volume the mission gives it (`Siren.volume`).
 */
export const SIREN_SOUND = 'SIRN'

/**
 * ClassAcNidoMetralleta's sound while it fires (AMETRALL.WAV, the heavy machine gun; its
 * constructor, FUN_00514a80, `MET1`). INFERRED: at 0.75, as the other attached ones.
 */
export const NEST_SOUND: AttachedSound = { effect: 'MET1', volume: 0.75 }

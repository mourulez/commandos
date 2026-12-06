// Timing and movement constants of the original game, from Commandos.exe.
// Each value cites where it comes from; see docs/motor/ejecutable-gameplay.md.

/**
 * Simulation ticks per second. The game runs one tick per frame and makes every frame last at
 * least 50 ms (frame limiter FUN_00647540, constant 0.05 at 0x6e1a40): 20 ticks/s at most.
 */
export const TICKS_PER_SECOND = 20
export const TICK_MS = 1000 / TICKS_PER_SECOND

/** Walking speed, world units per tick (float at 0x6dc054, set by FUN_0041cf70). */
export const WALK_SPEED = 2.5

/**
 * Crawling speed, world units per tick. INFERRED: crouching only clears the run flag
 * (FUN_0041e7d0), and nothing else changes the speed, so it is the walking one.
 */
export const CRAWL_SPEED = WALK_SPEED

/** Running speed of a character not in the table below (0x6de5f0). */
export const DEFAULT_RUN_SPEED = 5

/** Running speed per character (table at 0x76bd70, keyed by the ANM name), units per tick. */
export const RUN_SPEEDS: Readonly<Record<string, number>> = {
  COMANDO: 6,
  FRANCOT: 5,
  LANCHERO: 5,
  ARTIFIC: 5,
  CONDUC: 6,
  ESPIA: 5,
  PILOTO: 5,
  PRESO: 5,
}

/** Speed factor in shallow and deep water, sector types 1 and 3 (FUN_00442a60). */
export const WATER_SPEED_FACTOR = 0.5

/**
 * Most a character turns in one tick, degrees: SimPeaton method 16 (0x460b70) clamps the step's
 * turn to ±`sim+0xc4`, which its constructor (FUN_00461070) sets to the float 45 at 0x6dd658.
 */
export const MAX_TURN_PER_TICK = 45

/**
 * Over the last ticks the motor splits what is left into equal steps instead of overshooting:
 * when `d² < (ARRIVAL_TICKS·v)²` it moves `d / ⌈d / v⌉` (FUN_00442a60, `d² < 16·v²`).
 */
export const ARRIVAL_TICKS = 4

/** An order closer than this to the unit is already done (FUN_0048d1c0, `d² < 4`). */
export const ARRIVED_DISTANCE = 2

/**
 * The soldiers' motor (MotorAndante) has reached the point of an MSGO_MOTOR_GOTO once it is nearer
 * than this: FUN_00449ed0, state 3, `d² < 4` (the float at 0x6de414), checked before the step. It
 * then reports MSGA_MOTOR_PUNTOALCANZADO and stops.
 */
export const GOTO_REACH = 2

/**
 * A character's collision cylinder when the MIS gives none: `.VOLCOLISION [ CILINDRO [ .R 10
 * .H 40 ] ]`, what the commando carries (docs/formatos/entidades.md).
 */
export const UNIT_RADIUS = 10
export const UNIT_HEIGHT = 40

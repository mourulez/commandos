// A vehicle's turret (ClassAcTorreta, vtable 0x6ef89c; docs/motor/vehiculos.md «La torreta»): a
// gun drawn over the vehicle with its own graphic (`.TORRETA [ .ANIM … .POSICION … ]`) and its own
// facing. MSGA_TORRETA_APUNTA tells it a point; it turns there 5° a tick and lets out a burst
// (burst.ts), then reloads. The patrol boat's (`acTorreta`, TLANC) is the one the port has. Pure:
// the world arms the burst and fires its bullets.

import type { Burst } from './burst'
import type { Vec3 } from './shot'

/**
 * `+0x7c`: 0 at rest, 1 turning, 2 told where to aim (it works out the turn), 3 it has fired (back
 * to rest on the next tick), 4 the burst under way.
 */
export const TURRET_STATE = { rest: 0, turning: 1, aiming: 2, fired: 3, burst: 4 } as const

/** Its graphic's sequences (TLANC.ANM): at rest, and firing the machine gun. */
export const TURRET_SEQ = { rest: 'REPOSO', fire: 'METRALLETA', near: 'CERCANIA' } as const

/** Degrees it turns a tick (the doubles 5.0 at `0x6dcc38`, the floats ±5 at `0x6de5f0`, `0x6e0d50`). */
export const TURRET_TURN = 5

/** Farther than this, the burst's point is brought in along the line (FUN_005351e0). */
export const TURRET_REACH = 1000

/** What its reader leaves when a key is missing (FUN_005343b0 and the constructor FUN_00534160). */
export const TURRET_DEFAULTS = {
  /** `.LIMITEIZ` (`+0x9c`) and `.LIMITEDE` (`+0xa0`): the arc it may face, swapped if crossed. */
  left: 360,
  right: 0,
  /** `.TIPODISPARO` (`+0x4c`): METRALLETA (0) or CANON (1). */
  cannon: false,
  /** `.RANGOSEGURIDAD` (`+0x40`): the distance it takes at least. */
  safety: 0,
  /** `.ALCANCEMINIMO` (`+0xa4`): nearer than this, the cannon fires its CERCANIA burst. */
  minRange: 100,
  /** `.ARCO` (`+0x30`): the burst's spread, degrees. */
  arc: 15,
  /** `.RAFAGA` (`+0x44`): the burst's bullets (10 → 9, `armBurst`). */
  rounds: 10,
  /** `.RECARGA` (`+0x50`): ticks between bursts (the cannon's, half). */
  reload: 20,
  /** `.SONIDOMETRALLETA` (FUN_005cf7d0): the burst's sound, MET0 by default. */
  sound: 'MET0',
} as const

export interface TurretParams {
  /** `.TORRETA .ANIM`: its graphic. */
  anim: string
  /** `.POSICION`: where it is drawn from the vehicle's point. */
  position: Vec3
  left: number
  right: number
  cannon: boolean
  safety: number
  minRange: number
  arc: number
  rounds: number
  reload: number
  sound: string
}

export interface TurretState extends TurretParams {
  state: number
  /** `+0x28`: where it faces, degrees. */
  angle: number
  /** `+0x2c`: where it is turning to. */
  target: number
  /** `+0x34`: the turn left, in steps (taken as an integer, FUN_006519c0). */
  steps: number
  /** `+0x38`: what it turns a tick, ±TURRET_TURN. */
  step: number
  /** `+0x3c`: where it faces from the vehicle's facing, kept while it rests. */
  rel: number
  /** `+0x80..+0x88`: the point it was told. */
  aim: Vec3
  /** `+0x58`: ticks to the next burst. */
  reloadCount: number
  /** `+0x98`: the arc was given crossed (LIMITEIZ < LIMITEDE). */
  readonly crossed: boolean
  /** Its graphic's sequence. */
  sequence: string
  /** Its burst (`+0xa8`, burst.ts), armed by the world (`TurretHost.fire`); null: none under way. */
  burst: Burst | null
}

/** What the turret asks of the world. */
export interface TurretHost {
  /** The vehicle's point (`bicho+8..+0x10`) and where it faces (FUN_00616ee0). */
  readonly x: number
  readonly y: number
  readonly z: number
  readonly angle: number
  /** Arms its burst at the point (FUN_005cfdf0(point, ARCO, RAFAGA, 0)): its sound starts. */
  fire(point: Vec3, arc: number, rounds: number): void
  /** One tick of the burst (FUN_005d4100): false once it is over (its sound stops). */
  burstTick(): boolean
}

/** Into [0, 360), as the game's FUN_004e5750. */
const normalize = (deg: number) => ((deg % 360) + 360) % 360

/**
 * The constructor (FUN_00534160) and the reader: facing as the vehicle, at rest, loaded. A crossed
 * arc is swapped and remembered (`+0x98`).
 */
export function createTurret(params: TurretParams, angle: number): TurretState {
  const crossed = params.left < params.right
  return {
    ...params,
    left: crossed ? params.right : params.left,
    right: crossed ? params.left : params.right,
    crossed,
    state: TURRET_STATE.rest,
    angle,
    target: 0,
    steps: 0,
    step: 0,
    rel: 0,
    aim: [0, 0, 0],
    reloadCount: 0,
    sequence: TURRET_SEQ.rest,
    burst: null,
  }
}

/** MSGA_TORRETA_APUNTA(point) (FUN_00534ce0): only at rest, it is told where to aim. */
export function turretAim(t: TurretState, point: Vec3): void {
  if (t.state !== TURRET_STATE.rest) return
  t.state = TURRET_STATE.aiming
  t.aim = [point[0], point[1], point[2]]
}

/** Firing: a burst under way. */
export const turretFiring = (t: TurretState) => t.state === TURRET_STATE.burst

/**
 * State 2 (FUN_00534f10): the direction to the point (FUN_0041efc0, [0, 360)) and the turn to it,
 * the short way round when its arc is the whole circle; outside its arc (or inside a crossed one)
 * it stays at rest. If the turn would not land on the point (the angle less the turn, normalized,
 * taken as an integer), it goes a whole `.LIMITEIZ` the other way. Then it turns 5° a tick,
 * |turn| / 5 steps (state 1).
 */
function aimTurn(t: TurretState, host: TurretHost): void {
  const target = normalize((Math.atan2(t.aim[1] - host.y, t.aim[0] - host.x) * 180) / Math.PI)
  t.state = TURRET_STATE.rest
  t.target = target
  let turn = t.angle - target
  if (Math.abs(t.left - t.right) === 360 && Math.abs(turn) > 180)
    turn = turn > 0 ? turn - t.left : turn + t.left
  const inside = t.right <= target && target <= t.left
  if (inside === t.crossed) return
  if (Math.trunc(normalize(t.angle - turn)) !== Math.trunc(target)) {
    // The two branches test the sign the other way round (`jnp` / `jp` at 0x535039, 0x53508d).
    const down = t.crossed ? turn <= 0 : turn > 0
    turn = down ? turn - t.left : t.left + turn
  }
  t.steps = turn / TURRET_TURN
  t.state = TURRET_STATE.turning
  if (t.steps <= 0) {
    t.step = TURRET_TURN
    t.steps = -t.steps
  } else t.step = -TURRET_TURN
}

/**
 * FUN_005351e0: loaded, the burst at the point (brought in to TURRET_REACH from the vehicle's
 * point if it is farther), state 4, its sequence, and the reload (`.RECARGA`; the cannon's, half).
 * Still loading, nothing: state 3 goes back to rest.
 */
function fire(t: TurretState, sequence: string, host: TurretHost): void {
  if (t.reloadCount !== 0) return
  let point: Vec3 = t.aim
  const dx = point[0] - host.x
  const dy = point[1] - host.y
  const dz = point[2] - host.z
  const d = Math.hypot(dx, dy, dz)
  if (d > TURRET_REACH) {
    const k = TURRET_REACH / d
    point = [host.x + dx * k, host.y + dy * k, host.z + dz * k]
  }
  host.fire(point, t.arc, t.rounds)
  t.state = TURRET_STATE.burst
  t.reloadCount = t.cannon ? Math.trunc(t.reload / 2) : t.reload
  t.sequence = sequence
}

/**
 * State 1 (FUN_005353b0): 5° a tick while steps are left; then it faces the point (state 3) and
 * fires, at the point's distance in the plane (at least `.RANGOSEGURIDAD`): the machine gun its
 * burst (METRALLETA); the cannon its CERCANIA burst near, and its shell beyond `.ALCANCEMINIMO`
 * (FUN_00533f80, not modelled). It keeps where it faces from the vehicle's facing.
 */
function turnTick(t: TurretState, host: TurretHost): void {
  if (Math.trunc(t.steps) !== 0) {
    t.angle += t.step
    t.steps -= 1
    return
  }
  t.angle = t.target
  t.state = TURRET_STATE.fired
  const distance = Math.max(Math.hypot(t.aim[0] - host.x, t.aim[1] - host.y), t.safety)
  if (!t.cannon) fire(t, TURRET_SEQ.fire, host)
  else if (distance <= t.minRange) fire(t, TURRET_SEQ.near, host)
  t.rel = t.angle - host.angle
}

/**
 * One tick (FUN_005354f0): the reload goes down; it faces again within [0, 360) and, at rest, as
 * the vehicle plus where it faced from it (FUN_00535180); then by its state: at rest REPOSO;
 * turning; working out the turn; back to rest after firing; the burst's bullet, and REPOSO once it
 * is over (FUN_00533f30).
 */
export function stepTurret(t: TurretState, host: TurretHost): void {
  if (t.reloadCount !== 0) t.reloadCount--
  t.angle = normalize(t.angle)
  if (t.state === TURRET_STATE.rest) t.angle = t.rel + host.angle
  switch (t.state) {
    case TURRET_STATE.rest:
      t.sequence = TURRET_SEQ.rest
      break
    case TURRET_STATE.turning:
      turnTick(t, host)
      break
    case TURRET_STATE.aiming:
      aimTurn(t, host)
      break
    case TURRET_STATE.fired:
      t.state = TURRET_STATE.rest
      break
    case TURRET_STATE.burst:
      if (!host.burstTick()) {
        t.state = TURRET_STATE.rest
        t.sequence = TURRET_SEQ.rest
      }
      break
  }
}

/** Where it faces now, within [0, 360) (what its graphic is drawn with, `+0x170`). */
export const turretFacing = (t: TurretState) => normalize(t.angle)

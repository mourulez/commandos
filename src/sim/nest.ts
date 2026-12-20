// The machine-gun nest (ClassAcNidoMetralleta, vtable 0x6edeec; docs/motor/nido.md): a fixed gun
// with a one-seat habitáculo. Whoever sits in it aims it (MSGA_APUNTAR, MSGA_DISPARAR, the
// driver's taps: MSGA_TORRETA_APUNTA); it turns to the point and fires a burst of bullets, one a
// tick, then reloads. Pure: the world turns it, fires its bullets and plays its flashes.

import type { Vec3 } from './shot'

/** `+0x94`: 0 still, 1 turning to fire, 2 firing, 3 the burst's last bullets. */
export const NEST_STATE = { still: 0, turning: 1, firing: 2, ending: 3 } as const

/** The nest's sequences (METRALLA.ANM, ClassAcNidoMetralleta `+0x44` and `+0x64`). */
export const NEST_SEQ = { fire: 'DISPARA', still: 'NODISPARA', bunker: 'DISPBUNKER' } as const

/**
 * The flashes it plays on its graph (FUN_00581d90, DISPARO.ANM): RAFAGANIDO when the burst starts
 * (FUN_00514e80(2)) and DISPARONIDO for its last two bullets (FUN_00515240).
 */
export const NEST_FLASH = { burst: 'RAFAGANIDO', tail: 'DISPARONIDO' } as const

/** What its reader leaves when a key is missing (FUN_00513d40 and the constructor FUN_00514a80). */
export const NEST_DEFAULTS = {
  /** `.CARISMA`: NIDOMET.MAC gives 100. */
  charisma: 100,
  /** `.TIEMPO_RECARGA` (`+0x28`): ticks between bursts. */
  reload: 10,
  /** `.TAMANO_RAFAGA` (`+0x2c`, at least 1): bullets in a burst. */
  burst: 10,
  /** `.AUTOMATICO` (`+0x38`): nobody gets into it. */
  automatic: false,
  /** `.RADIO_DE_ACCION` (`+0x3c`): how far an allied gunner's bullets go. */
  range: 600,
  /** `.GIRO` (`+0x34`): how far it turns to each side of where it started. */
  turn: 180,
  /** `.BUNKER` (`+0x40`): it fires from a bunker (DISPBUNKER, GIRO 90); drawn only firing. */
  bunker: false,
} as const

export interface NestParams {
  /** Its `.CARISMA` (`+0x20`): what it turns its motor with. */
  charisma: number
  reload: number
  burst: number
  automatic: boolean
  range: number
  turn: number
  bunker: boolean
}

export interface NestState extends NestParams {
  state: number
  /** `+0x98`: ticks to the next burst. */
  reloadCount: number
  /** `+0x9c`: bullets left in the burst. */
  burstCount: number
  /** `+0x90`: where it faced at the start, the middle of its `.GIRO`. */
  readonly rest: number
  /** `+0x84..+0x8c`: where it aims (100 ahead at the start). */
  aim: Vec3
}

export function createNest(
  params: NestParams,
  at: { x: number; y: number; z: number; angle: number },
): NestState {
  const a = (at.angle * Math.PI) / 180
  return {
    ...params,
    state: NEST_STATE.still,
    reloadCount: params.reload,
    burstCount: 0,
    rest: at.angle,
    aim: [at.x + Math.cos(a) * 100, at.y + Math.sin(a) * 100, at.z],
  }
}

/** Firing: a burst under way (states 2 and 3). */
export const nestFiring = (n: NestState) =>
  n.state === NEST_STATE.firing || n.state === NEST_STATE.ending

/**
 * The burst's lead (MSGA_APUNTAR, FUN_00514320): the point plus the element's step in a tick
 * times `(TAMANO_RAFAGA + 1) / 2 + 2` (integer division), where it will be halfway through.
 */
function lead(n: NestState, point: Vec3, step: Vec3 | null): Vec3 {
  if (!step) return point
  const k = Math.trunc((n.burst + 1) / 2) + 2
  return [point[0] + step[0] * k, point[1] + step[1] * k, point[2] + step[2] * k]
}

/** MSGA_APUNTAR(point, step): unless it is firing, it aims there, ahead of the element. */
export function nestAim(n: NestState, point: Vec3, step: Vec3 | null): void {
  if (nestFiring(n)) return
  n.aim = lead(n, point, step)
}

/**
 * MSGA_DISPARAR (the gunner's, with no point) and MSGA_TORRETA_APUNTA (the driver's tap: the
 * point, or the element's place, with no step): unless it is firing, it aims there if it is given
 * a point and turns to fire (state 1).
 */
export function nestFire(n: NestState, point: Vec3 | null = null, step: Vec3 | null = null): void {
  if (nestFiring(n)) return
  if (point) n.aim = lead(n, point, step)
  n.state = NEST_STATE.turning
}

/** What the nest asks of the world. */
export interface NestHost {
  /** Where it is (`bicho+8..+0x10`) and where it faces (FUN_00616ee0). */
  readonly x: number
  readonly y: number
  readonly z: number
  readonly angle: number
  /** Its gunner is a commando (MSGA_PREGUNTA_BANDO answers 2, FUN_0040893b). */
  readonly allied: boolean
  /** MSGO_MOTOR_SETANG(angle) to its motor (`MotorObjeto .FIJO`). */
  turn(angle: number): void
  /** Its sequence (`+0xc8`, priority 6). */
  sequence(name: string): void
  /** A flash on its graph (FUN_00581d90). */
  flash(name: string): void
  /** Its sound on or off (`+0xac`, FUN_005d9840). */
  sound(on: boolean): void
  /** One bullet to `to` (FUN_005d3c70 for an allied gunner, FUN_005d2850 otherwise). */
  bullet(to: Vec3): void
}

/** Degrees from (x, y) to the point, in (−180, 180]. */
function angleTo(host: NestHost, p: Vec3): number {
  return (Math.atan2(p[1] - host.y, p[0] - host.x) * 180) / Math.PI
}

/** −180…180. */
function wrap(deg: number): number {
  const d = (((deg + 180) % 360) + 360) % 360
  return d - 180
}

/**
 * FUN_00514e80, the state it goes to: firing (2), RAFAGANIDO, a full burst, DISPARA and its
 * sound; still (0), its sound off, NODISPARA and its reload.
 */
function setState(n: NestState, state: number, host: NestHost): void {
  n.state = state
  if (state === NEST_STATE.firing) {
    host.flash(NEST_FLASH.burst)
    n.burstCount = n.burst
    host.sequence(n.bunker ? NEST_SEQ.bunker : NEST_SEQ.fire)
    host.sound(true)
  } else if (state === NEST_STATE.still) {
    host.sound(false)
    host.sequence(n.bunker ? NEST_SEQ.bunker : NEST_SEQ.still)
    n.reloadCount = n.reload
  }
}

/**
 * FUN_00514fc0: it turns to where it aims. Without an allied gunner, no farther than `.GIRO` from
 * where it started (the angle's difference taken as an integer, `% 360`, within ±180). Turning to
 * fire (`fire`), once it is within 0.25° and loaded, the burst starts instead.
 */
function turn(n: NestState, fire: boolean, host: NestHost): void {
  let wanted = angleTo(host, n.aim)
  if (fire && Math.abs(wrap(host.angle - wanted)) < 0.25 && n.reloadCount < 1) {
    setState(n, NEST_STATE.firing, host)
    return
  }
  if (!host.allied) {
    const off = Math.trunc(wanted - n.rest) % 360
    const diff = off > 180 ? off - 360 : off
    if (Math.abs(diff) > n.turn) wanted = diff < 1 ? n.rest - n.turn : n.rest + n.turn
  }
  if (Math.abs(wrap(host.angle - wanted)) > 0.1) host.turn(wanted)
}

/**
 * FUN_00515240, one bullet a tick: as far as the aim (an allied gunner's no farther than
 * `.RADIO_DE_ACCION`), straight ahead where it faces, at the aim's height. Two bullets from the
 * end, DISPARONIDO (state 3); the last one, still and reloading.
 */
function fireTick(n: NestState, host: NestHost): void {
  let d = Math.hypot(n.aim[0] - host.x, n.aim[1] - host.y)
  if (host.allied && d > n.range) d = n.range
  const a = (host.angle * Math.PI) / 180
  host.bullet([host.x + Math.cos(a) * d, host.y + Math.sin(a) * d, n.aim[2]])
  n.burstCount--
  if (n.burstCount === 2) {
    n.state = NEST_STATE.ending
    host.flash(NEST_FLASH.tail)
  } else if (n.burstCount <= 0) setState(n, NEST_STATE.still, host)
}

/**
 * One tick (FUN_005155d0): the reload goes down; still, it turns to the aim; turning to fire, it
 * turns and starts the burst once it faces it; firing, a bullet.
 */
export function stepNest(n: NestState, host: NestHost): void {
  if (n.reloadCount > 0) n.reloadCount--
  switch (n.state) {
    case NEST_STATE.still:
      turn(n, false, host)
      break
    case NEST_STATE.turning:
      turn(n, true, host)
      break
    case NEST_STATE.firing:
    case NEST_STATE.ending:
      fireTick(n, host)
      break
  }
}

/** MSGA_SALIDA_DE_HABITACULO: its gunner gone, the burst is over (`+0x9c` = 0). */
export function nestEmptied(n: NestState): void {
  n.burstCount = 0
}

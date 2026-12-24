// The machine-gun nest's gunner (ClassAcMetrallero, vtable 0x6edda0; docs/motor/nido.md): it sits
// at the nest, watches with AcVigilar, aims the nest at the commando it sees and fires when that
// one moves or has hit it; a commando that comes too close makes it get out and fire its rifle.
// Pure: the world moves it, gets it in and out of the nest and carries out what it asks.

import type { Vec3 } from './shot'

/** `+0xe8`: 0 dead, 1 out of the nest, 2 out firing, 3 calm, 4 aiming, 5 firing the nest. */
export const GUNNER_STATE = {
  dead: 0,
  out: 1,
  outFiring: 2,
  calm: 3,
  aiming: 4,
  firing: 5,
} as const

/** Its voices (FUN_005da680 at 0.75): ¡alto!, ¡un muerto!, ¡alarma! */
export const GUNNER_SOUND = { halt: 'ALTO', body: 'VMUE', alarm: 'ALRM' } as const

/** Its constructor (FUN_005102a0). */
export const GUNNER = {
  /** `+0x2c`: closer than this (squared) it gets out of the nest; 10 more to get back in. */
  close2: 10000,
  /** `+0x30`: ticks it fires the nest for. */
  fireTicks: 10,
  /** `+0xa4`: ticks from the body to the alarm. */
  alarmDelay: 20,
  /** The ticks of its states (FUN_0050f2f0): 20. */
  stateTicks: 20,
  /** `+0xe4`, `+0x38` when it sees one (FUN_0050fdd0, FUN_005109f0). */
  attention: 10,
  focus: 5,
  /** Where the nest aims while calm: 100 ahead of its start (FUN_0050f820). */
  restReach: 100,
} as const

/** `.RANGOVISION` when the MIS gives none (FUN_0050f740). */
export const GUNNER_RANGE = 180

export interface GunnerState {
  state: number
  /** `+0xf0`: its nest, kept when it gets out (only MSGA_ARGG forgets it). */
  readonly nest: string
  /** `.RANGOVISION` (`+0x28`): how far from its start it turns to a commando. */
  readonly range: number
  /** `.CARISMA`: what it turns the head with. */
  readonly charisma: number
  /** `+0x34`. */
  count: number
  /** `+0xe4`: ticks it still pays attention to where it aimed. */
  attention: number
  /** `+0x38`: ticks it still looks at the commando it saw. */
  focus: number
  /** `+0xd0`: the commando moved, or it has been hit: it fires. `+0xcc`: it has been hit. */
  alerted: boolean
  hit: boolean
  /** `+0xf4`, `+200`: the commando, and whether it has one now. */
  target: string | null
  hasTarget: boolean
  /** `+0xb0..` and `+0xbc..`: where it aims, and that commando's step in a tick. */
  aim: Vec3
  step: Vec3
  /** `+0xd4..`: where it last saw it, or a body. */
  seen: Vec3
  /** `+0xe0`: the nest's angle when it got in. */
  rest: number | null
  /** `+0xac`: it has said ¡alto! (until it calms down). */
  halted: boolean
  /** `+0x9c`, `+0xa0`, `+0xa4`: a body seen, ¡un muerto! said, ticks to ¡alarma!. */
  body: boolean
  bodySaid: boolean
  alarmIn: number
}

export function createGunner(nest: string, range: number, charisma: number): GunnerState {
  return {
    state: GUNNER_STATE.calm,
    nest,
    range,
    charisma,
    count: 0,
    attention: 0,
    focus: 0,
    alerted: false,
    hit: false,
    target: null,
    hasTarget: false,
    aim: [0, 0, 0],
    step: [0, 0, 0],
    seen: [0, 0, 0],
    rest: null,
    halted: false,
    body: false,
    bodySaid: false,
    alarmIn: GUNNER.alarmDelay,
  }
}

/** What it sees in a tick (MSGA_VISTA_ELEMENTOVISIBLE). */
export interface GunnerSeen {
  id: string
  x: number
  y: number
  z: number
  /** A live commando (FL_VIS_ALIADO), or a body (FL_VIS_ALEMANMUERTO, FL_VIS_ALIADOMUERTO). */
  kind: 'enemy' | 'body'
  /** It is dying (`bicho+0x228 & 0x1000`). */
  dying: boolean
  /** He is detained or watched (`inCustody`): no target. */
  detained: boolean
  /** He is hostile (CUSTODY): it fires at him, standing still too. */
  hostile: boolean
  /** What it moved in its last tick (FUN_0055afd0, its motor). */
  step: Vec3
}

/** What it asks of the world. */
export interface GunnerHost {
  /** Its place and facing (the nest's while it sits in it). */
  readonly x: number
  readonly y: number
  readonly z: number
  readonly angle: number
  /**
   * FUN_005101e0 on its target: whether it is no target any more (dying, detained, or gone),
   * whether it is hostile, and whether it moved in its last tick.
   */
  targetState(id: string): { gone: boolean; hostile: boolean; moved: boolean }
  /** It sits in its nest. */
  readonly inNest: boolean
  /** The nest's place. */
  readonly nest: Vec3
  /** MSGA_APUNTAR(point, step) to the nest. */
  aim(point: Vec3, step: Vec3): void
  /** MSGA_DISPARAR to the nest. */
  fire(): void
  /** MSGO_MOTOR_SETANG to the nest. */
  turnNest(angle: number): void
  /** FUN_0050faf0 (MSGA_PUEDO_BAJAR): out of the nest. */
  getOut(): void
  /** FUN_0050fc60 (MSGA_PUEDO_SUBIR): back into it. */
  getIn(): void
  /** FUN_00616ef0: its body faces that way. */
  face(angle: number): void
  /** MSGA_DISPARAR_SIN_OBJETIVO(point) and MSGA_DISPARAR_OFF to its acDisparar. */
  rifle(point: Vec3 | null): void
  /** MSGO_VISTA_SETANGCABEZA(angle from the body, charisma). */
  head(angle: number): void
  /** MSGA_FIJAR_VISTA(element, point) to its AcVigilar. */
  fixWatch(id: string, at: Vec3): void
  /** MSGA_VIGILAR_ON. */
  watchOn(): void
  /** A voice at its place (FUN_005da680, 0.75). */
  sound(code: string): void
}

/** Degrees from (x, y) to the point. */
function angleTo(host: { x: number; y: number }, p: Vec3): number {
  return (Math.atan2(p[1] - host.y, p[0] - host.x) * 180) / Math.PI
}

function wrap(deg: number): number {
  const d = (((deg + 180) % 360) + 360) % 360
  return d - 180
}

/** FUN_0050f2f0: to a state, with its 20 ticks. */
function setState(g: GunnerState, state: number, host: GunnerHost): void {
  g.state = state
  g.count = GUNNER.stateTicks
  switch (state) {
    case GUNNER_STATE.out:
      if (g.target !== null) host.rifle(null)
      break
    case GUNNER_STATE.outFiring:
      g.hasTarget = false
      g.focus = GUNNER.focus
      host.rifle(g.aim)
      break
    case GUNNER_STATE.calm:
      g.hasTarget = false
      g.focus = GUNNER.focus
      break
    case GUNNER_STATE.firing:
      g.count = GUNNER.fireTicks
      host.fire()
      break
  }
}

/**
 * FUN_0050fdd0: it aims at the commando if it is within `.RANGOVISION` of where the nest started
 * (`+0x28`, the angle's difference within ±180), and pays attention to it.
 */
function aimAt(g: GunnerState, s: GunnerSeen, host: GunnerHost): boolean {
  const off = Math.abs(Math.trunc(wrap(angleTo(host, [s.x, s.y, s.z]) - (g.rest ?? host.angle))))
  if (off > g.range) return false
  g.aim = [s.x, s.y, s.z]
  g.attention = GUNNER.attention
  g.step = s.step
  return true
}

/**
 * MSGA_VISTA_ELEMENTOVISIBLE (FUN_00511550), for what it sees in this tick: a body (`& 0x60`),
 * marked for ¡un muerto! and the alarm, and where it is (`+0xd4`, the target's too); a commando, if
 * it ever got into its nest (FUN_005109f0): one being arrested or dying is no target
 * (FUN_005101e0); one that moves, or is hostile, alerts it; it aims at it (`aimAt`),
 * makes it its target and looks at it for 5 ticks.
 */
export function gunnerSees(g: GunnerState, seen: readonly GunnerSeen[], host: GunnerHost): void {
  if (g.state === GUNNER_STATE.dead) return
  for (const s of seen) {
    if (s.kind === 'body') {
      g.body = true
      g.seen = [s.x, s.y, s.z]
      continue
    }
    if (g.rest === null) continue
    if (s.hostile) g.alerted = true
    if (s.dying || s.detained) continue
    if (!g.alerted && s.step.some((v) => v !== 0)) g.alerted = true
    if (!aimAt(g, s, host)) continue
    g.target = s.id
    g.hasTarget = true
    g.seen = [s.x, s.y, s.z]
    g.focus = GUNNER.focus
  }
}

/** MSGA_IMPACTO (FUN_00511550): it has been hit, it fires (`+0xcc`, `+0xd0`). */
export function gunnerHit(g: GunnerState): void {
  g.hit = true
  g.alerted = true
}

/** MSGA_ARGG: dead, out of the nest. */
export function gunnerDies(g: GunnerState): void {
  g.state = GUNNER_STATE.dead
}

/**
 * FUN_00510dd0, while it pays attention: looking at the commando (`+0x38` > 0), its AcVigilar
 * follows it (MSGA_FIJAR_VISTA, when it has just aimed), the first time with ¡alto!; not seeing it
 * any more, the head looks where it aimed. Both over (FUN_00510100), it is alerted only if it was
 * hit, may say ¡alto! again and sweeps again.
 */
function attend(g: GunnerState, host: GunnerHost): void {
  if (g.focus === 0) host.head(wrap(angleTo(host, g.aim) - host.angle))
  else {
    host.watchOn()
    if (g.attention === GUNNER.attention && g.target !== null) {
      host.fixWatch(g.target, g.aim)
      if (!g.halted) {
        g.halted = true
        host.sound(GUNNER_SOUND.halt)
      }
    }
  }
  if (g.attention > 0) g.attention--
  if (g.focus > 0) g.focus--
  if (g.attention < 1 && g.focus < 1) {
    g.alerted = g.hit
    g.halted = false
    host.watchOn()
  }
}

/** FUN_0050fa30: the squared distance (an integer) and the angle to where it saw the commando. */
function toSeen(g: GunnerState, host: GunnerHost): { d2: number; angle: number } {
  const d2 = Math.trunc((g.seen[0] - host.x) ** 2 + (g.seen[1] - host.y) ** 2)
  return { d2, angle: angleTo(host, g.seen) }
}

/**
 * One tick (FUN_00511170):
 * - the first in the nest, its angle is where it rests;
 * - a body seen: ¡un muerto! once, and ¡alarma! 20 ticks later;
 * - its attention (`attend`);
 * - by its state: calm (3), with a target it aims (4), else the nest goes back to rest; aiming
 *   (4), closer than 100 it gets out (1), out of attention calm, else the nest aims at it and,
 *   within 10° and alerted, fires (5); firing (5), it keeps aiming 10 ticks, then calm; out (1),
 *   with a target close it faces it and fires the rifle at it (2) for 20 ticks, farther it gets
 *   back in and aims (4), with none after 20 ticks back in and calm.
 */
export function stepGunner(g: GunnerState, host: GunnerHost): void {
  if (g.state === GUNNER_STATE.dead) return
  if (g.rest === null && host.inNest) g.rest = host.angle
  if (g.body) {
    if (!g.bodySaid) host.sound(GUNNER_SOUND.body)
    g.bodySaid = true
    if (g.alarmIn > 0 && --g.alarmIn < 1) host.sound(GUNNER_SOUND.alarm)
    g.body = g.alarmIn > 0
  }
  if (g.attention > 0 || g.focus > 0) attend(g, host)
  switch (g.state) {
    case GUNNER_STATE.out:
      stepOut(g, host)
      return
    case GUNNER_STATE.outFiring:
      if (g.count < 1) setState(g, GUNNER_STATE.out, host)
      else g.count--
      return
    case GUNNER_STATE.calm:
      stepCalm(g, host)
      return
    case GUNNER_STATE.aiming:
      stepAiming(g, host)
      return
    case GUNNER_STATE.firing:
      if (host.inNest) host.aim(g.aim, g.step)
      if (g.count < 1) {
        g.state = GUNNER_STATE.calm
        g.count = GUNNER.stateTicks
        g.hasTarget = false
        g.focus = GUNNER.focus
      } else g.count--
      return
  }
}

/** FUN_0050f820: with a target, aiming; else, once it looks at nothing, the nest back to rest. */
function stepCalm(g: GunnerState, host: GunnerHost): void {
  if (g.hasTarget) {
    g.state = GUNNER_STATE.aiming
    g.count = GUNNER.stateTicks
    return
  }
  if (g.focus >= 1 || g.rest === null) return
  const a = (g.rest * Math.PI) / 180
  const [x, y, z] = host.nest
  g.aim = [x + Math.cos(a) * GUNNER.restReach, y + Math.sin(a) * GUNNER.restReach, z]
  g.step = [0, 0, 10]
  if (host.inNest) host.turnNest(g.rest)
}

/** FUN_005107f0. */
function stepAiming(g: GunnerState, host: GunnerHost): void {
  const t = g.target === null ? null : host.targetState(g.target)
  if (t && (t.hostile || (!t.gone && t.moved))) g.alerted = true
  if (!t || t.gone) {
    setState(g, GUNNER_STATE.calm, host)
    return
  }
  const { d2, angle } = toSeen(g, host)
  if (d2 < GUNNER.close2) {
    host.getOut()
    setState(g, GUNNER_STATE.out, host)
    return
  }
  if (g.attention < 1) {
    setState(g, GUNNER_STATE.calm, host)
    return
  }
  if (!host.inNest) return
  host.aim(g.aim, g.step)
  if (Math.abs(wrap(angle - host.angle)) > 10 || !g.alerted) return
  setState(g, GUNNER_STATE.firing, host)
}

/** FUN_005106b0. */
function stepOut(g: GunnerState, host: GunnerHost): void {
  g.count--
  if (!g.hasTarget) {
    if (g.count >= 1) return
    host.getIn()
    g.state = GUNNER_STATE.calm
    g.count = GUNNER.stateTicks
    g.focus = GUNNER.focus
    return
  }
  const { d2, angle } = toSeen(g, host)
  if (d2 > GUNNER.close2 + 10) {
    host.getIn()
    g.state = GUNNER_STATE.aiming
    g.count = GUNNER.stateTicks
    return
  }
  host.face(angle)
  setState(g, GUNNER_STATE.outFiring, host)
}

/** It fires the nest (its CANONERODISPARAR). */
export const gunnerFiring = (g: GunnerState) => g.state === GUNNER_STATE.firing

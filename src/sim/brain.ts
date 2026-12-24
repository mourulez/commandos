// The brain of the German soldiers: ClassAcBap (vtable 0x6eac0c), whose methods ClassAcBap1
// (0x6eb49c) and ClassAcBanpe1 (0x6eaad4) take as they are, and ClassAcBap2 (0x6eb51c) and
// ClassAcBanpe2 (0x6eab5c), which change some of them: what it makes of what its vision sees
// (sight.ts), its alert (`bicho+0x11c`), and the states it goes through: calm, turning and
// shouting ALTO at an enemy, firing (soldierGun.ts), looking at a body or a footprint (AcBap2
// walks to it), what it hears (AcBap turns to it, AcBap2 goes to it) and scanning round. Pure: the
// world carries out its orders (`BrainHost`). See docs/motor/soldados.md.

import { CUSTODY, isPrey } from './custody'
import { NOISE, type Noise, type NoiseCode } from './noise'
import type { SightKind, SightTarget } from './sight'
import { aimAt, aimOff, fireAt, fireOff, fireOn } from './soldierGun'
import type { SmokeClock } from './soldiers'
import type { TrailPrint } from './trail'
import { setHead, zoomIn, zoomOut } from './vision'
import { fixWatch, watchOn as watchOnState, type Point3 } from './watch'
import type { Unit } from './world'
import { routeDone } from './world/walking/motor'

/** The brain's states (`+0x24`), with their numbers and names in the game (FUN_004db7e0). */
export const BRAIN_STATE = {
  /** Inicializando. */
  init: 3,
  /** PATRULLANDO: calm. */
  patrolling: 4,
  /** Mirando Companero (not modelled). */
  watchingMate: 5,
  /** Girando: turning to the enemy. */
  turning: 6,
  /** Con Objetivos. */
  withTarget: 7,
  /** Escaneando: in place. */
  scanning: 8,
  /** Escaneando media vuelta: after scanning, with a body, before turning round. */
  scanHalfTurn: 9,
  /** Escaneando Andando: walking to look at something. */
  scanWalking: 0xa,
  /** Escaneando fijando vista (not modelled). */
  scanFixing: 0xb,
  /** Escaneando cuatro lados. */
  scanFourSides: 0xc,
  /** Andando hacia casa aliada (not modelled). */
  toAlliedHouse: 0xd,
  /** Dentro de una casa aliada (not modelled). */
  inAlliedHouse: 0xe,
  /** Disparando. */
  shooting: 0xf,
  /** Disparando al suelo: at the last place it aimed (AcBap's, not AcBap2's). */
  shootingGround: 0x10,
  /** Buscando Pisadas: AcBap's, looking at a footprint from where it is. */
  seekingFootprints: 0x11,
  /** Volviendo a la patrulla. */
  backToPatrol: 0x12,
  /** Muerto. */
  dead: 0x13,
  /** No funciona. */
  off: 0x14,
} as const

/** What took it out of its calm (`+0xd4`), by rising priority: only a higher one is attended to. */
export const BRAIN_EVENT = {
  none: 0,
  chatter: 1,
  footprint: 2,
  body: 3,
  sound: 4,
  germanAttacking: 5,
  house: 6,
  enemy: 7,
} as const

/**
 * The turns of the four sides' scan (the floats at `0x769154`), each from where the soldier faces
 * then: it looks ahead, behind and to one side (FUN_004e10a0, `0x4e14aa`).
 */
export const SCAN_TURNS = [0, 180, 90, 180] as const
/** How many of them it takes (`+0x2c4 < 3`) and the ticks of each (`+0x1d8` = 30). */
const SCAN_SIDES = 3
const SCAN_SIDE_TICKS = 30
/**
 * `+0x88` (100, the constructor FUN_004dbc20): the ticks it scans in place (states 8 and 9) when
 * nothing else says, and the second part of looking at a footprint (state 0x11).
 */
export const SCAN_TICKS = 100
/**
 * After it has attended to a noise (FUN_004dafe0), the ticks it takes no notice of another one of
 * that kind: one count for the danger (`+0x5c`) and one for the attention (`+0x60`).
 */
const NOISE_WAIT = 15
/** Ticks it scans in place, at a body (AcBap's m16) or where it goes to look (FUN_004e0cd0). */
const LOOK_TICKS = 100
/** Ticks AcBap's head follows a footprint before the body turns to it (m20, `+0x1d8` = 0x19). */
const FOOTPRINT_TICKS = 25
/** Ticks it fires at the ground (state 0x10). */
const GROUND_TICKS = 10
/** Ticks it turns to the enemy (state 6). */
const TURN_TICKS = 5
/** Ticks between two ALTO while the enemy moves (state 7). */
const ALTO_TICKS = 40
/** Ticks between two turns to its target, aiming (FUN_004dc870, state 0xf). */
const AIM_TICKS = 10
/** MSGA_SET_ANGULO_BARRIDO walking to look (AcBap2's state 0xa) and at a body (AcBap's m16). */
const WALK_SWEEP = 30
const BODY_SWEEP = 1
/** MSGA_PATRULLA_SETVEL while the alert is above NERVIOSISMO (FUN_004da970). */
export const ALERT_PATROL_SPEED = 2.5
/** Nearer than this (distance² < 2500), an enemy alerts at once (FUN_004dc370). */
const CLOSE_ENEMY = 50
/** MSGO_VISTA_ZOOMIN at a body: its distance plus this (the float 30.0 at `0x6dfc38`). */
const BODY_ZOOM_MARGIN = 30
/** How far ahead of itself, along the footprint, AcBap2 goes on looking (FUN_004e0e00, 50.0). */
const FOOTPRINT_AHEAD = 50
/**
 * AcBap2's speeds, from its constructor (FUN_004e0430): `.VELDEJARPATRULLA` (`+0x2b4`), going to
 * look at something, and `.VELVOLVERPATRULLA` (`+0x2b8`), going back. No data of the game has either
 * key. From 3 up it runs (CORRE, FUN_004e00b0).
 */
export const LEAVE_SPEED = 3
export const RETURN_SPEED = 1.5
/** The sentry's clock (FUN_004de720): ticks between two looks, and after a walk home. */
const SENTRY_TICKS = 70
const SENTRY_WALK_TICKS = 7
/** Farther than this from home (distance² > 25), the sentry walks back. */
const SENTRY_REACH = 5
/** AcBap1's and AcBap2's `.CARISMA` in the soldiers' macros (BAP1.MAC, BAP2.MAC). */
export const BRAIN_CHARISMA = 600

/** The voices and sounds of the brain (the effects' table, `0x770c00`). */
export const BRAIN_SOUND = {
  /** "¡alto!" (ALTO.WAV): FUN_004d9ca0. */
  halt: 'ALTO',
  /** Loading the rifle (CARGAFUSI.WAV): entering state 7 calm. */
  load: 'CAFU',
  /** "¿quién va?" (QUIENVA.WAV): FUN_004d9e40. */
  who: 'QIEN',
  /** "¡un muerto!" (MUERTO.WAV): FUN_004d9e70. */
  body: 'VMUE',
  /** "¡alarma!" (VOZALARM.WAV): FUN_004d9e00. */
  alarm: 'ALRM',
} as const

/** What AcBap's reader takes from the MIS (FUN_004da390). */
export interface BrainParams {
  /**
   * The class: AcBap1 and AcBanpe1 have AcBap's methods, AcBap2 and AcBanpe2 their own for some;
   * the Banpe (sentries) smoke (`+0x180` = 1 in their constructors, FUN_004d8f20, FUN_004d9760).
   */
  kind: 'bap1' | 'banpe1' | 'bap2' | 'banpe2'
  /** `.NERVIOSISMO` (`+0x7c`), at least 1. */
  nerv: number
  /** `.CARISMA` (`+0x20`): the priority it tells the head where to look with. 600 without it. */
  charisma?: number
}

/** AcBap2's and AcBanpe2's methods, or AcBap's. */
export const isBap2 = (b: { kind: BrainParams['kind'] }): boolean =>
  b.kind === 'bap2' || b.kind === 'banpe2'

/**
 * FUN_004d9c10: the noises whose maker it remembers, to ask him where his target is: the weapons
 * (a commando's pistol too: PIPA), the shouts and the bark. It has QUIE where the voice's code is
 * QIEN, so nobody is asked for a ¿quién va?.
 */
const KNOWN_MAKER: ReadonlySet<NoiseCode> = new Set<NoiseCode>([
  ...(['PIPA', 'FUSL', 'MET0', 'MET1', 'METL', 'METT'] as const),
  ...(['ALRM', 'VMUE', 'ALTO', 'ATAK', 'LADR'] as const),
])

/** A place the brain remembers: where, its sector and, for a footprint, its angle and owner. */
export interface Spot {
  x: number
  y: number
  z: number
  sector: number
}

export interface BrainState {
  readonly kind: BrainParams['kind']
  /** NERVIOSISMO. */
  readonly nerv: number
  readonly charisma: number
  /** `+0x24`. */
  state: number
  /** `+0xd4`. */
  event: number
  /** `+0x1d8`: the ticks the state still lasts (in 7, to the next ALTO). */
  counter: number
  /** `+0x6c` and `+0x70..+0x78`, where it settled (state 3): where it faces in calm. */
  home: { x: number; y: number; z: number; angle: number } | null
  /**
   * `+0x28c`: where AcBap2 goes back to (state 0x12), what its method 25 gave last: its patrol's
   * point (MSGA_PATRULLA_GETNEXTPOINT; with no patrol to answer, it stays as it was, (0, 0, 0)
   * from the constructor), or AcBanpe2's home.
   */
  returnPoint: Point3
  /** `+0x2b0`: AcBap2 is away from its patrol (states 0xa, 0xd and 0x12). */
  away: boolean
  /** `+0x2bc`: it has gone on along the footprint once (FUN_004e0e00). */
  extended: boolean
  /** AcBuscador has a walk on (its flags `[4]`, `[5]`): only then does it report arriving. */
  seeking: boolean
  /** `+0x170`: the motor has failed in this tick (FUN_004dd910, FUN_004df890). */
  blocked: boolean
  /** `+0x178`, `+0x17c`: the sentry and its clock (FUN_004de720), the Banpe's. */
  readonly sentry: boolean
  sentryClock: number
  /** `+0x8c`: the nearest enemy seen in this tick. */
  target: (Spot & { id: string; dist2: number }) | null
  /** `+0x90..+0xac`: the last nearest enemy, kept after the tick (MSGA_FIJAR_VISTA). */
  lastSeen: { id: string; at: Point3 } | null
  /** `+0x1e4`: the last enemy seen. */
  lastEnemy: string | null
  /** `+0xfc..+0x10c` (FUN_004dc870): where it last aimed, and the angle. */
  lastTarget: (Spot & { id: string }) | null
  aimAngle: number
  /** The element its weapon fires at (`DISPARAR_ON`), to tell a new one. */
  firingAt: string | null
  /** `+0x150`: the enemy moved in this tick. */
  moving: boolean
  /** `+0x154`: an enemy it saw in this tick is dead (FUN_004dad00 gave 0). */
  deadEnemy: boolean
  /** `+0xcc`: enemies seen in this tick. */
  seenCount: number
  /** `+0x234`: the enemies seen in this tick. */
  enemies: string[]
  /** `+0xdc`: it has seen a dead German (only the first counts). */
  deadSeen: boolean
  /** `+0x110` (in this tick) and `+0x114..`, `+0xe4`: a body to go and look at. */
  bodySeen: boolean
  body: Spot | null
  /** `+0xe0`: it has to shout ALRM once it has scanned. */
  mustAlarm: boolean
  /** `+0xd8`: it has been hit. */
  hit: boolean
  /** `+0x138` (in this tick), `+0x13c..`: a footprint to go to. */
  footprintSeen: boolean
  footprint: (Spot & { id: string; angle: number }) | null
  /** `+0x214..+0x230`: a footprint seen while busy with something higher, and its owner. */
  pending: (Spot & { id: string; angle: number; owner: string }) | null
  /** `+0x120` and `+0x124`: a noise of danger, or of attention, heard in this tick. */
  dangerHeard: boolean
  attentionHeard: boolean
  /** `+0x5c` and `+0x60`: the ticks it still takes no notice of another one. */
  dangerWait: number
  attentionWait: number
  /** `+0x128..+0x134`: where the last noise it took notice of was, or its maker's target. */
  noise: Spot | null
  /** `+0x1f4`: who made it, if it is one of `KNOWN_MAKER`. */
  noiseBy: string | null
  /** `+0x1d4`: its maker has said where his target is: it goes there, not to him. */
  noiseTarget: boolean
  /** `+0x204..+0x210`, `+0x228`: the last danger heard and not attended to yet. */
  pendingNoise: Spot | null
  /** `+0xe8`: AcBap's head still follows the footprint (state 0x11). */
  footprintLook: boolean
  /** `+0x1dc`: the commando it has made hostile (`markHostile`). */
  marked: string | null
  /** `+0x2c4`: the sides scanned (state 0xc). */
  sides: number
  /** FL_VIS_ALEMAN_ATACANDO (states 7 and 0xf): the other soldiers see it attacking. */
  attacking: boolean
  /** MSGA_PATRULLA_SETVEL given (FUN_004da970). */
  fast: boolean
  /** A Banpe's smoking clock (state 4), null for the others. */
  readonly smoke: SmokeClock | null
}

export function createBrain(params: BrainParams, smoke: SmokeClock | null): BrainState {
  return {
    kind: params.kind,
    nerv: Math.max(1, Math.trunc(params.nerv)),
    charisma: params.charisma ?? BRAIN_CHARISMA,
    state: BRAIN_STATE.init,
    event: BRAIN_EVENT.none,
    counter: 0,
    home: null,
    returnPoint: [0, 0, 0],
    away: false,
    extended: false,
    seeking: false,
    blocked: false,
    // FUN_004dbc20 leaves the clock at 0; the Banpe's constructors turn the sentry on.
    sentry: params.kind === 'banpe1' || params.kind === 'banpe2',
    sentryClock: 0,
    target: null,
    lastSeen: null,
    lastEnemy: null,
    lastTarget: null,
    aimAngle: 0,
    firingAt: null,
    moving: false,
    deadEnemy: false,
    seenCount: 0,
    enemies: [],
    deadSeen: false,
    bodySeen: false,
    body: null,
    mustAlarm: false,
    hit: false,
    footprintSeen: false,
    footprint: null,
    pending: null,
    dangerHeard: false,
    attentionHeard: false,
    dangerWait: 0,
    attentionWait: 0,
    noise: null,
    noiseBy: null,
    noiseTarget: false,
    pendingNoise: null,
    footprintLook: false,
    marked: null,
    sides: 0,
    attacking: false,
    fast: false,
    smoke: params.kind === 'banpe1' || params.kind === 'banpe2' ? smoke : null,
  }
}

/** Calm: its patrol walks and it smokes (state 4, or 3 before its first tick). */
export const isCalm = (b: BrainState): boolean =>
  b.state === BRAIN_STATE.init || b.state === BRAIN_STATE.patrolling

/** An element the soldier sees in this tick, as the watcher reads it. */
export interface Seen {
  target: SightTarget
  kind: SightKind | null
  /** The character it is, if it is one. */
  unit?: Unit
  /** The footprint it is, if it is one. */
  print?: TrailPrint
}

/** What the brain asks of the world. */
export interface BrainHost {
  /** MSGO_MOTOR_SETANG: it stops and turns to `angle`. */
  face(u: Unit, angle: number): void
  /** MSGO_MOTOR_PARAR: it stops where it is. */
  stop(u: Unit): void
  /** A walk to the point at that speed, with a route (AcBuscador): none, already there, or going. */
  walkTo(u: Unit, x: number, y: number, speed: number): 'none' | 'there' | 'walking'
  /** MSGO_MOTOR_GOTO: straight to the point, with no route. */
  goTo(u: Unit, x: number, y: number): void
  /** MSGA_PATRULLA_INVERT_ROUTE: the route its patrol walks, the other way. */
  invertRoute(u: Unit): void
  /** MSGA_PATRULLA_GETNEXTPOINT: the point its patrol walks to; null with none to answer. */
  patrolPoint(u: Unit): Point3 | null
  /** The sector it stands on is snow (its type `& 2`). */
  onSnow(u: Unit): boolean
  /**
   * MSGA_DONDE_ESTA_TU_OBJETIVO to who made a noise, a character or an object: where its target is;
   * null if it does not say.
   */
  targetOf(id: string): Spot | null
  /** MSGA_COLISION_DINAMICA with it in this tick. */
  touches(u: Unit, id: string): boolean
  /** Whose hands the commando is in (one of CUSTODY); null: it is no commando. */
  custody(id: string): number | null
  /** MSGA_DETENIDO_SETMODE. */
  setCustody(id: string, mode: number, owner: string | null): void
  /** A voice or a sound at its place (FUN_005da680, 0.75). */
  sound(u: Unit, effect: string): void
}

/** Degrees from the unit to (x, y), in [0, 360). */
function angleTo(u: Unit, x: number, y: number): number {
  return ((((Math.atan2(y - u.y, x - u.x) * 180) / Math.PI) % 360) + 360) % 360
}

/**
 * The messages of one tick (FUN_004dd910), from the elements its vision saw (MSGA_VISTA_
 * ELEMENTOVISIBLE and what the watcher made of them) and the noises its ear heard, before its tick.
 * Dead or off, nothing.
 * What it saw in the last tick is forgotten first, as method 10 does at the end of the tick
 * (FUN_004d9b90: the target `+0x8c`, `+0x150`, `+0x154`, `+0xcc`, `+0x234`, the body `+0x110`,
 * the footprint `+0x138` and the noises `+0x120` and `+0x124`): the brain only has a target while it
 * sees one, and a body, a footprint or a noise only in the tick it sees or hears it.
 */
export function perceive(
  b: BrainState,
  u: Unit,
  seen: readonly Seen[],
  heard: readonly Noise[],
  host: BrainHost,
): void {
  if (b.state === BRAIN_STATE.dead || b.state === BRAIN_STATE.off) return
  b.target = null
  b.moving = false
  b.deadEnemy = false
  b.seenCount = 0
  b.enemies = []
  b.bodySeen = false
  b.footprintSeen = false
  b.dangerHeard = false
  b.attentionHeard = false
  for (const n of heard) hearNoise(b, u, n)
  for (const s of seen) {
    if (s.kind === 'deadGerman') seeBody(b, u, s.target, host)
    else if (s.kind === 'enemy' || s.kind === 'enemyVehicle') seeEnemy(b, u, s)
    else if (s.kind === 'footprint' && s.print) seeFootprint(b, s.print)
  }
}

/**
 * MSGA_VISTA_ELEMENTOVISIBLE of a dead German, the first one it ever sees (`+0xdc` == 0): it
 * remembers the body, zooms its vision in to the body's distance (on the ground) plus 30
 * (MSGO_VISTA_ZOOMIN), says VMUE unless it is firing (states 0xf and 0x10), and will shout ALRM
 * once it has scanned (`+0xe0`). OURS: the test of its own flags (`& 0x60`, FUN_004da260) is
 * left out.
 */
function seeBody(b: BrainState, u: Unit, t: SightTarget, host: BrainHost): void {
  if (b.deadSeen) return
  b.deadSeen = true
  b.bodySeen = true
  b.body = { x: t.x, y: t.y, z: t.z, sector: -1 }
  if (u.vision) zoomIn(u.vision, Math.hypot(t.x - u.x, t.y - u.y) + BODY_ZOOM_MARGIN)
  if (b.state !== BRAIN_STATE.shooting && b.state !== BRAIN_STATE.shootingGround)
    host.sound(u, BRAIN_SOUND.body)
  b.mustAlarm = true
}

/**
 * FUN_004dc370, an enemy seen: one more seen (`+0xcc`) and in the list (`+0x234`), and the last
 * one seen (`+0x1e4`). A dead one, or one who is watched, detained or out of the fight
 * (FUN_004dad00 gives 0), only marks `+0x154` and is no target. One already hostile alerts it at
 * once (NERVIOSISMO·20), standing still too. For a live one, its step in this
 * tick (`d`) raises the alert by `trunc(2·d²)` (it moves, `+0x150`), or straight to
 * NERVIOSISMO·20 for an enemy that is not a commando. The nearest is the target, and nearer than
 * 50 it alerts at once (NERVIOSISMO·20). Having seen a body, a little more:
 * `max(1, NERVIOSISMO / 25)`.
 */
function seeEnemy(b: BrainState, u: Unit, s: Seen): void {
  const e = s.target
  b.seenCount++
  if (!b.enemies.includes(e.id)) b.enemies.push(e.id)
  b.lastEnemy = e.id
  const enemy = s.unit
  if (enemy && (enemy.death || !isPrey(enemy.custody.mode))) {
    b.deadEnemy = true
    return
  }
  if (enemy?.custody.mode === CUSTODY.hostile) u.alert = b.nerv * 20
  let alert = u.alert
  if (enemy) {
    const step = enemy.stepDistance
    const raised = alert + Math.trunc(2 * step * step)
    if (raised > alert) b.moving = true
    alert = raised
    if (!enemy.kit) alert = b.nerv * 20
  }
  const dist2 = (e.x - u.x) ** 2 + (e.y - u.y) ** 2
  if (!b.target || dist2 < b.target.dist2) {
    b.target = { id: e.id, x: e.x, y: e.y, z: e.z + e.height, sector: -1, dist2 }
    b.lastSeen = { id: e.id, at: [e.x, e.y, e.z] }
    if (dist2 < CLOSE_ENEMY * CLOSE_ENEMY) alert = b.nerv * 20
  }
  if (b.deadSeen) alert += Math.max(1, Math.trunc(b.nerv / 25))
  u.alert = alert
}

/**
 * MSGA_PISADA_VISTA (AcVigilar lets through only the new ones, `footprintNews`): with nothing
 * above a footprint on its mind (event < 3), the footprint to go to; otherwise it keeps it for
 * later (`+0x214`), with its owner.
 */
function seeFootprint(b: BrainState, p: TrailPrint): void {
  const spot = { id: p.id, x: p.x, y: p.y, z: p.z, sector: p.sector, angle: p.angle }
  if (b.event < BRAIN_EVENT.body) {
    b.footprintSeen = true
    b.footprint = spot
  } else b.pending = { ...spot, owner: p.owner }
}

/**
 * MSGA_SONIDO_PELIGRO and MSGA_SONIDO_ATENCION (FUN_004dd910, `0x4ddf5e` and `0x4de0b1`); the
 * ambient ones are nothing to it. Unless it is still waiting after another of its kind, where the
 * noise is and, for some (`KNOWN_MAKER`), who made it: the last one of the tick is the one that
 * stays, whatever its kind. A danger is also kept for later (`+0x204`) and, with an enemy it is not
 * firing at yet (state 7), waiting or not, the alert goes to NERVIOSISMO·20: it fires. NOT DONE:
 * an attention from where the decoy it has seen stands (`+0x160`, VER-09) is not heard again.
 */
function hearNoise(b: BrainState, u: Unit, n: Noise): void {
  if (n.kind === NOISE.ambient) return
  const danger = n.kind === NOISE.danger
  if (danger && b.state === BRAIN_STATE.withTarget) u.alert = b.nerv * 20
  if ((danger ? b.dangerWait : b.attentionWait) > 0) return
  const [x, y, z] = n.at
  b.noise = { x, y, z, sector: n.sector }
  b.noiseBy = KNOWN_MAKER.has(n.code) ? n.by : null
  b.noiseTarget = false
  if (danger) {
    b.dangerHeard = true
    b.pendingNoise = { ...b.noise }
  } else b.attentionHeard = true
}

/**
 * MSGA_DONDE_ESTA_TU_OBJETIVO (FUN_004dd910, `0x4de225`): with an enemy (states 6, 7 and 0xf),
 * where it last saw the nearest one; firing at the ground (0x10), where it last aimed; scanning or
 * going to look (8 and 0xa), the body, if it has seen one. In any other state it says nothing.
 */
export function whereIsTarget(b: BrainState): Spot | null {
  switch (b.state) {
    case BRAIN_STATE.turning:
    case BRAIN_STATE.withTarget:
    case BRAIN_STATE.shooting: {
      if (!b.lastSeen) return null
      const [x, y, z] = b.lastSeen.at
      return { x, y, z, sector: -1 }
    }
    case BRAIN_STATE.scanning:
    case BRAIN_STATE.scanWalking:
      return b.deadSeen ? b.body : null
    case BRAIN_STATE.shootingGround:
      return b.lastTarget
    default:
      return null
  }
}

/** MSGA_IMPACTO on the soldier: the alert to NERVIOSISMO·20, and hit (`+0xd8`). */
export function brainHit(b: BrainState, u: Unit): void {
  u.alert = b.nerv * 20
  b.hit = true
}

/** MSGA_ARGG: dead (state 0x13), not attacking any more, its weapon and its smoke let go. */
export function brainDies(b: BrainState, u: Unit): void {
  b.state = BRAIN_STATE.dead
  b.attacking = false
  b.smoke?.stop(u)
  if (u.gun) u.gun.active = false
}

/**
 * AcBap's tick (FUN_004dc990), after `perceive`: the state machine (method 11), then the patrol's
 * pace (FUN_004da970), the alert of an enemy that keeps moving and the waits between noises. The
 * evaluator (FUN_004dc660) runs inside some states only (`machine`).
 */
export function stepBrain(b: BrainState, u: Unit, host: BrainHost): void {
  if (b.state === BRAIN_STATE.dead || b.state === BRAIN_STATE.off) return
  machine(b, u, host)
  if (u.alert > b.nerv) b.fast = true
  else if (u.alert < b.nerv) b.fast = false
  u.patrolSpeed = b.fast ? ALERT_PATROL_SPEED : null
  if (b.seenCount > 2 && b.moving) u.alert = b.nerv * 20
  if (b.dangerWait > 0) b.dangerWait--
  if (b.attentionWait > 0) b.attentionWait--
  markHostile(b, u, host)
  // Method 10 (FUN_004d9b90).
  b.blocked = false
}

/**
 * FUN_004dc210: alerted, its target is hostile from now on, by it: no patrol arrests him, and the
 * other soldiers go for him at once. It lets him go when it has another target or none.
 */
function markHostile(b: BrainState, u: Unit, host: BrainHost): void {
  if (b.marked !== null && b.target?.id !== b.marked) letGo(b, host)
  if (!b.target || u.alert < b.nerv || b.marked !== null) return
  if (host.custody(b.target.id) !== CUSTODY.normal) return
  host.setCustody(b.target.id, CUSTODY.hostile, u.id)
  b.marked = b.target.id
}

/** FUN_004dac20: whoever it had made hostile is not any more, whatever he has become since. */
export function letGo(b: BrainState, host: Pick<BrainHost, 'setCustody'>): void {
  if (b.marked === null) return
  host.setCustody(b.marked, CUSTODY.normal, null)
  b.marked = null
}

/**
 * FUN_004dc660: the first that acts of m17 (an enemy), the noises (FUN_004dafe0), m16 (a body) and
 * m20 (a footprint); true if one did. The houses (m19), the Germans attacking (FUN_004dae50) and
 * the chatter (m22) are not modelled. It only runs in the states that call it (4, 8, 9, 0xa,
 * 0xc, 0x10, 0x11 and 0x12 here; not 6, 7 nor 0xf), so m17 (FUN_004d9ea0) looks at nothing but
 * the target.
 */
function evaluate(b: BrainState, u: Unit, host: BrainHost): boolean {
  if (b.target) {
    halt(b, u, host)
    b.event = BRAIN_EVENT.enemy
    setState(b, u, BRAIN_STATE.turning, host)
    return true
  }
  if (attendNoise(b, u, host)) return true
  if (isBap2(b) ? bodyBap2(b, u, host) : bodyBap(b, u, host)) return true
  return isBap2(b) ? footprintBap2(b, u, host) : footprintBap(b, u, host)
}

/**
 * FUN_004dafe0, a noise heard in this tick: one of attention with nothing as high as a noise on its
 * mind (event < 4), one of danger with nothing higher (≤ 4) or, with an enemy (7), if it has been
 * hit or is scanning (`+0xd8`). For the next 15 ticks it takes no notice of others of its kind.
 * Knowing who made it, and not with an enemy, it asks him where his target is, and that is where
 * the noise is from then on (`+0x1d4`, if it is another place). Then m21, with the event 4 and
 * nothing kept for later:
 * - AcBap's (FUN_004db180) scans where it stands, turned to the noise (state 8, 100 ticks);
 * - AcBap2's (FUN_004e0f60) goes to look (FUN_004e0cd0).
 * `.DELANTEMURO` (`+0x84`, AcBap's: only noises within 90° of its angle) and `.PERSIGUESONIDO`
 * (`+0x298`, AcBap2's: 0, it only turns to it) are in no data of the game: 0 and 1.
 */
function attendNoise(b: BrainState, u: Unit, host: BrainHost): boolean {
  const attends =
    (b.attentionHeard && b.event < BRAIN_EVENT.sound) ||
    (b.dangerHeard && (b.event <= BRAIN_EVENT.sound || (b.event === BRAIN_EVENT.enemy && b.hit)))
  if (!attends || !b.noise) return false
  if (b.attentionHeard) b.attentionWait = NOISE_WAIT
  if (b.dangerHeard) b.dangerWait = NOISE_WAIT
  if (b.noiseBy !== null && b.event <= BRAIN_EVENT.sound) {
    const at = host.targetOf(b.noiseBy)
    if (at) {
      if (at.x !== b.noise.x || at.y !== b.noise.y || at.z !== b.noise.z) b.noiseTarget = true
      b.noise = { x: at.x, y: at.y, z: at.z, sector: at.sector }
    }
  }
  b.event = BRAIN_EVENT.sound
  b.pendingNoise = null
  if (isBap2(b)) investigate(b, u, b.noise, host)
  else setState(b, u, BRAIN_STATE.scanning, host, { at: b.noise })
  return true
}

/**
 * The end of the four sides' scan (`0x4e13e7`): a danger it could not attend to (`+0x204`) is as if
 * heard now. True if it goes to it.
 */
function takePendingNoise(b: BrainState, u: Unit, host: BrainHost): boolean {
  if (!b.pendingNoise) return false
  b.noise = b.pendingNoise
  b.dangerHeard = true
  const acted = attendNoise(b, u, host)
  b.pendingNoise = null
  return acted
}

/** m16 of AcBap2 (FUN_004e0fc0): the body, unless something higher is on: it goes to look. */
function bodyBap2(b: BrainState, u: Unit, host: BrainHost): boolean {
  if (!b.bodySeen || !b.body || b.event >= BRAIN_EVENT.body) return false
  b.event = BRAIN_EVENT.body
  investigate(b, u, b.body, host)
  return true
}

/**
 * m16 of AcBap (FUN_004dc6e0): the body, unless something higher is on: it scans where it is,
 * facing it (state 8, 100 ticks), with a sweep of 1 (MSGA_SET_ANGULO_BARRIDO).
 */
function bodyBap(b: BrainState, u: Unit, host: BrainHost): boolean {
  if (!b.bodySeen || !b.body || b.event >= BRAIN_EVENT.body) return false
  b.event = BRAIN_EVENT.body
  setState(b, u, BRAIN_STATE.scanning, host, { ticks: LOOK_TICKS, at: b.body })
  sweep(u, BODY_SWEEP)
  return true
}

/**
 * m20 of AcBap2 (FUN_004e1020): the footprint; also when hit while it has an enemy. It goes to
 * it, drops the pending one and may go on along it again (`+0x2bc`).
 */
function footprintBap2(b: BrainState, u: Unit, host: BrainHost): boolean {
  const hitWithEnemy = b.event === BRAIN_EVENT.enemy && b.hit
  if (!b.footprintSeen || !b.footprint || !(b.event < BRAIN_EVENT.body || hitWithEnemy)) {
    return false
  }
  b.event = BRAIN_EVENT.footprint
  investigate(b, u, b.footprint, host)
  b.pending = null
  b.extended = false
  return true
}

/**
 * FUN_004df660: the pending footprint (`+0x214..`) becomes the one seen (`+0x138..`), and to m20
 * with it; then it is no longer pending.
 */
function takePending(b: BrainState, u: Unit, host: BrainHost): void {
  const p = b.pending
  if (!p) return
  b.footprint = { id: p.id, x: p.x, y: p.y, z: p.z, sector: p.sector, angle: p.angle }
  b.footprintSeen = true
  footprintBap2(b, u, host)
  b.pending = null
}

/**
 * FUN_004e0e00, AcBap2 where the footprint was: once (`+0x2bc`), it goes on 50 further from
 * where it is, the way the footprint's owner was facing (state 0xa). Without a route it scans
 * there facing that point (state 8, 100 ticks) and, with no walk, on to the four sides.
 */
function followFootprint(b: BrainState, u: Unit, host: BrainHost): void {
  b.extended = true
  const rad = ((b.footprint?.angle ?? 0) * Math.PI) / 180
  const at = {
    x: Math.fround(u.x + FOOTPRINT_AHEAD * Math.cos(rad)),
    y: Math.fround(u.y + FOOTPRINT_AHEAD * Math.sin(rad)),
    z: u.z,
    sector: -1,
  }
  setState(b, u, BRAIN_STATE.scanWalking, host)
  seek(b, u, at.x, at.y, LEAVE_SPEED, host)
  if (b.seeking) return
  setState(b, u, BRAIN_STATE.scanning, host, { ticks: LOOK_TICKS, at })
  setState(b, u, BRAIN_STATE.scanFourSides, host)
}

/** AcBuscador (FUN_004e00b0) sent to the point: whether it has a walk on. */
function seek(b: BrainState, u: Unit, x: number, y: number, speed: number, host: BrainHost): void {
  b.seeking = host.walkTo(u, x, y, speed) !== 'none'
}

/**
 * AcBuscador's walk is over (its flag `[0]`): only with one on (`seek`). A failure of the motor ends
 * it too (FUN_004df890), even one the route follower would have got over.
 */
const arrived = (b: BrainState, u: Unit): boolean => b.seeking && (u.path.length === 0 || b.blocked)

/**
 * Its flag `[1]`, with the walk over: it did not get there. The motor failed, or the follower left
 * it (MSGA_BUSCADOR_CRISIS_POR_SABOTAJE_EN_SECTOR).
 */
const gaveUp = (b: BrainState, u: Unit, [x, y]: Point3): boolean => b.blocked || !routeDone(u, x, y)

/**
 * AcBap2's MSGA_COLISION_DINAMICA (FUN_004dfd00, `0x4dfef3`): walking to a noise, touching who made
 * it is getting there, unless it is going to where his target is.
 */
const reachedMaker = (b: BrainState, u: Unit, host: BrainHost): boolean =>
  b.seeking &&
  b.event === BRAIN_EVENT.sound &&
  b.noiseBy !== null &&
  !b.noiseTarget &&
  host.touches(u, b.noiseBy)

/**
 * m20 of AcBap (FUN_004d9f60): the footprint, with nothing above it on its mind (event < 2), or
 * another one while it already looks at one (state 0x11, which starts again): its head follows
 * it for 25 ticks (`+0xe8`), from where it stands. The pending one (`+0x214`) is dropped.
 */
function footprintBap(b: BrainState, u: Unit, host: BrainHost): boolean {
  if (!b.footprintSeen || !b.footprint) return false
  if (b.state !== BRAIN_STATE.seekingFootprints) {
    if (b.event >= BRAIN_EVENT.footprint) return false
    b.event = BRAIN_EVENT.footprint
  }
  exit(b, u, b.state, host)
  b.counter = FOOTPRINT_TICKS
  b.footprintLook = true
  b.state = BRAIN_STATE.seekingFootprints
  enter(b, u, b.state, host)
  b.pending = null
  return true
}

/** FUN_004d9ca0: it shouts ALTO (MSGA_HAS_SIDO_DESCUBIERTO and MSGA_ALTO are not modelled). */
function halt(b: BrainState, u: Unit, host: BrainHost): void {
  host.sound(u, BRAIN_SOUND.halt)
}

/**
 * FUN_004e0cd0, AcBap2's m18, to go and look at a point: walking with a route (state 0xa);
 * without a route, it scans where it is for 100 ticks, facing it (state 8).
 */
function investigate(b: BrainState, u: Unit, spot: Spot, host: BrainHost): void {
  setState(b, u, BRAIN_STATE.scanWalking, host)
  seek(b, u, spot.x, spot.y, LEAVE_SPEED, host)
  if (!b.seeking) {
    setState(b, u, BRAIN_STATE.scanning, host, { ticks: LOOK_TICKS, at: spot })
  }
}

/** FUN_004dc870: where its target is now (`+0xfc..`, `+0x10c`), and aimed at it (`aimAtSpot`). */
function aimAtTarget(b: BrainState, u: Unit, host: BrainHost): void {
  const t = b.target
  if (t) b.lastTarget = { id: t.id, x: t.x, y: t.y, z: t.z, sector: t.sector }
  if (b.lastTarget) aimAtSpot(b, u, b.lastTarget, host)
}

/**
 * FUN_004db6c0: the motor turned to the point (MSGO_MOTOR_SETANG), the vision fixed
 * (MSGA_FIJAR_VISTA, FUN_004db530) on the last nearest enemy (`+0xac`, `+0x94`: not the point,
 * which may be where it was) and the weapon aimed at the point (MSGA_APUNTAR_AT).
 */
function aimAtSpot(b: BrainState, u: Unit, at: Spot, host: BrainHost): void {
  b.aimAngle = angleTo(u, at.x, at.y)
  host.face(u, b.aimAngle)
  if (u.watch) fixWatch(u.watch, b.lastSeen?.id ?? '', b.lastSeen?.at ?? [0, 0, 0])
  if (u.gun) aimAt(u.gun, b.aimAngle)
}

/**
 * FUN_004dc030, the target lost (in states 7 and 0xf: out of sight, or dead, which is no target):
 * not attacking (FL_VIS_ALEMAN_ATACANDO off), the vision free again (MSGO_VISTA_SETVIS), and its
 * method 14 (`+0x38`). The event stays 7.
 * - AcBap2's (FUN_004e0d40): MSGA_APUNTAR_OFF to its weapon, to look at where it last aimed at
 *   the target (FUN_004e0cd0 with `+0xfc`, `+0x108`) and QIEN (FUN_004d9e40); the four sides
 *   start facing the target's last angle.
 * - AcBap's (FUN_004daac0): having seen a dead enemy in this tick (`+0x154`), MSGA_DISPARAR_OFF,
 *   MSGA_APUNTAR_OFF and it scans where it is (state 8); otherwise it fires where it last aimed
 *   (state 0x10).
 */
function loseTarget(b: BrainState, u: Unit, host: BrainHost): void {
  b.attacking = false
  if (isBap2(b)) {
    if (u.gun) aimOff(u.gun)
    investigate(b, u, b.lastTarget ?? { x: u.x, y: u.y, z: u.z, sector: -1 }, host)
    host.sound(u, BRAIN_SOUND.who)
    return
  }
  if (b.deadEnemy) {
    if (u.gun) {
      fireOff(u.gun)
      aimOff(u.gun)
    }
    setState(b, u, BRAIN_STATE.scanning, host)
    return
  }
  setState(b, u, BRAIN_STATE.shootingGround, host)
}

/** MSGA_VIGILAR_ON to its AcVigilar (`watchOn` in watch.ts). */
function watchOn(u: Unit): void {
  if (u.watch) watchOnState(u.watch)
}

/** MSGA_SET_ANGULO_BARRIDO(angle): the sweep AcVigilar uses (`+0x28`). */
function sweep(u: Unit, angle: number): void {
  if (u.watch) u.watch.sweepOverride = angle
}

/** MSGA_RESTAURAR_ANGULO_BARRIDO: its own sweep again (`+0x28` = `+0x2c`). */
function restoreSweep(u: Unit): void {
  if (u.watch) u.watch.sweepOverride = null
}

/** What a state is entered with (method 12's arguments): its ticks and a point to face. */
interface Entry {
  ticks?: number
  at?: Spot
}

/** FUN_004d9b40: out of a state (method 13) and into the next (method 12). */
function setState(b: BrainState, u: Unit, next: number, host: BrainHost, entry: Entry = {}): void {
  exit(b, u, b.state, host)
  b.state = next
  enter(b, u, next, host, entry)
}

/** Method 13: AcBap2's (FUN_004e0590) for 0xa, 0xc, 0xd, 0xf and 0x12, AcBap's for the rest. */
function exit(b: BrainState, u: Unit, state: number, host: BrainHost): void {
  if (isBap2(b)) {
    switch (state) {
      case BRAIN_STATE.scanWalking:
      case BRAIN_STATE.toAlliedHouse:
        restoreSweep(u)
        return
      case BRAIN_STATE.scanFourSides:
        alarm(b, u, host)
        return
      case BRAIN_STATE.shooting:
        if (u.gun) {
          aimOff(u.gun)
          fireOff(u.gun)
        }
        b.firingAt = null
        return
      case BRAIN_STATE.backToPatrol:
        b.away = false
        return
    }
  }
  // FUN_004dcab0: every state it handles leaves `+0xd8` off.
  b.hit = false
  switch (state) {
    case BRAIN_STATE.patrolling:
      // MSGA_PATRULLA_PAUSE (the world does not run its patrol out of state 4), and no smoke.
      b.smoke?.stop(u)
      host.stop(u)
      break
    case BRAIN_STATE.withTarget:
    case BRAIN_STATE.shootingGround:
      if (u.gun) fireOff(u.gun)
      break
    case BRAIN_STATE.shooting:
      // AcBap's says nothing to its weapon: it fires on until 0x10 or MSGA_DISPARAR_OFF.
      b.firingAt = null
      break
    case BRAIN_STATE.scanning:
      restoreSweep(u)
      alarm(b, u, host)
      break
    case BRAIN_STATE.scanHalfTurn:
      if (b.event === BRAIN_EVENT.body) b.event = BRAIN_EVENT.none
      break
  }
}

/** FUN_004d9e00: ALRM, if it has seen a body (`+0xe0`). */
function alarm(b: BrainState, u: Unit, host: BrainHost): void {
  if (!b.mustAlarm) return
  host.sound(u, BRAIN_SOUND.alarm)
  b.mustAlarm = false
}

/** Method 12: AcBap2's (FUN_004e07f0) for 0xa, 0xc, 0xd and 0x12, AcBap's for the rest. */
function enter(b: BrainState, u: Unit, state: number, host: BrainHost, entry: Entry = {}): void {
  if (isBap2(b)) {
    switch (state) {
      case BRAIN_STATE.scanWalking:
        b.away = true
        watchOn(u)
        sweep(u, WALK_SWEEP)
        return
      case BRAIN_STATE.scanFourSides:
        b.sides = 0
        b.counter = SCAN_SIDE_TICKS
        host.stop(u)
        watchOn(u)
        b.hit = true
        if (b.event === BRAIN_EVENT.enemy) host.face(u, b.aimAngle)
        return
      case BRAIN_STATE.backToPatrol: {
        // Method 25: AcBap2's asks its patrol for its point, AcBanpe2's gives its home.
        if (b.kind === 'banpe2') {
          if (b.home) b.returnPoint = [b.home.x, b.home.y, b.home.z]
        } else b.returnPoint = host.patrolPoint(u) ?? b.returnPoint
        b.event = BRAIN_EVENT.none
        watchOn(u)
        seek(b, u, b.returnPoint[0], b.returnPoint[1], RETURN_SPEED, host)
        b.away = true
        return
      }
    }
  }
  // FUN_004dcdc0.
  switch (state) {
    case BRAIN_STATE.patrolling:
      b.event = BRAIN_EVENT.none
      b.attacking = false
      watchOn(u)
      if (u.vision) zoomOut(u.vision)
      if (b.home) host.face(u, b.home.angle)
      break
    case BRAIN_STATE.turning:
      host.stop(u)
      if (b.target) host.face(u, angleTo(u, b.target.x, b.target.y))
      b.counter = TURN_TICKS
      break
    case BRAIN_STATE.withTarget:
      b.attacking = true
      aimAtTarget(b, u, host)
      if (u.alert < b.nerv) host.sound(u, BRAIN_SOUND.load)
      b.counter = ALTO_TICKS
      break
    case BRAIN_STATE.scanning:
    case BRAIN_STATE.scanHalfTurn:
      host.stop(u)
      b.counter = entry.ticks || SCAN_TICKS
      watchOn(u)
      if (entry.at) host.face(u, angleTo(u, entry.at.x, entry.at.y))
      b.hit = true
      break
    case BRAIN_STATE.shooting:
      b.attacking = true
      aimAtTarget(b, u, host)
      b.counter = AIM_TICKS
      if (b.target && u.gun) fireOn(u.gun, b.target.id)
      b.firingAt = b.target?.id ?? null
      break
    case BRAIN_STATE.shootingGround: {
      // Aimed where it last aimed, fires at that point, and the vision free again.
      const at = b.lastTarget ?? { x: u.x, y: u.y, z: u.z, sector: -1 }
      aimAtSpot(b, u, at, host)
      b.counter = GROUND_TICKS
      if (u.gun) fireAt(u.gun, [at.x, at.y, at.z])
      watchOn(u)
      break
    }
    case BRAIN_STATE.seekingFootprints:
      letGo(b, host)
      if (b.footprint) host.face(u, angleTo(u, b.footprint.x, b.footprint.y))
      break
  }
}

/**
 * Method 11 (AcBap2's FUN_004e10a0, which hands the rest to AcBap's FUN_004dea90): one tick of
 * the state it is in. The evaluator runs at the end of states 4 and 0x11 and first in the others
 * that call it, which end there if it acted.
 */
function machine(b: BrainState, u: Unit, host: BrainHost): void {
  switch (b.state) {
    case BRAIN_STATE.init:
      // State 3: where it settled, and the first wait to smoke.
      b.home = { x: u.x, y: u.y, z: u.z, angle: u.angle }
      b.smoke?.start()
      b.state = BRAIN_STATE.patrolling
      break
    case BRAIN_STATE.patrolling:
      // AcBap2's: still away from its patrol, back to it first (and nothing else this tick).
      if (isBap2(b) && b.away) {
        setState(b, u, BRAIN_STATE.backToPatrol, host)
        break
      }
      // AcBap's (FUN_004dea90): the companions (FUN_004dc140, not modelled), the sentry, the
      // smoke and the evaluator.
      keepPost(b, u, host)
      if (b.smoke && b.home) b.smoke.tick(u, b.home.angle)
      if (b.blocked) host.invertRoute(u)
      evaluate(b, u, host)
      break
    case BRAIN_STATE.turning:
      // MSGO_VISTA_SETANGCABEZA(0) every tick: the head ahead.
      if (u.vision) setHead(u.vision, 0, b.charisma)
      if (--b.counter <= 0) setState(b, u, BRAIN_STATE.withTarget, host)
      break
    case BRAIN_STATE.withTarget:
      if (!b.target) {
        loseTarget(b, u, host)
        break
      }
      // It goes on in the tick it starts firing, with 0xf's counter (`0x4def6e`).
      if (u.alert >= b.nerv && u.gun) setState(b, u, BRAIN_STATE.shooting, host)
      if (b.counter > 0) b.counter--
      if (b.moving && b.counter <= 0) {
        halt(b, u, host)
        b.counter = ALTO_TICKS
      }
      break
    case BRAIN_STATE.shooting:
      if (!b.target) {
        loseTarget(b, u, host)
        break
      }
      if (b.target.id !== b.firingAt && u.gun) {
        fireOn(u.gun, b.target.id)
        b.firingAt = b.target.id
      }
      if (--b.counter <= 0) {
        aimAtTarget(b, u, host)
        b.counter = AIM_TICKS
      }
      break
    case BRAIN_STATE.scanning: {
      // The counter goes down after the evaluator, also the one of a state it went to.
      const acted = evaluate(b, u, host)
      b.counter--
      if (acted || b.counter > 0) break
      // After a body, half a turn first (state 9).
      if (b.event === BRAIN_EVENT.body) setState(b, u, BRAIN_STATE.scanHalfTurn, host)
      else setState(b, u, BRAIN_STATE.patrolling, host)
      break
    }
    case BRAIN_STATE.scanHalfTurn:
      b.counter--
      if (evaluate(b, u, host) || b.counter > 0) break
      // MSGO_MOTOR_SETANG to its back, and back to calm, which turns it to `+0x6c`.
      host.face(u, u.angle + 180)
      setState(b, u, BRAIN_STATE.patrolling, host)
      break
    case BRAIN_STATE.shootingGround:
      if (evaluate(b, u, host) || --b.counter > 0) break
      setState(b, u, BRAIN_STATE.scanning, host)
      host.sound(u, BRAIN_SOUND.who)
      break
    case BRAIN_STATE.seekingFootprints:
      seekFootprint(b, u, host)
      evaluate(b, u, host)
      break
    case BRAIN_STATE.scanWalking:
      if (evaluate(b, u, host) || !(arrived(b, u) || reachedMaker(b, u, host))) break
      // Got there: at a footprint, the first time, on along it (FUN_004e0e00); else the four
      // sides.
      if (b.event === BRAIN_EVENT.footprint && !b.extended) followFootprint(b, u, host)
      else setState(b, u, BRAIN_STATE.scanFourSides, host)
      break
    case BRAIN_STATE.scanFourSides: {
      // `0x4e1376`: the counter goes down even if the evaluator acted.
      const acted = evaluate(b, u, host)
      b.counter--
      if (acted) break
      // On snow, a pending footprint of the last enemy it saw: it goes after it.
      if (host.onSnow(u) && b.pending && b.pending.owner === b.lastEnemy) takePending(b, u, host)
      if (b.counter > 0) break
      if (b.sides < SCAN_SIDES) {
        host.face(u, u.angle + SCAN_TURNS[b.sides]!)
        b.counter = SCAN_SIDE_TICKS
        b.sides++
        break
      }
      // Done: any pending footprint, then the pending noise or back to its patrol.
      b.event = BRAIN_EVENT.none
      if (b.pending) takePending(b, u, host)
      if (!takePendingNoise(b, u, host)) setState(b, u, BRAIN_STATE.backToPatrol, host)
      b.sides++
      break
    }
    case BRAIN_STATE.backToPatrol:
      // Back at its patrol, or sent there again (FUN_004e10a0).
      if (evaluate(b, u, host) || !arrived(b, u)) break
      if (gaveUp(b, u, b.returnPoint)) setState(b, u, BRAIN_STATE.backToPatrol, host)
      else setState(b, u, BRAIN_STATE.patrolling, host)
      break
  }
}

/**
 * State 0x11 of AcBap (FUN_004dea90, `0x4df0ca`): while `+0xe8`, the head turns to the footprint
 * (MSGO_VISTA_SETANGCABEZA, from the body's facing) and, once its 25 ticks are over,
 * MSGA_VIGILAR_ON, it stops, the body turns to it and it scans 100 more (`+0x88`); then calm.
 */
function seekFootprint(b: BrainState, u: Unit, host: BrainHost): void {
  b.counter--
  if (!b.footprintLook) {
    if (b.counter <= 0) setState(b, u, BRAIN_STATE.patrolling, host)
    return
  }
  const f = b.footprint
  if (!f) return
  const to = angleTo(u, f.x, f.y)
  if (u.vision) setHead(u.vision, to - u.angle, b.charisma)
  if (b.counter > 0) return
  watchOn(u)
  host.stop(u)
  host.face(u, to)
  b.footprintLook = false
  b.counter = SCAN_TICKS
}

/**
 * FUN_004de720, the sentry (the Banpe, `+0x178`), in calm: every 70 ticks (`+0x17c`, the first
 * time at once) it faces its home angle again if it is not exactly that, and, farther than 5
 * from home, walks straight back (MSGO_MOTOR_GOTO) and looks again in 7; either way it stops
 * smoking first.
 */
function keepPost(b: BrainState, u: Unit, host: BrainHost): void {
  if (!b.sentry || !b.home || --b.sentryClock >= 1) return
  b.sentryClock = SENTRY_TICKS
  if (u.angle !== b.home.angle) {
    b.smoke?.stop(u)
    host.face(u, b.home.angle)
  }
  if ((u.x - b.home.x) ** 2 + (u.y - b.home.y) ** 2 > SENTRY_REACH * SENTRY_REACH) {
    b.smoke?.stop(u)
    host.goTo(u, b.home.x, b.home.y)
    b.sentryClock = SENTRY_WALK_TICKS
  }
}

// A vehicle's motor and its physics, split as the game splits them: the motor all vehicles share
// (MotorVehiculo: a goal, a speed, forwards or backwards, and giving up), the simulator of each
// kind (SimLancha: the patrol boat's rudder and hull; SimBalsa: the raft's two paddles; SimAutoOrg:
// the truck's wheels) and its bumper (what stops its hull). Pure: the world owns the state, runs the physics' phases with `vehicleRules` and moves
// the unit with what `stepVehicle` returns. See docs/motor/vehiculos.md.

import { isWaterType, type Point } from './nav/navMesh'
import type { AttachedSound } from './sound'

/** The vehicles' simulators modelled, by kind. */
export type VehicleKind = 'boat' | 'raft' | 'car'

/**
 * The simulator a `.MOTOR` organ builds (its method 2): MotorLancha → MotorVehiculoLancha →
 * SimLancha; MotorBalsa → MotorVehiculoBalsa → SimBalsa; MotorAuto → MotorVehiculoAuto →
 * SimAutoOrg. Null: one that is not modelled yet (MotorTanque…).
 */
export function vehicleKind(organ: string): VehicleKind | null {
  const name = organ.toUpperCase()
  if (name === 'MOTORLANCHA') return 'boat'
  if (name === 'MOTORBALSA') return 'raft'
  return name === 'MOTORAUTO' ? 'car' : null
}

/** What a vehicle's rules look at in a sector of the SEC. */
export type SectorKind = { typeId: number; flags: number }

/** SEC flag 4, `NOTRANSITABLE`. */
const NOT_WALKABLE = 4

/**
 * What each kind of vehicle does with the walls, the pieces the physics' phases ask its
 * simulator and its bumper.
 */
export interface VehicleRules {
  /** The simulator's method 17: whether its centre may cross into a sector (phase 1). */
  enters(sector: SectorKind): boolean
  /**
   * The bumper's method 3: whether an edge into `neighbour` (null: none) stops the hull, which is
   * `height` tall, where the ground behind the edge is `rise` higher than in front of it.
   */
  stops(neighbour: SectorKind | null, rise: number, height: number): boolean
  /**
   * The simulator's method 19, told of every edge the hull touches: whether it is touching land
   * (`sim+0xd4`), which keeps it from turning on its next step.
   */
  touchesLand(sector: SectorKind, neighbour: SectorKind | null): boolean
  /** `motor+0x98`: what a point counts as reached within, squared, on top of the speed's. */
  tolerance: number
  /**
   * Motor method 36: backwards to a point more than REVERSE_ANGLE behind and nearer than this many
   * radii (the boat, the raft); null, the car's rule (`backwards`).
   */
  reverseRadii: number | null
  /** The simulator's method 16: the longest step, in radii; null, no limit. */
  maxStepRadii: number | null
}

/**
 * The patrol boat. SimLancha method 17 (FUN_0045ef30): any sector without flag 4. Its bumper,
 * ParachoquesDuroLancha method 3 (FUN_0045ed50): it stops at any edge but one into water
 * (sector types 1 and 3) without flag 4, with no heights. SimLancha method 19 (FUN_0045ec90): an
 * edge with land (a type other than 1 or 3) on either side. MotorVehiculoLancha's constructor
 * (FUN_00459020) sets the tolerance to 256, after MotorVehiculo's 64.
 */
const BOAT_RULES: VehicleRules = {
  enters: (sector) => (sector.flags & NOT_WALKABLE) === 0,
  stops: (neighbour) =>
    !neighbour || (neighbour.flags & NOT_WALKABLE) !== 0 || !isWaterType(neighbour.typeId),
  touchesLand: (sector, neighbour) =>
    !isWaterType(sector.typeId) || (neighbour !== null && !isWaterType(neighbour.typeId)),
  tolerance: 256,
  reverseRadii: 3,
  maxStepRadii: null,
}

/**
 * The raft. SimBalsa method 17 (FUN_0045d990): a sector of water (types 1 and 3) without flag 4.
 * Its bumper, ParachoquesDuroBalsa method 3 (FUN_0045d770): only an edge with no sector behind, or
 * one with flag 4, stops it; its hull goes over the shore. SimBalsa method 19 (FUN_0045db40): a
 * sector touched that is not water is the shore (`sim+0xcc`); an edge that stops it, a wall
 * (`sim+0xd0`, `wallHit`). The tolerance stays MotorVehiculo's 64 (MotorVehiculoBalsa's
 * constructor, FUN_00457250, does not change it). MotorVehiculoBalsa method 36 (FUN_00456bf0):
 * backwards within 4 radii (16·r², squared). SimBalsa method 16 (FUN_0045d540): a step at most
 * half the radius long.
 */
const RAFT_RULES: VehicleRules = {
  enters: (sector) => (sector.flags & NOT_WALKABLE) === 0 && isWaterType(sector.typeId),
  stops: (neighbour) => !neighbour || (neighbour.flags & NOT_WALKABLE) !== 0,
  touchesLand: (sector, neighbour) =>
    !isWaterType(sector.typeId) || (neighbour !== null && !isWaterType(neighbour.typeId)),
  tolerance: 64,
  reverseRadii: 4,
  maxStepRadii: 0.5,
}

/**
 * The truck. SimAutoOrg method 17 (FUN_0045cb00): a sector without flag 4 that is not water
 * (types 1 and 3). Its bumper, ParachoquesDuroAuto method 3 (FUN_0045c3e0): an edge with no
 * sector behind, with flag 4 or into water stops it, and so does one whose ground behind rises
 * more than 0.3 of its height (`+0x14`) or falls more than half of it (`+0x10`), both from
 * SimAutoOrg's constructor (FUN_0045c870, `.H` · 0.3 and · 0.5); going down onto a conveyor (type
 * 4, in no map of ours) does not. Its method 19 is SimBichoBase's (FUN_00435180): no flags. The
 * tolerance stays MotorVehiculo's 64 (MotorVehiculoAuto's constructor, FUN_00456160, keeps it).
 * SimAutoOrg method 16 (FUN_0045cdf0) only scales a step that turns more than its cap, which its
 * method 15 never leaves: no limit.
 */
const CAR_RULES: VehicleRules = {
  enters: (sector) => (sector.flags & NOT_WALKABLE) === 0 && !isWaterType(sector.typeId),
  stops: (neighbour, rise, height) =>
    !neighbour ||
    (neighbour.flags & NOT_WALKABLE) !== 0 ||
    isWaterType(neighbour.typeId) ||
    rise > CAR_CLIMB * height ||
    rise < -CAR_DROP * height,
  touchesLand: () => false,
  tolerance: 64,
  reverseRadii: null,
  maxStepRadii: null,
}

/** SimAutoOrg's constructor (FUN_0045c870): what its bumper lets it climb and drop, by its height. */
const CAR_CLIMB = 0.3
const CAR_DROP = 0.5

export function vehicleRules(kind: VehicleKind): VehicleRules {
  return { boat: BOAT_RULES, raft: RAFT_RULES, car: CAR_RULES }[kind]
}

/** MotorVehiculo's constructor (FUN_00458100): the speed of a new point without `.VELMAX`. */
export const DEFAULT_MAX_SPEED = 5

export interface VehicleParams {
  kind: VehicleKind
  /** `.VELMAX` (`motor+0xb4`): the speed a new point starts at. */
  maxSpeed: number
  /** The body's radius (`bicho+0x54`, `shapeRadius`): a polygon's farthest vertex. */
  radius: number
  /**
   * The hull: the `.VOLCOLISION` polygon, its vertices relative to the vehicle's point before
   * turning by its angle. Empty: a round body of `radius`.
   */
  hull: readonly Point[]
  /** The sequence it is drawn with (the boat's LANCHA): it has no walking or standing ones. */
  sequence: string
  /**
   * `.WAV`: its motor's sound (`motor+0x6c`, FUN_005d72c0), by its code in the effects' table
   * (the boat's CAMN). Null: it makes none.
   */
  sound: string | null
  /** The car's `.ANGREV` (`motor+0xcc`): CAR_REVERSE_ANGLE if not given. */
  reverseAngle?: number
  /** The car's `.CAPGIRO`: CAR_TURN_CAP if not given. */
  turnCap?: { gain: number; min: number; max: number }
}

/** MotorVehiculoAuto's constructor (FUN_00456160): `.ANGREV`… */
export const CAR_REVERSE_ANGLE = 150
/**
 * …and `.CAPGIRO` (`motor+0xc4` 1, `+0xc8` 0, `+0xc0` 10), which method 2 (FUN_00455890) hands to
 * SimAutoOrg (`sim+0xb8`, `+0xbc`, `+0xc0`, FUN_0045c2e0).
 */
export const CAR_TURN_CAP = { gain: 1, min: 0, max: 10 } as const
/**
 * SimAutoOrg method 15 (FUN_0045cb40): the share of the new step in the one taken (FUN_00434fb0
 * with 0.3), and the most it slides sideways in a tick.
 */
const CAR_STEP_BLEND = 0.3
const CAR_SLIDE = 1

/** SimLancha's constructor (FUN_0045edc0): the most rudder asked (`sim+0xc0`)… */
export const BOAT_MAX_RUDDER = 50
/** …and the most it turns in a tick (`sim+0xc4`). */
export const BOAT_RUDDER_RATE = 22.5
/** Motor method 36: backwards to a point more than this many degrees behind (`reverseRadii`). */
export const REVERSE_ANGLE = 135
/** SimBalsa's constructor (FUN_0045d820): the most a paddle pushes (`sim+0xb4`). */
export const RAFT_MAX_PADDLE = 5
/**
 * SimBalsa method 15 (FUN_0045dc90): what is kept of the last step, afloat or touching the shore;
 * and the share of the turn the shore leaves.
 */
export const RAFT_GLIDE = 0.8
export const RAFT_SHORE_GLIDE = 0.5
export const RAFT_SHORE_TURN = 0.75
/**
 * MotorVehiculoBalsa method 38 (FUN_00456e60): the rowing is heard from this displacement in a
 * tick (squared) and at its loudest from this one; in between, (d − 1) / 9 of it.
 */
const ROWING_FROM = 1
const ROWING_FULL = 100
/**
 * Motor method 29 (FUN_0045b9f0): two steps, or two turns, one after the other whose product is
 * below this (the double of `0x6df810`) go opposite ways.
 */
const REVERSAL = -0.1
/** MotorVehiculo method 16: it gives up with more than this many reversals in the last 8 ticks. */
const REVERSALS_TO_GIVE_UP = 2
/**
 * FUN_00434fb0, called by SimLancha method 15 with the float 0.1: the share of the new step in the
 * one taken; the rest is the last tick's.
 */
const STEP_BLEND = 0.1
/** MotorVehiculo method 38: the motor's sound while it moves (the float at 0x6dc8b8)… */
export const ENGINE_VOLUME = 0.75
/** …and the ticks it takes to fade out once it stops (`motor+0x8c`). */
export const ENGINE_FADE_TICKS = 8
/** Up to this count of the organ's ticks (`motor+0x20`) the sound is silent. */
const ENGINE_SILENT_TICKS = 2

/** MotorVehiculo's state (`motor+0xb8`): stopped, forwards to the point, backwards to it. */
export type VehicleDrive = 0 | 2 | 3

/** Where a body is and faces (degrees, 0 east, clockwise). */
export interface Pose {
  x: number
  y: number
  angle: number
}

export interface VehicleState extends VehicleParams {
  drive: VehicleDrive
  /** It has a goal (`motor+0xa0`): set by MSGO_MOTOR_GOTO, cleared by MSGO_MOTOR_PARAR. */
  hasGoal: boolean
  /** The goal asked (`motor+0xa4`), null before the first. */
  goal: [number, number] | null
  /** The point it drives to (`motor+0x60`): the goal, or where it gave up. */
  target: [number, number] | null
  /** The speed asked (`motor+0x58`): MSGO_MOTOR_SETVEL, or VELMAX on a new point. */
  speed: number
  /** It gave up on its goal (`motor+0x9c`). */
  gaveUp: boolean
  /** The last point reported reached (MSGA_MOTOR_PUNTOALCANZADO), null none. */
  reached: [number, number] | null
  /** The last goal reported unreachable (MSGA_MOTOR_DESTINOINALCANZABLE), null none. */
  unreachable: [number, number] | null
  /**
   * Where it was at the start of the last two ticks (`motor+0x24…+0x30` and `+0x34…+0x40`,
   * motor method 28): null before the first.
   */
  history: { last: Pose; before: Pose } | null
  /** `motor+0x4c`: one bit a tick, set when its step went the opposite way to the one before. */
  reversals: number
  /** `motor+0x50`: the same for its turn. */
  turnReversals: number
  /**
   * `motor+0x5c`: the way to the point when it was given (MSGO_MOTOR_GOTO), or the angle
   * MSGO_MOTOR_SETANG asks. The car turns towards it (degrees).
   */
  bearing: number
  /**
   * What MotorVehiculoAuto method 37 (FUN_00455a00) asks SimAutoOrg this tick (FUN_0045ca00 →
   * FUN_004354e0, into the inertias): a displacement and a turn. Null: nothing.
   */
  carAsk: { dx: number; dy: number; turn: number } | null
  /** SimLancha `+0xcc`: the rudder asked, ±BOAT_MAX_RUDDER degrees. */
  rudderAsked: number
  /** SimLancha `+0xbc`: the rudder, degrees; it turns towards `rudderAsked`. */
  rudder: number
  /** SimLancha `+0xd0`: the speed asked this tick, taken (and set to 0) by its tick. */
  speedAsked: number
  /**
   * SimLancha `+0xd4`: its hull touched land on the last step; the next one does not turn. SimBalsa
   * `+0xcc`: it touched the shore; the next step keeps less of the last one and turns less.
   */
  landTouched: boolean
  /** SimBalsa `+0xd0`: it ran into a wall on the last step; the next one starts from still. */
  wallHit: boolean
  /** SimBalsa: the paddles asked this tick (FUN_0045d1b0), taken (and set to 0) by its tick. */
  paddles: { left: number; right: number }
  /**
   * MotorVehiculoBalsa `+0xec`: somebody is at its helm (MSGO_ENTRAOSALE_DE_HABITACULO): only
   * then is the rowing heard.
   */
  pilot: boolean
  /**
   * The step the physics left on the last tick (`sim+0x90`, `+0x94`, copied from the step by the
   * simulator's method 10): what the next step keeps nine tenths of.
   */
  lastStep: { dx: number; dy: number }
  /** `motor+0x20`: the ticks its organ has run (OrganoMotor method 4 adds one after each). */
  ticks: number
  /** `motor+0x1c` bit 2: forwards or backwards on its last tick. */
  moving: boolean
  /** `motor+0x8c`: what is left of the fade of its sound, in ticks. */
  fade: number
  /** Its sound object is on (`+0x1c`, FUN_005d8570), and at what volume (`+0`). */
  soundOn: boolean
  soundVolume: number
}

export function createVehicle(params: VehicleParams): VehicleState {
  return {
    ...params,
    drive: 0,
    hasGoal: false,
    goal: null,
    target: null,
    speed: params.maxSpeed,
    gaveUp: false,
    reached: null,
    unreachable: null,
    history: null,
    reversals: 0,
    turnReversals: 0,
    bearing: 0,
    carAsk: null,
    rudderAsked: 0,
    rudder: 0,
    speedAsked: 0,
    landTouched: false,
    wallHit: false,
    paddles: { left: 0, right: 0 },
    pilot: false,
    lastStep: { dx: 0, dy: 0 },
    ticks: 0,
    moving: false,
    fade: 0,
    soundOn: false,
    // MotorVehiculo's constructor (FUN_00458100) makes it at 0.75 and off.
    soundVolume: ENGINE_VOLUME,
  }
}

/** Its motor's sound as it is now (motor method 38), null when off or without one. */
export function vehicleSound(v: VehicleState): AttachedSound | null {
  return v.sound !== null && v.soundOn ? { effect: v.sound, volume: v.soundVolume } : null
}

/**
 * MotorVehiculo method 38 (FUN_00457f10), the motor's sound, at the end of each of its ticks
 * once it is at the body's place (FUN_005d7300). Moving, it is on at ENGINE_VOLUME (silent in the
 * organ's first ticks) and the fade starts again at ENGINE_FADE_TICKS; stopped, it loses an
 * eighth of ENGINE_VOLUME a tick and, at nothing, goes off. Without a `.WAV`, its sound object
 * has no code and never comes on (FUN_005d8570).
 */
function engineSound(v: VehicleState): void {
  const heard = v.ticks > ENGINE_SILENT_TICKS
  if (v.moving) {
    v.soundVolume = heard ? ENGINE_VOLUME : 0
    v.soundOn = v.sound !== null
    v.fade = ENGINE_FADE_TICKS
    return
  }
  v.fade = Math.min(v.fade, ENGINE_FADE_TICKS)
  if (heard && v.fade >= 1) {
    v.fade -= 1
    v.soundVolume = (v.fade * ENGINE_VOLUME) / ENGINE_FADE_TICKS
    return
  }
  v.fade = 0
  v.soundOn = false
}

/**
 * MotorVehiculoBalsa method 38 (FUN_00456e60), instead of MotorVehiculo's: the rowing (REMA) is on
 * only with somebody at the helm and SimBalsa as its simulator, and the raft moved at least
 * ROWING_FROM in its last tick (from where its motor kept it, `motor+0x24`, to where it is now);
 * its volume is ENGINE_VOLUME, times (d − 1) / 9 below ROWING_FULL (squared). The effect of a
 * current on the displacement is not modelled (no SEC has one).
 */
function rowingSound(v: VehicleState, body: Pose): void {
  const last = v.history?.last
  let on = v.pilot && last !== undefined
  let share = 1
  if (on && last) {
    const d2 = (body.x - last.x) ** 2 + (body.y - last.y) ** 2
    if (d2 < ROWING_FROM) on = false
    else if (d2 < ROWING_FULL) share = (Math.sqrt(d2) - 1) / 9
  }
  v.soundVolume = share * ENGINE_VOLUME
  v.soundOn = on && v.sound !== null
}

/** Into [−180, 180), as FUN_0045e8f0 (and the motor's FUN_00458c70). */
export function wrap180(deg: number): number {
  return deg - 360 * Math.floor(deg / 360 + 0.5)
}

const DEG = 180 / Math.PI

/**
 * MSGO_MOTOR_GOTO (MotorVehiculo method 20, FUN_004582e0): with a goal, the same goal again
 * (1e-6 apart, squared) changes nothing; a stopped vehicle stays stopped, also after giving up.
 * Otherwise the point is both its goal and what it drives to, at VELMAX, forwards or, if method
 * 36 says so, backwards; the way to it from here (FUN_0041efc0) is its bearing (`+0x5c`).
 */
export function vehicleGoTo(v: VehicleState, body: Pose, x: number, y: number): void {
  if (v.hasGoal && v.goal) {
    const dx = v.goal[0] - x
    const dy = v.goal[1] - y
    if (dx * dx + dy * dy < 1e-6) return
  }
  v.goal = [x, y]
  v.target = [x, y]
  v.bearing = Math.atan2(y - body.y, x - body.x) * DEG
  v.speed = v.maxSpeed
  v.gaveUp = false
  v.hasGoal = true
  v.reached = null
  v.unreachable = null
  v.drive = backwards(v, body, x, y) ? 3 : 2
}

/** MSGO_MOTOR_SETVEL (method 17, FUN_00457db0). */
export function vehicleSetSpeed(v: VehicleState, speed: number): void {
  v.speed = speed
}

/**
 * MSGO_MOTOR_PARAR (method 23, FUN_00457e10): no goal, and stopped (with no message, as it no
 * longer has a goal). The same point then starts it again.
 */
export function vehicleStop(v: VehicleState): void {
  v.hasGoal = false
  if (v.drive !== 0) halt(v)
}

/**
 * FUN_00457cb0 with 0: stopped. Having given up on a goal, it reports it unreachable
 * (MSGA_MOTOR_DESTINOINALCANZABLE, with the goal).
 */
function halt(v: VehicleState): void {
  v.drive = 0
  if (v.hasGoal && v.gaveUp && v.goal) v.unreachable = [v.goal[0], v.goal[1]]
}

/**
 * Motor method 36, MotorVehiculoLancha's (FUN_00458d30) and MotorVehiculoBalsa's (FUN_00456bf0):
 * the point is more than REVERSE_ANGLE degrees from where it faces and nearer than its kind's
 * `reverseRadii` radii. MotorVehiculoAuto's (FUN_00455f10): more than its `.ANGREV` from where it
 * faces and farther than half its radius (0.25·r², squared).
 */
function backwards(v: VehicleState, body: Pose, x: number, y: number): boolean {
  const dx = x - body.x
  const dy = y - body.y
  const turn = wrap180(Math.atan2(dy, dx) * DEG - body.angle)
  const radii = vehicleRules(v.kind).reverseRadii
  if (radii === null) {
    const reverse = v.reverseAngle ?? CAR_REVERSE_ANGLE
    return Math.abs(turn) > reverse && dx * dx + dy * dy > 0.25 * v.radius * v.radius
  }
  const near = radii * v.radius
  return Math.abs(turn) > REVERSE_ANGLE && dx * dx + dy * dy < near * near
}

/** Bits set in the lowest byte, as FUN_0045a510 counts them (the motor passes it a byte). */
function bitsInByte(value: number): number {
  let n = 0
  for (let b = value & 0xff; b; b >>= 1) n += b & 1
  return n
}

/** One tick's movement: the step and the turn (degrees, clockwise). */
export interface VehicleStep {
  dx: number
  dy: number
  turn: number
}

/**
 * One tick, up to the physics: the motor (MotorVehiculo method 16, FUN_00458440), then the
 * simulator (SimLancha methods 9 and 15, which `FUN_004406a0` calls in that order before moving
 * it). ASSUMPTION: the motor's tick runs before the simulator's, in the same tick. The raft's
 * motor asks for two paddles instead of a rudder (`askPaddles`), its sound is the rowing
 * (`rowingSound`) and its simulator is SimBalsa (`raftStep`); the rest is the same.
 *
 * Motor. Without a goal it stops and asks nothing. With one, more than two reversals of its step
 * or of its turn in the last 8 ticks (`motor+0x4c`, `+0x50`) make it give up: the point it drives
 * to becomes where it is. Driving, nearer than √(v² + tolerance) to its point it reports it
 * reached (if it did not give up) and stops. Otherwise MotorVehiculoLancha method 37
 * (FUN_00458e10) asks the simulator for the turn to the point and the speed: backwards, the speed
 * negative and the turn from the stern (+180°). SimLancha's FUN_0045e960 clamps the rudder asked
 * to ±BOAT_MAX_RUDDER and the speed to ±the radius. Last, its sound (method 38, `engineSound`),
 * and its organ counts the tick.
 *
 * Simulator. Its tick starts by keeping where the body is (motor method 28, from FUN_00435980).
 * It takes the speed asked as it is (nothing asked: 0), the rudder turns towards the one asked,
 * BOAT_RUDDER_RATE degrees at most, and FUN_0045ea80 moves the hull as a bicycle of wheelbase
 * L = radius / 4: it turns ω = v·sin δ·cos δ / L and goes v·cos² δ along its facing turned by
 * ω / 2. After touching land (`landTouched`) it leaves the turn as it found it: a local of
 * FUN_0045efd0 that nothing in it sets, where SimLancha method 13, called just before, has
 * pushed the integer 15 (DEDUCED from the stack: 2·10⁻⁴⁴ degrees, no turn).
 *
 * That displacement goes into the body's inertias (`sim+0x3c`, ISimInercias), and FUN_00435110
 * (FUN_00437d00) makes the step of it: with no forces on the body, the displacement itself (one
 * under 0.01 long, none). Then FUN_00434fb0 keeps nine tenths of the last tick's step
 * (`lastStep`) and adds a tenth of this one, unless the body was hit by another this tick
 * (`sim+0xa0`, SimBichoBase method 21; not modelled). The turn is the bicycle's.
 */
export function stepVehicle(v: VehicleState, body: Pose): VehicleStep {
  const rules = vehicleRules(v.kind)
  // Stopped for want of a goal, the motor's tick ends there, without its sound.
  let sounds = true
  if (!v.hasGoal) {
    if (v.drive !== 0) {
      halt(v)
      sounds = false
    }
  } else if (
    bitsInByte(v.reversals) > REVERSALS_TO_GIVE_UP ||
    bitsInByte(v.turnReversals) > REVERSALS_TO_GIVE_UP
  ) {
    v.target = [body.x, body.y]
    v.gaveUp = true
  }
  // The state, as the tick finds it: moving even on the tick it reaches its point.
  if (sounds) v.moving = v.drive !== 0
  if (v.hasGoal && v.drive !== 0 && v.target) {
    const dx = v.target[0] - body.x
    const dy = v.target[1] - body.y
    if (dx * dx + dy * dy < v.speed * v.speed + rules.tolerance) {
      if (!v.gaveUp) v.reached = [v.target[0], v.target[1]]
      halt(v)
    } else if (v.kind === 'raft') askPaddles(v, body, dx, dy)
    else if (v.kind === 'car') askWheels(v, body, dx, dy)
    else {
      let turn = wrap180(Math.atan2(dy, dx) * DEG - body.angle)
      let speed = v.speed
      if (v.drive === 3) {
        speed = -speed
        turn = wrap180(turn + 180)
      }
      v.rudderAsked = Math.max(-BOAT_MAX_RUDDER, Math.min(BOAT_MAX_RUDDER, turn))
      v.speedAsked = Math.max(-v.radius, Math.min(v.radius, speed))
    }
  }
  if (sounds) {
    if (v.kind === 'raft') rowingSound(v, body)
    else engineSound(v)
  }
  v.ticks += 1

  const here = { x: body.x, y: body.y, angle: body.angle }
  v.history = { last: here, before: v.history?.last ?? here }

  if (v.kind === 'raft') return raftStep(v, body)
  return v.kind === 'car' ? carStep(v, body) : boatStep(v, body)
}

/**
 * MotorVehiculoAuto method 37 (FUN_00455a00), with what the motor's tick hands it: the way to
 * the point from here, and the turn from its facing to its bearing (`motor+0x5c`, [−180, 180)).
 * It asks SimAutoOrg for a displacement of the speed asked along that way, the same backwards,
 * and the turn; backwards, the turn to have its back to the bearing (+180°).
 */
function askWheels(v: VehicleState, body: Pose, dx: number, dy: number): void {
  const way = Math.atan2(dy, dx)
  let turn = wrap180(v.bearing - body.angle)
  if (v.drive === 3) turn = wrap180(turn + 180)
  v.carAsk = { dx: Math.cos(way) * v.speed, dy: Math.sin(way) * v.speed, turn }
}

/**
 * SimAutoOrg method 15 (FUN_0045cb40). What was asked goes into the inertias, and FUN_00435110
 * (FUN_00437d00) makes the step of it (none under 0.01 long), with its turn; FUN_00434fb0 keeps
 * seven tenths of the last tick's step and adds three tenths of this one (CAR_STEP_BLEND). Its
 * turn is capped by how far it goes (`.CAPGIRO`): `gain` degrees for each unit of the step (none
 * under `min`), at most `max`. Last, the step is taken along its new facing (its angle `sim+0x34`
 * + the turn): it slides sideways CAR_SLIDE at most. Nothing asked, it rolls on, slower each
 * tick, and does not turn. MotorVehiculoAuto's tick (FUN_00455e90) clearing the inertias after
 * running into another body (method 34, FUN_00455b80) is not modelled: hulls do not meet bodies.
 */
function carStep(v: VehicleState, body: Pose): VehicleStep {
  const ask = v.carAsk ?? { dx: 0, dy: 0, turn: 0 }
  v.carAsk = null
  let { dx, dy } = ask
  if (dx * dx + dy * dy <= 0.0001) dx = dy = 0
  dx = (1 - CAR_STEP_BLEND) * v.lastStep.dx + CAR_STEP_BLEND * dx
  dy = (1 - CAR_STEP_BLEND) * v.lastStep.dy + CAR_STEP_BLEND * dy
  const cap = v.turnCap ?? CAR_TURN_CAP
  let most = Math.hypot(dx, dy)
  if (most < cap.min) most = 0
  most = Math.min(cap.gain * most, cap.max)
  const turn = Math.max(-most, Math.min(most, ask.turn))
  const facing = (body.angle + turn) / DEG
  const cos = Math.cos(facing)
  const sin = Math.sin(facing)
  const ahead = cos * dx + sin * dy
  const aside = Math.max(-CAR_SLIDE, Math.min(CAR_SLIDE, cos * dy - sin * dx))
  return { dx: ahead * cos - aside * sin, dy: ahead * sin + aside * cos, turn }
}

/**
 * MotorVehiculoBalsa method 37 (FUN_00456d10): the turn to the point (none within 2 of it) and
 * VELMAX, always (not the speed asked: that one only says when the point is reached); backwards,
 * the speed negative and the turn from the stern. The two paddles push the speed less and more
 * than k = radius · turn (in radians): L = v − k, R = v + k, and FUN_0045d1b0 scales both down so
 * that neither is above RAFT_MAX_PADDLE.
 */
function askPaddles(v: VehicleState, body: Pose, dx: number, dy: number): void {
  let turn = dx * dx + dy * dy > 4 ? wrap180(Math.atan2(dy, dx) * DEG - body.angle) : 0
  let speed = v.maxSpeed
  if (v.drive === 3) {
    speed = -speed
    turn = wrap180(turn + 180)
  }
  const k = (v.radius * turn) / DEG
  let left = speed - k
  let right = speed + k
  const most = Math.max(Math.abs(left), Math.abs(right))
  if (most > RAFT_MAX_PADDLE) {
    left *= RAFT_MAX_PADDLE / most
    right *= RAFT_MAX_PADDLE / most
  }
  v.paddles = { left, right }
}

/**
 * SimBalsa's tick (FUN_0045d440, which takes the paddles asked and clears them) and method 15
 * (FUN_0045dc90). The last step the physics left (`lastStep`) glides on: none after a wall,
 * RAFT_SHORE_GLIDE of it touching the shore, RAFT_GLIDE otherwise, and nothing under 0.01. The
 * paddles (FUN_0045d330) turn it ω = (R − L) / (2·radius) radians (RAFT_SHORE_TURN of it at the
 * shore) and push it (L + R) / 2 ahead, along its facing. FUN_00437d00 adds the push to the glide
 * only as far as the glide does not already go that way: with p the push and g the glide, if
 * g·p < |p|², g + (1 − g·p / |p|²)·p (a push under 0.01 long, nothing). The step's length is
 * capped by the physics (method 16, `maxStepRadii`). The flags of the shore and the wall are the
 * last step's (method 19), and are cleared for the next one.
 */
function raftStep(v: VehicleState, body: Pose): VehicleStep {
  let { dx, dy } = v.lastStep
  if (v.wallHit) dx = dy = 0
  else {
    const glide = v.landTouched ? RAFT_SHORE_GLIDE : RAFT_GLIDE
    dx *= glide
    dy *= glide
    if (dx * dx + dy * dy < 0.0001) dx = dy = 0
  }
  const { left, right } = v.paddles
  v.paddles = { left: 0, right: 0 }
  let turn = v.radius > 0 ? ((right - left) / (2 * v.radius)) * DEG : 0
  if (v.landTouched) turn *= RAFT_SHORE_TURN
  const ahead = 0.5 * (left + right)
  const facing = body.angle / DEG
  const px = Math.cos(facing) * ahead
  const py = Math.sin(facing) * ahead
  const p2 = px * px + py * py
  if (p2 > 0.0001) {
    const along = dx * px + dy * py
    if (along < p2) {
      const k = 1 - along / p2
      dx += k * px
      dy += k * py
    }
  }
  v.landTouched = false
  v.wallHit = false
  return { dx, dy, turn }
}

/** SimLancha (methods 9 and 15): its rudder and its hull, as `stepVehicle` says. */
function boatStep(v: VehicleState, body: Pose): VehicleStep {
  const speed = v.speedAsked
  v.speedAsked = 0
  const toward = wrap180(v.rudderAsked - v.rudder)
  v.rudder = wrap180(v.rudder + Math.max(-BOAT_RUDDER_RATE, Math.min(BOAT_RUDDER_RATE, toward)))

  const rudder = v.rudder / DEG
  const cos = Math.cos(rudder)
  const sin = Math.sin(rudder)
  const wheelbase = v.radius * 0.25
  const turn = !v.landTouched && wheelbase > 0 ? ((sin * cos * speed) / wheelbase) * DEG : 0
  v.landTouched = false
  const ahead = cos * cos * speed
  const facing = (body.angle + turn * 0.5) / DEG
  let dx = Math.cos(facing) * ahead
  let dy = Math.sin(facing) * ahead
  if (dx * dx + dy * dy <= 0.0001) dx = dy = 0
  return {
    dx: (1 - STEP_BLEND) * v.lastStep.dx + STEP_BLEND * dx,
    dy: (1 - STEP_BLEND) * v.lastStep.dy + STEP_BLEND * dy,
    turn,
  }
}

/**
 * The end of the tick, after the physics (SimBichoTerrestreBase method 10, FUN_00435d80): it keeps
 * the step the physics left, `step` (the corrected one if it moved, the one asked if it did not),
 * and motor method 29 (FUN_0045b9f0) adds one more bit to each of its records of reversals, set
 * when this tick's displacement (or turn) and the last one's multiply to less than REVERSAL. The
 * angles are the body's, in [0, 360) (FUN_00616e70 folds them as it stores them): crossing 0°
 * counts as a turn the other way.
 */
export function settleVehicle(v: VehicleState, body: Pose, step: { dx: number; dy: number }): void {
  v.lastStep = { dx: step.dx, dy: step.dy }
  if (!v.history) return
  const { last, before } = v.history
  const moved = (last.x - before.x) * (body.x - last.x) + (last.y - before.y) * (body.y - last.y)
  const turn = (last.angle - before.angle) * (body.angle - last.angle)
  v.reversals = ((v.reversals << 1) | (moved < REVERSAL ? 1 : 0)) >>> 0
  v.turnReversals = ((v.turnReversals << 1) | (turn < REVERSAL ? 1 : 0)) >>> 0
}

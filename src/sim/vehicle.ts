// A vehicle's motor and its physics, split as the game splits them: the motor all vehicles share
// (MotorVehiculo: a point, a speed, forwards or backwards) and the simulator of each kind (for now
// SimLancha: the patrol boat's rudder and hull). Pure: the world owns the state and moves the unit
// with what `stepVehicle` returns. See docs/motor/vehiculos.md.

/** The vehicles' simulators modelled, by kind. */
export type VehicleKind = 'boat'

/**
 * The simulator a `.MOTOR` organ builds (its method 2): MotorLancha → MotorVehiculoLancha →
 * SimLancha. Null: one that is not modelled yet (MotorAuto, MotorTanque…).
 */
export function vehicleKind(organ: string): VehicleKind | null {
  return organ.toUpperCase() === 'MOTORLANCHA' ? 'boat' : null
}

export interface VehicleParams {
  kind: VehicleKind
  /** `.VELMAX` (`motor+0xb4`): the speed a new point starts at. */
  maxSpeed: number
  /** The body's radius (`bicho+0x54`, `shapeRadius`): a polygon's farthest vertex. */
  radius: number
  /** The sequence it is drawn with (the boat's LANCHA): it has no walking or standing ones. */
  sequence: string
}

/** SimLancha's constructor (FUN_0045edc0): the most rudder asked (`sim+0xc0`)… */
export const BOAT_MAX_RUDDER = 50
/** …and the most it turns in a tick (`sim+0xc4`). */
export const BOAT_RUDDER_RATE = 22.5
/** MotorVehiculoLancha method 36: backwards to a point more than this many degrees behind… */
export const REVERSE_ANGLE = 135
/** …and less than this many radii away. */
export const REVERSE_RADII = 3

/** MotorVehiculo's state (`motor+0xb8`): stopped, forwards to the point, backwards to it. */
export type VehicleDrive = 0 | 2 | 3

export interface VehicleState extends VehicleParams {
  drive: VehicleDrive
  /** The point (`motor+0x60`), null before the first. */
  target: [number, number] | null
  /** The speed asked (`motor+0x58`): MSGO_MOTOR_SETVEL, or VELMAX on a new point. */
  speed: number
  /** The last point reported reached (MSGA_MOTOR_PUNTOALCANZADO), null none. */
  reached: [number, number] | null
  /** SimLancha `+0xcc`: the rudder asked, ±BOAT_MAX_RUDDER degrees. */
  rudderAsked: number
  /** SimLancha `+0xbc`: the rudder, degrees; it turns towards `rudderAsked`. */
  rudder: number
  /** SimLancha `+0xd0`: the speed asked this tick, taken (and set to 0) by its tick. */
  speedAsked: number
}

export function createVehicle(params: VehicleParams): VehicleState {
  return {
    ...params,
    drive: 0,
    target: null,
    speed: params.maxSpeed,
    reached: null,
    rudderAsked: 0,
    rudder: 0,
    speedAsked: 0,
  }
}

/** Into [−180, 180), as FUN_0045e8f0 (and the motor's FUN_00458c70). */
export function wrap180(deg: number): number {
  return deg - 360 * Math.floor(deg / 360 + 0.5)
}

const DEG = 180 / Math.PI

/** Where a body is and faces (degrees, 0 east, clockwise). */
export interface Pose {
  x: number
  y: number
  angle: number
}

/**
 * MSGO_MOTOR_GOTO (MotorVehiculo method 20, FUN_004582e0): a point other than the last one
 * (1e-6 apart, squared) starts again at VELMAX, forwards or, if method 36 says so, backwards. The
 * same point again changes nothing: a stopped vehicle stays stopped.
 */
export function vehicleGoTo(v: VehicleState, body: Pose, x: number, y: number): void {
  if (v.target) {
    const dx = v.target[0] - x
    const dy = v.target[1] - y
    if (dx * dx + dy * dy < 1e-6) return
  }
  v.target = [x, y]
  v.speed = v.maxSpeed
  v.reached = null
  v.drive = backwards(v, body, x, y) ? 3 : 2
}

/** MSGO_MOTOR_SETVEL (method 17, FUN_00457db0). */
export function vehicleSetSpeed(v: VehicleState, speed: number): void {
  v.speed = speed
}

/** MSGO_MOTOR_PARAR: stopped (FUN_00457cb0 with 0), its point kept. */
export function vehicleStop(v: VehicleState): void {
  v.drive = 0
}

/**
 * MotorVehiculoLancha method 36 (FUN_00458d30): the point is more than REVERSE_ANGLE degrees from
 * where it faces and nearer than REVERSE_RADII radii.
 */
function backwards(v: VehicleState, body: Pose, x: number, y: number): boolean {
  const dx = x - body.x
  const dy = y - body.y
  const turn = wrap180(Math.atan2(dy, dx) * DEG - body.angle)
  const near = REVERSE_RADII * v.radius
  return Math.abs(turn) > REVERSE_ANGLE && dx * dx + dy * dy < near * near
}

/** One tick's movement: the step and the turn (degrees, clockwise). */
export interface VehicleStep {
  dx: number
  dy: number
  turn: number
}

/**
 * One tick: the motor (MotorVehiculo method 16, FUN_00458440), then the simulator.
 *
 * Motor, driving: nearer than its speed to the point (`d² < v²`; `motor+0x98` is taken as 0) it
 * reports it reached and stops. Otherwise MotorVehiculoLancha method 37 (FUN_00458e10) asks the
 * simulator for the turn to the point and the speed: backwards, the speed negative and the turn
 * from the stern (+180°). SimLancha's FUN_0045e960 clamps the rudder asked to ±BOAT_MAX_RUDDER and
 * the speed to ±the radius.
 *
 * Simulator (SimLancha method 9, FUN_0045eba0, then method 15, FUN_0045efd0): it takes the speed
 * asked as it is (nothing asked: 0), the rudder turns towards the one asked, BOAT_RUDDER_RATE
 * degrees at most, and FUN_0045ea80 moves the hull as a bicycle of wheelbase L = radius / 4:
 * it turns ω = v·sin δ·cos δ / L and goes v·cos² δ along its facing turned by ω / 2.
 * ASSUMPTION: the simulator's tick runs after the motor's, in the same tick.
 */
export function stepVehicle(v: VehicleState, body: Pose): VehicleStep {
  if (v.drive !== 0 && v.target) {
    const dx = v.target[0] - body.x
    const dy = v.target[1] - body.y
    if (dx * dx + dy * dy < v.speed * v.speed) {
      v.reached = [v.target[0], v.target[1]]
      v.drive = 0
    } else {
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

  const speed = v.speedAsked
  v.speedAsked = 0
  const toward = wrap180(v.rudderAsked - v.rudder)
  v.rudder = wrap180(v.rudder + Math.max(-BOAT_RUDDER_RATE, Math.min(BOAT_RUDDER_RATE, toward)))

  const rudder = v.rudder / DEG
  const cos = Math.cos(rudder)
  const sin = Math.sin(rudder)
  const wheelbase = v.radius * 0.25
  const turn = wheelbase > 0 ? ((sin * cos * speed) / wheelbase) * DEG : 0
  const ahead = cos * cos * speed
  const facing = (body.angle + turn * 0.5) / DEG
  return { dx: Math.cos(facing) * ahead, dy: Math.sin(facing) * ahead, turn }
}

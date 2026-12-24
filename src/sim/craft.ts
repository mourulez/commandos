// What a vehicle the commandos get into keeps of them (docs/motor/vehiculos.md, "Subir y bajar"):
// its seats, who sits in each and who drives (ClassAcPilotaje, its "habitáculo"), and the rules
// of ClassAcUsaHabitaculo and ClassAUUsarVehiculo for getting in and out. Pure: the world owns
// the state, moves the vehicle and its passengers.

import { createVehicle, type VehicleParams, type VehicleState } from './vehicle'

/** `.TIPOVEH` and `acUsaHab .HABILIDAD` (FUN_0051cb60, FUN_00537100): the kinds of vehicle. */
export const CRAFT_TYPE = {
  land: 1,
  water: 2,
  air: 4,
  raft: 8,
  staticGun: 0x10,
  cabin: 0x20,
} as const

/**
 * The bits of a vehicle's use mask its acPilotaje turns on and off (`elemento+0x23c`), and of a
 * commando's that auUsarVehiculo adds (`comando+0x304`): its kind's (`+0x64`, 4 for AGUA and
 * BALSA, 2 for the others) while the driver's seat is free, and 8 while any seat is.
 */
export const CRAFT_USE = { land: 0x2, water: 0x4, seat: 0x8, staticGun: 0x10 } as const
/** The bits a plain tap gets a commando into a vehicle by. */
export const BOARD_USE = CRAFT_USE.land | CRAFT_USE.water | CRAFT_USE.seat | CRAFT_USE.staticGun
/** The bit of ACZODIAC's use mask (static): what lets the diving suit take a commando out. */
export const DIVE_OUT_USE = 0x2000

/** One seat (`.INFO`, a record of `0x50`). */
export interface SeatParams {
  /** `.ENTRADA` (`+0x40`): where it sits, from the vehicle's point before turning by its angle. */
  entry: readonly [number, number, number]
  /** `.PINTABLE` (`+0`): drawn on an open vehicle (acVehDescubierto). */
  drawn: boolean
  /** `.ANIMACION` (`+4`): the passenger's sequence while it sits; null: none given. */
  animation: string | null
  /** `.ANGULO` (`+0x2c`): its facing, from the vehicle's. */
  angle: number
  /** `.ANGULOSALIDA` (`+0x30`): where it tries to get out first; null: −1, nowhere first. */
  exitAngle: number | null
}

/** A vehicle the commandos get into: its acPilotaje and its motor. */
export interface CraftParams {
  /** `.TIPOVEH` (`+0x78`), CRAFT_TYPE bits. */
  type: number
  /** `.NORMALVEL` (`+0x80`) and `.FASTVEL` (`+0x84`): what auUsarVehiculo asks the motor for. */
  normalSpeed: number
  fastSpeed: number
  /** `.FTCANSHOOT` (`+0x7c` bit 8): the rifle with the sight can be fired from inside. */
  canShoot: boolean
  /** `.SALIDAATIERRA` (`+0x6c`): getting out looks for the shore first (FUN_00538de0). */
  toLand: boolean
  /**
   * `.REPARTEIMPACTO` (`+0x3c`): an MSGA_IMPACTO on it is shared out among its passengers
   * (FUN_0051d9d0, `shareImpact`). The raft's.
   */
  sharesImpact: boolean
  /** `.CHIVABANDO` (`+0x28`): it takes the side of a passenger that gets in. */
  takesSide: boolean
  /**
   * `.NOSIGUECHIVANDO` (`+0x2c` = value == 0): empty, it goes back to its own side. Without it
   * (`+0x2c` = 1) it keeps the last passenger's.
   */
  givesSideBack: boolean
  /** `.ATROPELLA` (`+0x40`): it runs over what it hits fast enough (`runsOver`). */
  runsOver: boolean
  /** `.FUERZA` (`+0x4c`): the power of that impact. */
  force: number
  seats: readonly SeatParams[]
  /**
   * It has acVehDescubierto (the raft): its passengers are drawn on their seats and the soldiers
   * see them (OURS: see `board`). A closed one (the truck) hides them.
   */
  open: boolean
  /** Its `.MOTOR`. */
  motor: VehicleParams
}

/** The point a pilot drives to (ClassAUUsarVehiculo `+0x58`, `+0x60`, `+0x65`). */
export interface CraftOrder {
  x: number
  y: number
  speed: number
}

export interface CraftState extends CraftParams {
  /** Its motor and simulator. */
  vehicle: VehicleState
  /** Who sits in each seat (`+0x4c` of each), by id; null: free. */
  occupants: (string | null)[]
  /** Its driver (`info[9]`, `+0x8c`), by id; null: nobody drives. */
  pilot: string | null
  /** MSGA_NODEJARSUBIR or MSGA_ESTOY_PINCHADA (`+0x48`): nobody else gets in. */
  blocked: boolean
  /** Where its pilot drives it; null: nowhere. */
  order: CraftOrder | null
  /** Its side now (`+0x58`, and the vehicle's `bicho+0x108`) and its own (`+0x5c`). */
  side: 0 | 1 | 2
  readonly ownSide: 0 | 1 | 2
}

export function createCraft(params: CraftParams, side: 0 | 1 | 2 = 0): CraftState {
  return {
    ...params,
    vehicle: createVehicle(params.motor),
    occupants: params.seats.map(() => null),
    pilot: null,
    blocked: false,
    order: null,
    side,
    ownSide: side,
  }
}

/** MSGA_ENTRA_EN_HABITACULO (FUN_0051de00): with CHIVABANDO, it takes the passenger's side. */
export function sideOnEntry(c: CraftState, passenger: 0 | 1 | 2): void {
  if (c.takesSide) c.side = passenger
}

/**
 * MSGA_SALIDA_DE_HABITACULO (FUN_0051de00): empty and with NOSIGUECHIVANDO (`+0x2c` = 0), back to
 * its own side.
 */
export function sideOnExit(c: CraftState): void {
  if (occupied(c) === 0 && c.givesSideBack) c.side = c.ownSide
}

/**
 * acPilotaje's MSGA_IMPACTO (FUN_0051d9d0), what each passenger gets: with `.REPARTEIMPACTO`, the
 * power over how many sit in it (`occupants`, `+0x138` set), whole, to each but its driver
 * (`+0x13c`), who gets it only if alone. Without it, nobody gets anything.
 */
export function shareImpact(c: CraftState, power: number): { unit: string; power: number }[] {
  const inside = c.occupants.filter((o): o is string => o !== null)
  if (!c.sharesImpact || inside.length === 0) return []
  const each = Math.trunc(power / inside.length)
  return inside
    .filter((id) => id !== c.pilot || inside.length === 1)
    .map((unit) => ({ unit, power: each }))
}

/**
 * acPilotaje's MSGA_COLISION_DINAMICA (FUN_0051de00, `0x51e56f`), which it only heeds in the
 * vehicle's own search of contacts: whether it runs over what it touches. With `.ATROPELLA`, when
 * its step of the tick `(vx, vy)` goes along the contact's normal `(nx, ny)`, of any length, as
 * far as the middle of `.NORMALVEL` and `.FASTVEL` or farther, either way: as well backwards as
 * forwards, and whoever drives. A truck does it at a run (10 against 7.5), not at 5.
 */
export function runsOver(
  c: Pick<CraftParams, 'runsOver' | 'normalSpeed' | 'fastSpeed'>,
  vx: number,
  vy: number,
  nx: number,
  ny: number,
): boolean {
  const length = Math.hypot(nx, ny)
  // On the very spot (1/100, `0x6ddec0`), the game leaves the normal as it is: next to nothing.
  if (!c.runsOver || length <= 0.01) return false
  return Math.abs(vx * nx + vy * ny) / length >= (c.fastSpeed + c.normalSpeed) * 0.5
}

/**
 * Folded into a container: its motor and simulator start again from still, with no order (OURS:
 * the game builds the raft's simulator again when it is put back on the water, MotorBalsa method
 * 14, FUN_00456b20).
 */
export function parkCraft(c: CraftState): void {
  c.vehicle = createVehicle(c.motor)
  c.order = null
}

/** How many sit in it (`info[3]`, `+0x74`). */
export const occupied = (c: CraftState) => c.occupants.filter((o) => o !== null).length

/**
 * ClassAcPilotaje's tick (FUN_0051dd60): the bits of its use mask a commando gets in by. Not
 * blocked, its kind's while the driver's seat is free, and CRAFT_USE.seat while a seat is free
 * (unless it has only one: then the kind's is the only way in). A machine-gun nest's is
 * CRAFT_USE.staticGun while nobody sits at it (ClassAcNidoMetralleta's tick, FUN_005155d0, turns
 * `0x10` on and off itself).
 */
export function craftUse(c: CraftState): number {
  if (c.blocked) return 0
  let use = 0
  if (c.occupants[0] === null)
    use |=
      c.type & CRAFT_TYPE.staticGun
        ? CRAFT_USE.staticGun
        : c.type & (CRAFT_TYPE.water | CRAFT_TYPE.raft)
          ? CRAFT_USE.water
          : CRAFT_USE.land
  if (occupied(c) !== c.seats.length && c.seats.length !== 1) use |= CRAFT_USE.seat
  return use
}

/** FUN_00536df0: the first free seat from `from` on, or −1. */
function freeFrom(c: CraftState, from: number): number {
  for (let i = from; i < c.occupants.length; i++) if (c.occupants[i] === null) return i
  return -1
}

/** Where a commando sits (FUN_00537670), and the one it changes places with, if any. */
export interface SeatChoice {
  seat: number
  /** It drives: the driver's seat (0), with the skill for the vehicle's kind. */
  pilot: boolean
  /**
   * MSGA_INTERCAMBIA_POS: the passenger in the driver's seat, without the skill, goes to `seat`
   * and the newcomer takes the driver's seat. Null: nobody moves.
   */
  swap: string | null
}

/**
 * FUN_00537670. With the skill for its kind (`acUsaHab .HABILIDAD & .TIPOVEH`), the first free
 * seat from the driver's on; in the driver's, it drives; if nobody drives and the driver's seat
 * has a passenger without the skill, they change places. Without it, the first free seat from the
 * second on, and the driver's last (it sits there without driving). Null: no free seat.
 */
export function chooseSeat(c: CraftState, skills: number): SeatChoice | null {
  if (skills & c.type) {
    const seat = freeFrom(c, 0)
    if (seat < 0) return null
    if (seat === 0) return { seat, pilot: true, swap: null }
    const first = c.occupants[0]!
    if (c.pilot === null) return { seat, pilot: true, swap: first }
    return { seat, pilot: false, swap: null }
  }
  let seat = freeFrom(c, 1)
  if (seat < 0) seat = freeFrom(c, 0)
  return seat < 0 ? null : { seat, pilot: false, swap: null }
}

/**
 * Where a seat is, on the vehicle at (x, y) facing `angle`: its `.ENTRADA` turned by the angle,
 * and its facing.
 */
export function seatPose(
  seat: SeatParams,
  x: number,
  y: number,
  angle: number,
): { x: number; y: number; angle: number } {
  const a = (angle * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  const [ex, ey] = seat.entry
  return {
    x: x + ex * c - ey * s,
    y: y + ex * s + ey * c,
    angle: (((angle + seat.angle) % 360) + 360) % 360,
  }
}

/**
 * The points FUN_00539400 tries, in order, for a passenger to get out of a vehicle at `centre`
 * facing `angle`, `d` away: first its seat's `.ANGULOSALIDA` from the facing, if it has one; then,
 * for a = 0, 3, 6… under 45° from the facing (θ = facing + a), the eight points (±cos θ, ±sin θ)·d
 * and (±sin θ, ±cos θ)·d, in the order the game tries them (the last two DEDUCED: the decompiler
 * lost their operands).
 */
export function exitCandidates(
  centre: { x: number; y: number },
  angle: number,
  exitAngle: number | null,
  d: number,
): [number, number][] {
  const out: [number, number][] = []
  const at = (dx: number, dy: number) => out.push([centre.x + dx, centre.y + dy])
  if (exitAngle !== null) {
    const a = ((angle + exitAngle) * Math.PI) / 180
    at(Math.cos(a) * d, Math.sin(a) * d)
  }
  for (let step = 0; step < 45; step += 3) {
    const a = ((angle + step) * Math.PI) / 180
    const c = Math.cos(a) * d
    const s = Math.sin(a) * d
    at(c, s)
    at(c, -s)
    at(-c, s)
    at(-c, -s)
    at(s, c)
    at(s, -c)
    at(-s, c)
    at(-s, -c)
  }
  return out
}

/**
 * FUN_00537fc0, for a vehicle whose shape is a polygon (`bicho+0x50` = 4, the truck): an exit
 * offset `(dx, dy)` from its point is taken out past its hull, turned by its `angle`. Where the
 * segment from its point to the offset crosses an edge of the hull, the offset becomes, along
 * that way, the crossing's distance + `clearance` (two of the passenger's radii). The last edge
 * crossed counts; none, (0, 0).
 */
export function pastHull(
  hull: readonly (readonly [number, number])[],
  angle: number,
  dx: number,
  dy: number,
  clearance: number,
): [number, number] {
  const a = (angle * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const turned = hull.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos] as const)
  let out: [number, number] = [0, 0]
  turned.forEach(([px, py], k) => {
    const [qx, qy] = turned[(k + 1) % turned.length]!
    // The segment (0, 0)–(dx, dy) against p–q (FUN_00537e20).
    const ex = qx - px
    const ey = qy - py
    const den = dx * ey - dy * ex
    if (Math.abs(den) < 1e-9) return
    const t = (px * ey - py * ex) / den
    const u = (px * dy - py * dx) / den
    if (t < 0 || t > 1 || u < 0 || u > 1) return
    const reach = Math.hypot(t * dx, t * dy) + clearance
    const way = Math.atan2(dy, dx)
    out = [Math.cos(way) * reach, Math.sin(way) * reach]
  })
  return out
}

/**
 * The points FUN_00538de0 tries round a vehicle, `d` from its centre, for the edge p–q of its
 * sector: from the angle of one end to the other's (the smaller first), every 3°. The ends' angles
 * are atan2(y, x) in [0°, 360°) (FUN_0041efc0), and the point is (sin a, cos a)·d (FUN_00651d90,
 * the sine, goes to x; FUN_00651ec0, the cosine, to y). OBSERVED, and kept as it is: the points are
 * the mirror image of the arc towards the edge, so few edges have one on their other side. The
 * sweep does not go round: an edge across +x is swept the long way.
 */
export function shoreCandidates(
  centre: { x: number; y: number },
  p: readonly [number, number],
  q: readonly [number, number],
  d: number,
): [number, number][] {
  const angleOf = ([x, y]: readonly [number, number]) => {
    const a = (Math.atan2(y - centre.y, x - centre.x) * 180) / Math.PI
    return a < 0 ? a + 360 : a
  }
  const ends = [angleOf(p), angleOf(q)]
  const last = Math.max(...ends)
  const out: [number, number][] = []
  for (let a = Math.min(...ends); a < last; a += 3) {
    const r = (a * Math.PI) / 180
    out.push([centre.x + Math.sin(r) * d, centre.y + Math.cos(r) * d])
  }
  return out
}

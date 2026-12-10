// A boat's wake (AcPSTail and its ClassWaterTail particle system): the particles its hoses throw
// while it moves on deep water. See docs/motor/vehiculos.md, "La estela".
// Pure: the caller gives the emitter, already projected to map pixels.

/** Ticks a particle lives when the MIS gives no `.PARTICLELIFE` (ClassWaterTail, `+0x48`). */
export const WAKE_LIFE = 50
/** At most this many particles come out in a tick (`+0x44`). */
export const WAKE_SPAWNS_PER_TICK = 5
/** The hoses' fan: their throwing angle sweeps ±(0…59)° (`+0x4c`). */
const WAKE_FAN = 60
/** Map pixels around the hoses that the particles live in (FUN_00485350, 150.0 at 0x6e2218). */
const RECT_MARGIN = 150
/** The hoses' positions are squashed vertically by this (FUN_00485510, 0.64 at 0x6e21c8). */
const Y_SQUASH = Math.fround(0.64)
/** Colours in a hose's ramp, there and back (FUN_0047fe20). */
const RAMP_LENGTH = 16
/** Where a hose's ramp goes, from its colour (255.9, the second argument of FUN_0047fe20). */
const RAMP_TOP = Math.fround(255.9)
/** A particle's state byte: free, or alive (FUN_00485bb0 writes 4). */
const FREE = 0
const ALIVE = 4

const DEG = Math.PI / 180
const f = Math.fround

export interface WakeHoseParams {
  /** `.POS`, map pixels from the emitter. */
  x: number
  y: number
  forceMod: number
  /** Degrees. */
  forceAngle: number
  color: readonly [number, number, number]
}

/** An `AcPSTail` as the MIS gives it (`entityWake`). */
export interface WakeParams {
  particles: number
  /** Null: WAKE_LIFE. */
  life?: number | null
  /** `[from, to, angle]`, degrees, as written. */
  fixedAngles: readonly (readonly [number, number, number])[]
  hoses: readonly WakeHoseParams[]
}

/** A hose as FUN_004807f0 keeps it: in polar, with its colour ramp. */
export interface WakeHose {
  /** `|POS|` (`+0xc`). */
  radius: number
  /** The angle of `POS`, degrees (`+0x10`). */
  polar: number
  forceMod: number
  forceAngle: number
  /** RGB565, 16 entries. */
  ramp: Uint16Array
}

/**
 * The particle system (ClassWaterTail) and its action's state (ClassAcPSTail, always on: nobody
 * sends MSGA_BURBUJAS_OFF, and nobody boards a boat). Particles are a struct of arrays, by index.
 */
export interface WakeState {
  readonly count: number
  readonly life: number
  /** Folded at load (FUN_004e5750). */
  readonly fixedAngles: readonly (readonly [number, number, number])[]
  readonly hoses: readonly WakeHose[]
  /** 0 free, 4 alive (byte `+0`). */
  readonly state: Uint8Array
  /** Ticks since it came out (byte `+1`). */
  readonly age: Uint8Array
  /** Ticks it has moved, its colour's index in the ramp (byte `+3`). */
  readonly frame: Uint8Array
  /** The hose it came out of: its ramp (`+0x10`). */
  readonly hose: Uint8Array
  /** Its share of the hose's force (`+0x2c`). */
  readonly speed: Float32Array
  /** Map pixels (`+0x14`, `+0x18`) and per tick (`+0x1c`, `+0x20`). */
  readonly px: Float32Array
  readonly py: Float32Array
  readonly vx: Float32Array
  readonly vy: Float32Array
  /** The position in 1/256 of a map pixel (`+8`, `+0xc`): what is drawn and kept in the box. */
  readonly ix: Int32Array
  readonly iy: Int32Array
  /** Particles not alive (`+0x74`): it can be one off (the draw's reset leaves it). */
  free: number
  /** Come out this tick (`+0x40`). */
  spawned: number
  /** The hose the last particle came out of (`+0x6c`). */
  hoseIndex: number
  /** The fan's step (`+0x70`), one more each round of the hoses. */
  cycle: number
  /** The system's angle, degrees (`+0x68`): the boat's, through `.FIXEDANGLES`. */
  angle: number
  /** The emitter (`+0x58`) and where it was at the last update (`+0x60`), map pixels. */
  emitX: number
  emitY: number
  lastX: number
  lastY: number
  /** The emitter moved since the last update (`+0x24` = 0): only then do particles come out. */
  moving: boolean
  /** The box the particles live in, map pixels (`+0x28`…`+0x34`): it follows the emitter. */
  boxX: number
  boxY: number
  readonly boxW: number
  readonly boxH: number
  /** Drawn since the last update (`+0x38`), and before it (`+0x3c`). */
  drawn: boolean
  drawnBefore: boolean
}

/**
 * An angle into [0, 360) as FUN_004e5750 folds it: a negative one gets 360 added once, then the
 * whole degrees are taken modulo 360 (C's `%`, which keeps the sign) and the fraction added back.
 */
export function foldDegrees(angle: number): number {
  let a = angle
  if (a < 0) a += 360
  else if (a < 360) return a
  const whole = Math.trunc(a)
  return (whole % 360) + (a - whole)
}

/**
 * The system's angle for the boat's (FUN_005225a0 → FUN_00521a50): the third value of the first
 * `.FIXEDANGLES` entry, in the order written, whose range holds it; the angle itself, folded, if
 * none does. A range `[from, to)` with `from < to`; otherwise it wraps (`≥ from` or `< to`).
 */
export function wakeAngle(
  fixedAngles: readonly (readonly [number, number, number])[],
  angle: number,
): number {
  const a = angle >= 0 && angle < 360 ? angle : foldDegrees(angle)
  for (const [from, to, fixed] of fixedAngles) {
    if (from < to ? from <= a && a < to : a >= from || a < to) return fixed
  }
  return a
}

/**
 * A hose's 16 colours (FUN_0047fe20): from its `.COLOR` halfway to white in 8 steps of
 * (255.9 − c) / 16, and back. RGB565, each channel truncated.
 */
export function hoseRamp(color: readonly [number, number, number]): Uint16Array {
  const ramp = new Uint16Array(RAMP_LENGTH)
  const value = color.map((c) => f(c))
  const step = color.map((c) => (RAMP_TOP - c) * 0.0625)
  for (let i = 0; i <= RAMP_LENGTH / 2; i++) {
    const [r, g, b] = value.map((v) => Math.trunc(v)) as [number, number, number]
    const rgb565 = ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | ((b >> 3) & 0x1f)
    ramp[i] = rgb565
    if (i > 0) ramp[RAMP_LENGTH - i] = rgb565
    for (let c = 0; c < 3; c++) value[c] = f(value[c]! + step[c]!)
  }
  return ramp
}

/** RGB565 to 0xRRGGBB, each channel's top bits repeated into the low ones. */
export function rgb565ToRgb(c: number): number {
  const r = (c >> 11) & 0x1f
  const g = (c >> 5) & 0x3f
  const b = c & 0x1f
  return (((r << 3) | (r >> 2)) << 16) | (((g << 2) | (g >> 4)) << 8) | ((b << 3) | (b >> 2))
}

/**
 * The box around the emitter that the particles live in (FUN_00485350): ±(the hoses' reach +
 * 150). The hoses' extremes start at 0, and the last hose overwrites them all (the game takes it
 * as the first): with the boat's two hoses, the box is ±190 × ±165.
 */
function wakeBox(hoses: readonly WakeHoseParams[]): { x: number; y: number; w: number; h: number } {
  let minX = 0
  let maxX = 0
  let minY = 0
  let maxY = 0
  hoses.forEach((h, i) => {
    const last = i === hoses.length - 1
    if (last || h.x < minX) minX = h.x
    if (last || h.x > maxX) maxX = h.x
    if (last || h.y < minY) minY = h.y
    if (last || h.y > maxY) maxY = h.y
  })
  const ex = f(Math.max(Math.abs(minX), maxX) + RECT_MARGIN)
  const ey = f(Math.max(Math.abs(minY), maxY) + RECT_MARGIN)
  const x = Math.trunc(-ex)
  const y = Math.trunc(-ey)
  return { x, y, w: Math.trunc(ex) - x, h: Math.trunc(ey) - y }
}

/**
 * A new wake (ClassWaterTail's constructor, FUN_00485c40, and FUN_00485a80). Every particle
 * starts free; its speed share is 0.4, or 0.4 + 0.5·s for an even one (FUN_00485020). Its colour
 * frame starts at a counter the game shares among every particle it makes (`0x77c8e4`): `made`
 * is how many came before.
 */
export function createWake(params: WakeParams, made = 0): WakeState {
  const n = params.particles
  const box = wakeBox(params.hoses)
  const speed = new Float32Array(n)
  const frame = new Uint8Array(n)
  const inverse = f(1 / (n * 100))
  for (let i = 0; i < n; i++) {
    const s = i % 2 === 1 ? 0 : f(f(i / 100) * inverse + (i % 100) / 100)
    speed[i] = s * 0.5 + f(0.4)
    frame[i] = (made + i + 1) & 0xff
  }
  return {
    count: n,
    life: params.life ?? WAKE_LIFE,
    fixedAngles: params.fixedAngles.map(
      ([from, to, angle]) => [foldDegrees(from), foldDegrees(to), foldDegrees(angle)] as const,
    ),
    hoses: params.hoses.map((h) => ({
      radius: f(Math.hypot(h.x, h.y)),
      polar: f(Math.atan2(h.y, h.x) / DEG),
      forceMod: f(h.forceMod),
      forceAngle: f(h.forceAngle),
      ramp: hoseRamp(h.color),
    })),
    state: new Uint8Array(n),
    age: new Uint8Array(n),
    frame,
    hose: new Uint8Array(n),
    speed,
    px: new Float32Array(n),
    py: new Float32Array(n),
    vx: new Float32Array(n),
    vy: new Float32Array(n),
    ix: new Int32Array(n),
    iy: new Int32Array(n),
    free: n,
    spawned: 0,
    hoseIndex: 0,
    cycle: 0,
    angle: 0,
    emitX: 0,
    emitY: 0,
    lastX: 0,
    lastY: 0,
    moving: false,
    boxX: box.x,
    boxY: box.y,
    boxW: box.w,
    boxH: box.h,
    drawn: false,
    drawnBefore: false,
  }
}

/**
 * One AcPSTail tick (FUN_005225a0): the system updates with the emitter it had, then takes the
 * boat's place and angle if it is on deep water (`emitter`, map pixels; null: it stays). Then the
 * part of the draw that the next update depends on, as if the wake were always on screen.
 */
export function stepWake(w: WakeState, emitter: readonly [number, number] | null, angle: number) {
  updateWake(w)
  if (emitter) {
    w.emitX = emitter[0]
    w.emitY = emitter[1]
    w.angle = wakeAngle(w.fixedAngles, angle)
  }
  drawWake(w)
}

/** ClassWaterTail method 1 (FUN_00485180). */
function updateWake(w: WakeState): void {
  if (w.emitX === w.lastX && w.emitY === w.lastY) w.moving = false
  else {
    w.boxX += Math.trunc(w.emitX - w.lastX)
    w.boxY += Math.trunc(w.emitY - w.lastY)
    w.moving = true
    w.lastX = w.emitX
    w.lastY = w.emitY
  }
  w.spawned = 0
  // A first particle, so that the draw sees the system: it takes no place yet.
  if (w.count !== 0 && w.free === w.count && w.moving) {
    w.state[0] = ALIVE
    w.free--
  }
  w.drawnBefore = w.drawn
  // Only a system drawn the frame before runs its particles.
  if (w.drawn) for (let i = 0; i < w.count; i++) stepParticle(w, i)
  w.drawn = false
}

/**
 * ClassWaterTail method 2 (FUN_00485260), on screen: a system with particles alive is drawn; if
 * it was not drawn the frame before, its particles are all freed first (without counting them).
 */
function drawWake(w: WakeState): void {
  if (w.free === w.count) return
  if (!w.drawnBefore) w.state.fill(FREE)
  w.drawn = true
}

/** A particle's tick (FUN_00485bb0). */
function stepParticle(w: WakeState, i: number): void {
  // Without hoses the game would divide by zero: here nothing comes out.
  const canSpawn = w.moving && w.spawned < WAKE_SPAWNS_PER_TICK && w.hoses.length > 0
  if (w.state[i] === FREE) {
    if (canSpawn) {
      w.state[i] = ALIVE
      w.free--
      spawn(w, i)
    }
    return
  }
  if (expired(w, i)) {
    if (canSpawn) spawn(w, i)
    else {
      w.state[i] = FREE
      w.free++
    }
  }
  move(w, i)
}

/** FUN_00485810: one tick older; out at its life's end or out of the box. */
function expired(w: WakeState, i: number): boolean {
  const age = (w.age[i] = (w.age[i]! + 1) & 0xff)
  if (age >= w.life) return true
  const x = w.ix[i]!
  const y = w.iy[i]!
  return (
    x < w.boxX * 256 ||
    x >= (w.boxX + w.boxW) * 256 ||
    y < w.boxY * 256 ||
    y >= (w.boxY + w.boxH) * 256
  )
}

/**
 * FUN_00485510: the particle comes out of the next hose, at the hose's place turned by the
 * system's angle (its height squashed), thrown at the hose's angle plus the fan's step, alternately
 * to each side.
 */
function spawn(w: WakeState, i: number): void {
  w.hoseIndex = (w.hoseIndex + 1) % w.hoses.length
  if (w.hoseIndex === 0) w.cycle = (w.cycle + 1) % WAKE_FAN
  const h = w.hoses[w.hoseIndex]!
  const at = f(w.angle + h.polar) * DEG
  w.px[i] = w.emitX + f(Math.cos(at) * h.radius)
  w.py[i] = w.emitY + f(f(Math.sin(at) * h.radius) * Y_SQUASH)
  w.spawned++
  const fan = w.cycle % 2 === 1 ? w.cycle : -w.cycle
  const thrown = f(w.angle + h.forceAngle + fan) * DEG
  const speed = w.speed[i]!
  // Plus the system's push (`+0x50`), the graphic's: only the current pushes, never a boat.
  w.vx[i] = speed * f(Math.cos(thrown) * h.forceMod)
  w.vy[i] = speed * f(Math.sin(thrown) * h.forceMod)
  w.hose[i] = w.hoseIndex
  w.age[i] = 0
  w.ix[i] = Math.trunc(w.px[i]! * 256)
  w.iy[i] = Math.trunc(w.py[i]! * 256)
}

/** FUN_0047c830 (its force is always 0 here): a step at its speed, and the next colour. */
function move(w: WakeState, i: number): void {
  w.px[i] = w.px[i]! + w.vx[i]!
  w.py[i] = w.py[i]! + w.vy[i]!
  w.ix[i] = Math.trunc(w.px[i]! * 256)
  w.iy[i] = Math.trunc(w.py[i]! * 256)
  w.frame[i] = (w.frame[i]! + 1) & 0xff
}

/**
 * The particles the game draws (FUN_004867b0, draw type 4): each alive one, a 2 × 2 square from
 * its pixel, in its hose's colour for its frame (RGB565).
 */
export function forEachWakeDot(
  w: WakeState,
  fn: (x: number, y: number, rgb565: number) => void,
): void {
  for (let i = 0; i < w.count; i++) {
    if (w.state[i] === FREE) continue
    const ramp = w.hoses[w.hose[i]!]?.ramp
    if (!ramp) continue
    fn(w.ix[i]! >> 8, w.iy[i]! >> 8, ramp[w.frame[i]! & (RAMP_LENGTH - 1)]!)
  }
}

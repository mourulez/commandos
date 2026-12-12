// A character's vision as the game keeps it (Vista01) and the cone it gives: where it starts, where
// it looks, how far and how wide, and where the near zone ends. Its shape on the map, cut by the
// SEC, is in visionCone.ts; AcVigilar's sweep of the head, in watch.ts; what it sees, in sight.ts.
// See docs/motor/vision.md.

/** What a unit's vision organ is set up with (EntityVision without the organ's name). */
export interface VisionParams {
  /** World units (twice `.MOD`). */
  range: number
  /** Degrees: the whole opening. */
  aperture: number
  /** Degrees: where the head looks, from the body's facing. */
  head: number
  /** The vertical opening (`.ALT`). */
  height: number
  /** `.PASO`: how many degrees the head turns a tick at most (FUN_005b5b80). */
  turn: number
  /**
   * How high the eyes are over the ground: the bicho's height (`bicho+0x58`), the `.H` of its
   * `.VOLCOLISION`; 29 for a patrol member (FUN_00466e20).
   */
  eyes: number
}

/** `bicho+0x58` of a patrol member (FUN_00466e20), and of BAP2 / BANPE2 (`.VOLCOLISION .H 29`). */
export const SOLDIER_EYES = 29

/**
 * The vision's state (`ClassVista01`). `range` and `aperture` are the current ones (`+0x64`,
 * `+0x68`): MSGO_VISTA_ZOOMIN widens them, ZOOMOUT puts back the base ones (`+0x70`, `+0x74`)
 * (`zoomIn`, `zoomOut`).
 */
export interface VisionState {
  range: number
  aperture: number
  baseRange: number
  baseAperture: number
  /** `+0x7c`: zoomed in (MSGO_VISTA_SETANGCABEZA then leaves the range as it is). */
  zoomed: boolean
  /** `+0x6c`: where the head looks, from the body's facing; it turns towards `headTarget`. */
  head: number
  /** `+0x80`: where the head is told to look (MSGO_VISTA_SETANGCABEZA…). */
  headTarget: number
  /**
   * `+0x78`: the charisma of the last action that told the head where to look in this tick; one
   * lower is not heeded (`setHead`). The vision's tick puts it back to -1 (`turnHead`).
   */
  headPriority: number
  turn: number
  height: number
  eyes: number
}

export function createVision(params: VisionParams): VisionState {
  return {
    range: params.range,
    aperture: params.aperture,
    baseRange: params.range,
    baseAperture: params.aperture,
    zoomed: false,
    head: params.head,
    // The constructor leaves `+0x80` at 0 (FUN_005b6820): a `.CABEZA` turns back unless kept.
    headTarget: 0,
    headPriority: -1,
    turn: params.turn,
    height: params.height,
    eyes: params.eyes,
  }
}

/**
 * MSGO_VISTA_ZOOMIN (FUN_005b7730). With a range (`|r|` ≥ 0.001): the range is `r` kept between
 * the base one and twice it, and the opening the base one times `range / (base range + 0.1)`, 5°
 * at least. Without one: twice the range and half the opening, unless already zoomed in.
 */
export function zoomIn(vision: VisionState, range = 0): void {
  if (Math.abs(range) >= ZOOM_EPSILON) {
    const r = Math.fround(Math.min(Math.max(range, vision.baseRange), vision.baseRange * 2))
    vision.range = r
    const aperture = Math.fround(vision.baseAperture * Math.fround(r / (vision.baseRange + 0.1)))
    vision.aperture = Math.max(aperture, MIN_ZOOM_APERTURE)
  } else if (!vision.zoomed) {
    vision.range = Math.fround(vision.range * 2)
    vision.aperture = Math.fround(vision.aperture * 0.5)
  }
  vision.zoomed = true
}

/** The float 0.001 at `0x6de3b0`, the float 5.0 at `0x6de5f0`. */
const ZOOM_EPSILON = 0.0010000000474974513
const MIN_ZOOM_APERTURE = 5

/** MSGO_VISTA_ZOOMOUT: the base range and opening. */
export function zoomOut(vision: VisionState): void {
  vision.zoomed = false
  vision.range = vision.baseRange
  vision.aperture = vision.baseAperture
}

/**
 * MSGO_VISTA_SETANGCABEZA(angle, charisma) (FUN_005b7730): the head is told to look `angle`
 * degrees from the body's facing if no action with more charisma has told it otherwise in this
 * tick; not zoomed in, the range goes back to the base one either way.
 */
export function setHead(vision: VisionState, angle: number, charisma: number): void {
  if (charisma >= vision.headPriority) {
    vision.headPriority = charisma
    vision.headTarget = normalize(angle)
  }
  if (!vision.zoomed) vision.range = vision.baseRange
}

/**
 * MSGO_VISTA_SETANGCABEZA_CHANGEMOD(range · 1000, angle, charisma): the head as `setHead`, and
 * the range it gives, always (the thousandths are truncated on the way).
 */
export function setHeadRange(
  vision: VisionState,
  angle: number,
  range: number,
  charisma: number,
): void {
  if (charisma >= vision.headPriority) {
    vision.headPriority = charisma
    vision.headTarget = normalize(angle)
  }
  vision.range = Math.trunc(range * 1000) / 1000
}

/**
 * The cone of one tick, what MSGA_GETOBJVISTAQUESITOS answers (FUN_005b71c0): the eyes, the
 * direction of the head, the current range and opening, and half the range, the depth where the
 * near zone ends (the "cerca" colour before it, "lejos" after).
 */
export interface VisionCone {
  x: number
  y: number
  /** The eyes: the ground under the unit plus `bicho+0x58`. */
  z: number
  /** Degrees, 0 east, clockwise: the body's facing plus the head. */
  angle: number
  range: number
  aperture: number
  /** Depth (along the look) where the near zone ends: half the range. */
  near: number
}

/** Where a unit is and faces (a `Unit` is one). */
export interface Viewer {
  x: number
  y: number
  z: number
  angle: number
}

export function visionCone(viewer: Viewer, vision: VisionState): VisionCone {
  return {
    x: viewer.x,
    y: viewer.y,
    z: viewer.z + vision.eyes,
    angle: normalize(viewer.angle + vision.head),
    range: vision.range,
    aperture: vision.aperture,
    near: vision.range * 0.5,
  }
}

/** One slice of the cone ("quesito"): its centre and its opening, degrees. */
export interface ConeWedge {
  angle: number
  aperture: number
}

/** The game builds at most this many slices (ClassVisionVista, FUN_005f9600). */
export const MAX_WEDGES = 12

/**
 * The cone cut into slices of at most 90° (FUN_005f9600): below 90° a single one; from 90° on,
 * whole 90° slices from the left edge and what is left over in one more.
 */
export function coneWedges(cone: VisionCone): ConeWedge[] {
  if (cone.aperture < 90) return [{ angle: cone.angle, aperture: cone.aperture }]
  const wedges: ConeWedge[] = []
  const whole = Math.trunc(cone.aperture / 90)
  const start = cone.angle - cone.aperture * 0.5
  for (let i = 0; i < whole && wedges.length < MAX_WEDGES; i++) {
    wedges.push({ angle: normalize(start + 45 + i * 90), aperture: 90 })
  }
  const rest = cone.aperture - whole * 90
  if (rest !== 0 && wedges.length < MAX_WEDGES) {
    wedges.push({ angle: normalize(start + whole * 90 + rest * 0.5), aperture: rest })
  }
  return wedges
}

/**
 * Which zone of the cone a point on the ground falls in, with nothing in the way: inside a
 * slice's triangle (depth up to the range, side within half the opening), near up to half the
 * range in depth. Geometry for the debug and the tests, not the game's detection.
 */
export function coneZone(cone: VisionCone, x: number, y: number): 'near' | 'far' | null {
  for (const wedge of coneWedges(cone)) {
    const rad = (wedge.angle * Math.PI) / 180
    const dx = x - cone.x
    const dy = y - cone.y
    const depth = dx * Math.cos(rad) + dy * Math.sin(rad)
    const side = Math.cos(rad) * dy - Math.sin(rad) * dx
    const tan = Math.tan((Math.min(160, Math.max(1, wedge.aperture)) * Math.PI) / 360)
    if (depth < 0 || depth > cone.range || Math.abs(side) > depth * tan + 1e-9) continue
    return depth <= cone.near ? 'near' : 'far'
  }
  return null
}

/** An RGB colour, 0–255 a channel, as the game keeps it (three words). */
export type Rgb = readonly [number, number, number]

/**
 * `COLORVISTACERCA` and `COLORVISTALEJOS` by the mission's `TIPOTERRENO` (`ClassEngineJuego+0x1498`,
 * set with FUN_00594380 from FUN_005945d0): green on 0, which every mission starts with
 * (FUN_005994c0); orange on 1. The game draws each zone at half over what is under it.
 */
export const VISION_COLORS: Readonly<Record<0 | 1, { near: Rgb; far: Rgb }>> = {
  0: { near: [2, 188, 111], far: [7, 103, 90] },
  1: { near: [210, 110, 2], far: [107, 76, 1] },
}

/** Into [0, 360), as the game's FUN_004e5750. */
const normalize = (deg: number) => ((deg % 360) + 360) % 360

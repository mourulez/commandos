// A character's vision as the game keeps it (Vista01) and the cone it gives: where it starts, where
// it looks, how far and how wide, and where the near zone ends. Its shape on the map, cut by the
// SEC, is in visionCone.ts; AcVigilar's sweep of the head, in watch.ts. Nobody is seen yet (no
// detection). See docs/motor/vision.md.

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
 * `+0x68`): MSGO_VISTA_ZOOMIN doubles the range and halves the opening, ZOOMOUT puts back the
 * base ones (`+0x70`, `+0x74`). Nothing changes them yet.
 */
export interface VisionState {
  range: number
  aperture: number
  baseRange: number
  baseAperture: number
  /** `+0x6c`: where the head looks, from the body's facing; it turns towards `headTarget`. */
  head: number
  /** `+0x80`: where the head is told to look (MSGO_VISTA_SETANGCABEZA…). */
  headTarget: number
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
    head: params.head,
    // The constructor leaves `+0x80` at 0 (FUN_005b6820): a `.CABEZA` turns back unless kept.
    headTarget: 0,
    turn: params.turn,
    height: params.height,
    eyes: params.eyes,
  }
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

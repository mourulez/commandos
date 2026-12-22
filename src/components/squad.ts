// The rules behind the commandos' portraits, apart from the components so they can be tested.

/** What the portraits show of each commando, by its name in the game. */
export const COMMANDO_LABELS: Readonly<Record<string, string>> = {
  COMANDO: 'Boina verde',
  FRANCOT: 'Francotirador',
  LANCHERO: 'Marine',
  ARTIFIC: 'Artificiero',
  CONDUC: 'Conductor',
  ESPIA: 'Espía',
  PILOTO: 'Piloto',
  PRESO: 'Preso',
}

/**
 * Rows of the energy bar to draw, of `rows` (the height of SANGRE.BMP). FUN_0060c670, in whole
 * numbers: the percentage first, truncated, then its share of the rows, truncated. The game draws
 * that many rows from the bottom of the bitmap, at the bottom of the slot: the bar empties from the
 * top.
 */
export function energyBarRows(energy: number, maxEnergy: number, rows: number): number {
  if (maxEnergy <= 0 || energy <= 0) return 0
  const percent = Math.trunc((energy * 100) / maxEnergy)
  return Math.min(rows, Math.trunc((percent * rows) / 100))
}

/**
 * One portrait of the animation every this many ms. ASSUMPTION: one a tick (50 ms, the game's
 * frame); where the game times it has not been found.
 */
export const PORTRAIT_FRAME_MS = 50

/**
 * The portrait to show (index in the strip): the dead one; the first (in black and white) while not
 * selected; once selected, the animation, `sinceSelected` ms after it started, and then its last.
 */
export function portraitFrame(
  portraits: { activation: readonly number[]; dead: number },
  state: { dead: boolean; selected: boolean; sinceSelected: number },
): number {
  if (state.dead) return portraits.dead
  if (!state.selected) return 0
  const { activation } = portraits
  const step = Math.floor(Math.max(0, state.sinceSelected) / PORTRAIT_FRAME_MS)
  return activation[Math.min(step, activation.length - 1)] ?? 0
}

/** How long the animation runs, ms. */
export function activationMs(activation: readonly number[]): number {
  return activation.length * PORTRAIT_FRAME_MS
}

export interface ViewportInfo {
  /** CSS pixels. */
  width: number
  height: number
  /** Device pixels per CSS pixel. */
  pixelRatio: number
  /** A touch screen (`pointer: coarse`). */
  coarse: boolean
}

/** Largest pixel of the portraits and the verbs on a touch screen, CSS px (as camera.ts's TOUCH_MIN_PIXEL_SIZE). */
export const TOUCH_PIXEL = 4 / 3
/** Largest pixel of the portraits and the verbs on a desktop, CSS px. */
export const DESKTOP_PIXEL = 2
/** Square frames and the space between them, in logical pixels. */
export const CARD_SIZE = 48
export const CARD_GAP = 3
/** Reserve this many verbs even for a shorter selection, so the controls stay put. */
export const MOST_VERBS = 7

/** A column of `count` cards in `available` CSS px of height. */
export interface StackRoom {
  count: number
  available: number
}

/**
 * CSS pixels per pixel of the portraits, the verbs and their frames: one size for both stacks.
 * At most TOUCH_PIXEL on a touch screen (the portraits' size on an iPad) and DESKTOP_PIXEL on a
 * desktop, rounded to a whole number of device pixels. If a stack does not fit (on a phone, the
 * room for MOST_VERBS), exactly the scale that fills its room, however fractional: the components
 * draw the pixel art with sharp bilinear (`sharp.ts`). Even a low-DPI window must fit both stacks.
 */
export function stackScale(viewport: ViewportInfo, stacks: readonly StackRoom[]): number {
  const { pixelRatio, coarse } = viewport
  const most = Math.max(1, Math.round((coarse ? TOUCH_PIXEL : DESKTOP_PIXEL) * pixelRatio))
  let scale = most / pixelRatio
  for (const { count, available } of stacks) {
    if (!count) continue
    const height = count * CARD_SIZE + (count - 1) * CARD_GAP
    scale = Math.min(scale, Math.max(1, available) / height)
  }
  return scale
}

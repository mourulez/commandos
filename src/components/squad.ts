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

/** Map rows the game shows (camera.ts, GAME_VISIBLE_ROWS): sizes the portraits like the map. */
const GAME_ROWS = 721
/** Smallest portrait pixel on a touch screen, CSS px (camera.ts, TOUCH_MIN_PIXEL_SIZE). */
const TOUCH_PIXEL = 4 / 3

/**
 * CSS pixels per portrait pixel for `count` cards of `cardHeight` portrait pixels stacked in
 * `available` CSS pixels with `gap` between them: as big as the map's pixels (the game drew the
 * portraits at 1:1), a whole number of device pixels so they stay sharp, smaller if the stack would
 * not fit, never under one device pixel.
 */
export function portraitScale(
  viewport: ViewportInfo,
  count: number,
  cardHeight: number,
  available: number,
  gap: number,
): number {
  const { pixelRatio, height, coarse } = viewport
  const target = coarse
    ? TOUCH_PIXEL * pixelRatio
    : Math.max(Math.round(pixelRatio), Math.round((height * pixelRatio) / GAME_ROWS))
  let devicePixels = Math.max(1, Math.round(target))
  const fits = (k: number) => count * cardHeight * (k / pixelRatio) + (count - 1) * gap <= available
  while (devicePixels > 1 && !fits(devicePixels)) devicePixels--
  return devicePixels / pixelRatio
}

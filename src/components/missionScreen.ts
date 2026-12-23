import { onMounted, onUnmounted, ref } from 'vue'

import type { MenuGrid } from './menuGrid'

/** As in the original, nothing is taken for the first 15 frames: a tap of the game does not close. */
export const ACCEPT_DELAY_MS = 750

export function useAcceptDelay() {
  const ready = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  onMounted(() => (timer = setTimeout(() => (ready.value = true), ACCEPT_DELAY_MS)))
  onUnmounted(() => clearTimeout(timer))
  return ready
}

/** Design units (the menus' 768 rows) of a message's letters, when its lines fit. */
const MESSAGE_SIZE = 32
/** A long line may go below the menus' smallest letters (13 game pixels), down to these. */
export const MESSAGE_MIN_PIXELS = 8
/** An upper bound for the mean width of a letter of the menu's font and its spacing, in ems. */
export const LETTER_EMS = 0.8

/** The size at which the longest of `lines` still fits across `width` CSS px. */
export function messageSize(lines: readonly string[], width: number, grid: MenuGrid): number {
  const longest = Math.max(1, ...lines.map((line) => line.length))
  // Whole game pixels, rounded down, and back to design units.
  const pixels = Math.floor((width * 0.92) / (longest * LETTER_EMS * grid.pixel))
  return Math.min(MESSAGE_SIZE, (pixels * grid.pixel) / grid.layout)
}

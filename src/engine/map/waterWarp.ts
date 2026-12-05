// The sea's ripple: how the game redraws the `.WATER` texture every tick (FUN_00629db0), from an
// untouched copy of it. Pure, no Pixi. Details and addresses in docs/motor/agua.md.

/** Side of the texture: the game's loop is hard-wired to 16 × 16 blocks of 16 × 16 pixels. */
export const WATER_SIZE = 256

/** Angle step of the wave table, the double at 0x6fc350 (2π/256 rounded to a float). */
const WAVE_STEP = 0.02454369328916073
/** Amplitude of the wave table, the float the game passes to its builder (0x6ded98). */
const WAVE_AMPLITUDE = 8

/**
 * The 256-byte table at 0x7d0a10 (built by FUN_00629a60): `trunc(8 · sin aᵢ)` stored as a byte,
 * with `aᵢ` accumulated in a float. Values −7…7; negatives wrap, so adding one to a byte index
 * moves it back.
 */
export function waveTable(): Uint8Array {
  const table = new Uint8Array(256)
  let angle = 0
  for (let i = 0; i < 256; i++) {
    table[i] = Math.trunc(WAVE_AMPLITUDE * Math.sin(angle)) & 0xff
    angle = Math.fround(angle + WAVE_STEP)
  }
  return table
}

const WAVE = waveTable()

/**
 * Redraws `dst` from `src`, both 256 × 256 RGBA (row-major, 4 bytes per pixel). For the
 * destination pixel at row `r`, column `c`, with every index wrapping at 256 (byte registers):
 *
 * ```
 * a = driftX + c + T[phase + r]          // source row
 * b = driftY + r + T[a + phase]          // source column
 * dst[r][c] = src[a][b]
 * ```
 *
 * The game reads the source with its rows and columns swapped (the high byte of the index is
 * what follows the destination column). It does it on palette indices; moving whole pixels is
 * the same thing, since nothing is blended.
 */
export function warpWater(
  src: Uint8Array | Uint8ClampedArray,
  dst: Uint8Array | Uint8ClampedArray,
  phase: number,
  driftX: number,
  driftY: number,
): void {
  const n = WATER_SIZE * WATER_SIZE
  if (src.length < n * 4 || dst.length < n * 4) throw new Error('warpWater: 256×256 RGBA needed')
  const from = new Uint32Array(src.buffer, src.byteOffset, n)
  const to = new Uint32Array(dst.buffer, dst.byteOffset, n)
  const p = phase & 0xff
  const x = driftX & 0xff
  const y = driftY & 0xff
  for (let r = 0; r < WATER_SIZE; r++) {
    const rowShift = WAVE[(p + r) & 0xff]!
    const column = (y + r) & 0xff
    const out = r * WATER_SIZE
    for (let c = 0; c < WATER_SIZE; c++) {
      const a = (x + c + rowShift) & 0xff
      const b = (column + WAVE[(a + p) & 0xff]!) & 0xff
      to[out + c] = from[a * WATER_SIZE + b]!
    }
  }
}

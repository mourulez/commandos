// The picture of a mission in the menu's mission list: a crop of the data's own
// `BRIEFING/BRnn_RE.BMP`, without its captions and border (ours).

import { readBmp, type Picture } from './bmp.ts'

/** The same rectangle of the 640 × 480 image in every mission. */
export const BRIEFING_CROP = { x: 13, y: 30, width: 377, height: 282 } as const

/** `nn` is the script's number (`.INTROSCRIPT BRIE00nn.SCR`), not the map's nor the mission's. */
export function briefingImageName(introScript: string | undefined): string {
  const nn = /^BRIE00(\d\d)\.SCR$/i.exec(introScript ?? '')?.[1]
  if (!nn) throw new Error(`no briefing number in .INTROSCRIPT ${introScript ?? '(none)'}`)
  return `BR${nn}_RE.BMP`
}

export function cropBriefing(bytes: Uint8Array, name: string): Picture {
  const source = readBmp(bytes, name)
  const { x, y, width, height } = BRIEFING_CROP
  if (source.width < x + width || source.height < y + height)
    throw new Error(`${name}: ${source.width}×${source.height} is too small to crop`)
  const rgba = new Uint8Array(width * height * 4)
  for (let row = 0; row < height; row++) {
    const at = 4 * ((y + row) * source.width + x)
    rgba.set(source.rgba.subarray(at, at + 4 * width), 4 * width * row)
  }
  return { width, height, rgba }
}

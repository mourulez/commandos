// The verbs' icons, from the game's own pictures of each item (BMPS/SYSTEM/OPCIONES and GLOBAL):
// cropped, turned and reduced into the verb frame's 38×38 window, at several densities. Each one
// follows its recipe in verb-icons.json, the one approved on the review page. Pure functions; the
// files are read and written by convert-ui.ts.

/** Straight RGBA, `width × height × 4` bytes. */
export interface Img {
  width: number
  height: number
  rgba: Uint8Array
}

/** `[x, y, width, height]` of the source. */
export type Crop = [number, number, number, number]

/**
 * Continues a part the original cuts flat at its bottom edge: `pad` more rows, cycling through
 * `rows` (only the pixels with x in `x`, all if absent), each shifted so the part keeps its slant
 * (`slope` px of x per row, from the centre of the last row).
 */
export interface ExtendDown {
  pad: number
  rows: [number, number]
  x?: [number, number]
  slope?: number
}

/**
 * Continues a part the original cuts at its edge (the game's bar hid it): widens the image by
 * `pad` and, on every row from `path.y0` to `path.y1`, copies a row of `texture` (cycling through
 * its rows, only its pixels with x in `texture.x`) centred on `x = path.x0 + path.slope·(y − y0)`.
 */
export interface Stamp {
  pad: number
  path: { y0: number; y1: number; x0: number; slope: number }
  texture: { rows: [number, number]; x: [number, number] }
}

/**
 * Another image of the recipe's WAD (or of `wad`, the same way as the recipe's) drawn over its
 * `file`, with its top-left corner at (`x`, `y`) from `file`'s: the pieces of a building, as the
 * map places them (their VOL tiles); the machine gun on its tripod, as their ANMs place them.
 */
export interface IconPart {
  file: string
  x: number
  y: number
  wad?: string
}

/** How one icon is made (verb-icons.json). */
export interface IconRecipe {
  /** `IT_…`. */
  item: string
  /**
   * `GLOBAL` for GLOBAL.WAD; `<DIR>/<NAME>` for `RECURSOS/<DIR>/<NAME>.WAD` (a sprite: the raft's,
   * for BARCA; the map's, for CASA: `BMPS/MAP/FASE0000`); otherwise it is looked for in the WADs
   * of OPCIONES.
   */
  wad?: string
  /** The image in the WAD. */
  file: string
  /** More images of the WAD drawn over it, in order (`compose`). */
  parts?: IconPart[]
  /** Of the source, after `stamp` and `extendDown`; the bounding box of its pixels if absent. */
  crop?: Crop
  /** Degrees, clockwise. */
  rot?: number
  /** Window pixels the turned crop's longer side takes (36 if absent), never enlarged. */
  fit?: number
  /** Window pixels per source pixel, instead of `fit`. */
  scale?: number
  /** Shift in window pixels. */
  dx?: number
  dy?: number
  stamp?: Stamp
  extendDown?: ExtendDown
}

/** The icon's window: the frame's, 38×38. */
export const ICON_WINDOW = 38
/** The densities the icons are made at: 38, 76 and 114 px. */
export const DENSITIES = [1, 2, 3]
/** An icon whose largest layer is narrower than this gets block copies ×2 and ×3 (sharp bilinear). */
export const SHARP_BELOW = 60
/** Samples per pixel, on each axis. */
const SUPERSAMPLE = 4

/** Index of `(x, y)` in an RGBA image. */
const at = (img: Img, x: number, y: number) => (y * img.width + x) * 4

/** The bounding box of the pixels that are not transparent. */
export function bbox(img: Img): Crop {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (!img.rgba[at(img, x, y) + 3]) continue
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x)
      y1 = Math.max(y1, y)
    }
  }
  return [x0, y0, x1 - x0 + 1, y1 - y0 + 1]
}

/**
 * The crop of `src`, turned `deg` and scaled `k`, centred in a `width × height` image and shifted
 * (`dx`, `dy`): 4 × 4 samples per pixel, their colours weighted by their alpha.
 */
export function place(
  src: Img,
  crop: Crop,
  deg: number,
  k: number,
  width: number,
  height: number,
  dx = 0,
  dy = 0,
): Img {
  const [cx0, cy0, cw, ch] = crop
  const out = new Uint8Array(width * height * 4)
  const a = (deg * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  const scx = cx0 + cw / 2
  const scy = cy0 + ch / 2
  const n = SUPERSAMPLE
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0
      let g = 0
      let b = 0
      let alpha = 0
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const ox = x + (i + 0.5) / n - width / 2 - dx
          const oy = y + (j + 0.5) / n - height / 2 - dy
          const sx = Math.floor(scx + (c * ox + s * oy) / k)
          const sy = Math.floor(scy + (-s * ox + c * oy) / k)
          if (sx < cx0 || sy < cy0 || sx >= cx0 + cw || sy >= cy0 + ch) continue
          const p = at(src, sx, sy)
          const w = src.rgba[p + 3]! / 255
          r += src.rgba[p]! * w
          g += src.rgba[p + 1]! * w
          b += src.rgba[p + 2]! * w
          alpha += w
        }
      }
      const d = (y * width + x) * 4
      if (alpha > 0) {
        out[d] = r / alpha
        out[d + 1] = g / alpha
        out[d + 2] = b / alpha
      }
      out[d + 3] = Math.round((alpha / (n * n)) * 255)
    }
  }
  return { width, height, rgba: out }
}

/** Draws `src` over `dst` at (`ox`, `oy`), in place. */
export function over(dst: Img, src: Img, ox = 0, oy = 0): void {
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const s = at(src, x, y)
      const a = src.rgba[s + 3]! / 255
      if (!a) continue
      const tx = x + ox
      const ty = y + oy
      if (tx < 0 || ty < 0 || tx >= dst.width || ty >= dst.height) continue
      const d = at(dst, tx, ty)
      for (let ch = 0; ch < 3; ch++)
        dst.rgba[d + ch] = src.rgba[s + ch]! * a + dst.rgba[d + ch]! * (1 - a)
      dst.rgba[d + 3] = Math.max(dst.rgba[d + 3]!, src.rgba[s + 3]!)
    }
  }
}

/** The middle of the opaque pixels of row `r` with x in [`xa`, `xb`], or null if there are none. */
function rowCentre(img: Img, r: number, xa: number, xb: number): number | null {
  let a = -1
  let b = -1
  for (let x = xa; x <= xb; x++) {
    if (!img.rgba[at(img, x, r) + 3]) continue
    if (a < 0) a = x
    b = x
  }
  return a < 0 ? null : (a + b) / 2
}

/** `ExtendDown`. */
export function extendDown(src: Img, e: ExtendDown): Img {
  const height = src.height + e.pad
  const out: Img = { width: src.width, height, rgba: new Uint8Array(src.width * height * 4) }
  out.rgba.set(src.rgba)
  const [xa, xb] = e.x ?? [0, src.width - 1]
  const last = rowCentre(src, src.height - 1, xa, xb) ?? 0
  const n = e.rows[1] - e.rows[0] + 1
  for (let y = src.height; y < height; y++) {
    const r = e.rows[0] + ((y - src.height) % n)
    const c = rowCentre(src, r, xa, xb)
    if (c === null) continue
    const shift = Math.round(last + (e.slope ?? 0) * (y - src.height + 1) - c)
    for (let x = xa; x <= xb; x++) {
      const tx = x + shift
      const s = at(src, x, r)
      if (tx < 0 || tx >= src.width || !src.rgba[s + 3]) continue
      out.rgba.set(src.rgba.subarray(s, s + 4), at(out, tx, y))
    }
  }
  return out
}

/** `Stamp`. */
export function stamp(src: Img, g: Stamp): Img {
  const width = src.width + g.pad
  const out: Img = { width, height: src.height, rgba: new Uint8Array(width * src.height * 4) }
  for (let y = 0; y < src.height; y++)
    out.rgba.set(src.rgba.subarray(y * src.width * 4, (y + 1) * src.width * 4), y * width * 4)
  const [r0, r1] = g.texture.rows
  const n = r1 - r0 + 1
  for (let ty = g.path.y0; ty <= Math.min(g.path.y1, src.height - 1); ty++) {
    const r = r0 + ((ty - g.path.y0) % n)
    let a = -1
    let b = -1
    for (let x = g.texture.x[0]; x <= g.texture.x[1]; x++) {
      if (!src.rgba[at(src, x, r) + 3]) continue
      if (a < 0) a = x
      b = x
    }
    if (a < 0) continue
    const shift = Math.round(g.path.x0 + g.path.slope * (ty - g.path.y0) - (a + b) / 2)
    for (let x = a; x <= b; x++) {
      const tx = x + shift
      if (tx < 0 || tx >= width) continue
      const s = at(src, x, r)
      out.rgba.set(src.rgba.subarray(s, s + 4), at(out, tx, ty))
    }
  }
  return out
}

/**
 * `base` with each part drawn over it, in order, at its place from `base`'s top-left corner, on
 * an image just big enough for all of them.
 */
export function compose(base: Img, parts: readonly { img: Img; x: number; y: number }[]): Img {
  const x0 = Math.min(0, ...parts.map((p) => p.x))
  const y0 = Math.min(0, ...parts.map((p) => p.y))
  const x1 = Math.max(base.width, ...parts.map((p) => p.x + p.img.width))
  const y1 = Math.max(base.height, ...parts.map((p) => p.y + p.img.height))
  const out: Img = {
    width: x1 - x0,
    height: y1 - y0,
    rgba: new Uint8Array((x1 - x0) * (y1 - y0) * 4),
  }
  over(out, base, -x0, -y0)
  for (const p of parts) over(out, p.img, p.x - x0, p.y - y0)
  return out
}

/** The source the recipe works on: the original with its prolongations. */
export function prepareSource(original: Img, recipe: IconRecipe): Img {
  let img = original
  if (recipe.stamp) img = stamp(img, recipe.stamp)
  if (recipe.extendDown) img = extendDown(img, recipe.extendDown)
  return img
}

/**
 * Window pixels per source pixel at 1×: the recipe's `scale`, or what fits the turned crop's
 * longer side in `fit`, never more than 1.
 */
export function iconScale(src: Img, recipe: IconRecipe): number {
  if (recipe.scale !== undefined) return recipe.scale
  const [, , cw, ch] = recipe.crop ?? bbox(src)
  const r = (Math.abs(recipe.rot ?? 0) * Math.PI) / 180
  const bw = cw * Math.cos(r) + ch * Math.sin(r)
  const bh = cw * Math.sin(r) + ch * Math.cos(r)
  return Math.min(1, (recipe.fit ?? 36) / Math.max(bw, bh))
}

/**
 * The widths to make the icon at: 38, 76 and 114 px, never past the source's own resolution (1/k
 * window pixels); if the source has room for a density in between, that one last.
 */
export function iconWidths(k: number): number[] {
  const most = 1 / k
  const ds = DENSITIES.filter((d) => d <= most + 0.05)
  const last = ds[ds.length - 1]!
  if (last < DENSITIES[DENSITIES.length - 1]! && most > last + 0.25)
    ds.push(Math.round(most * 100) / 100)
  return ds.map((d) => Math.round(ICON_WINDOW * d))
}

/** One layer: the icon at `size × size`, on black. */
export function iconLayer(src: Img, recipe: IconRecipe, k: number, size: number): Img {
  const d = size / ICON_WINDOW
  const layer: Img = { width: size, height: size, rgba: new Uint8Array(size * size * 4) }
  for (let i = 0; i < size * size; i++) layer.rgba[i * 4 + 3] = 255
  const crop = recipe.crop ?? bbox(src)
  const dx = (recipe.dx ?? 0) * d
  const dy = (recipe.dy ?? 0) * d
  over(layer, place(src, crop, recipe.rot ?? 0, k * d, size, size, dx, dy))
  return layer
}

/** The image `f` times bigger, each pixel a block (nearest neighbour). */
export function blockScale(img: Img, f: number): Img {
  const width = img.width * f
  const height = img.height * f
  const out = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = at(img, Math.floor(x / f), Math.floor(y / f))
      out.set(img.rgba.subarray(s, s + 4), (y * width + x) * 4)
    }
  }
  return { width, height, rgba: out }
}

/**
 * Every layer of an icon, by width: one per density (`iconWidths`), and, when the largest is under
 * SHARP_BELOW, block copies of it ×2 and ×3, so the browser only ever shrinks the icon.
 */
export function iconLayers(original: Img, recipe: IconRecipe): Map<number, Img> {
  const src = prepareSource(original, recipe)
  const k = iconScale(src, recipe)
  const layers = new Map<number, Img>()
  let last: Img | null = null
  for (const width of iconWidths(k)) {
    last = iconLayer(src, recipe, k, width)
    layers.set(width, last)
  }
  if (last && last.width < SHARP_BELOW) {
    for (const f of [2, 3]) {
      const big = blockScale(last, f)
      layers.set(big.width, big)
    }
  }
  return layers
}

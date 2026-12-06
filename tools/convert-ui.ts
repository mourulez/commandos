// Converts the interface graphics shared by every mission into assets/ui/.
// Usage: pnpm convert:ui
//
// Input:
//   source-data/original/DATOS/RECURSOS/BMPS/SYSTEM/CARAS/*.WAD    the commandos' portraits
//   source-data/original/DATOS/RECURSOS/BMPS/SYSTEM/GLOBAL/GLOBAL.WAD   MARC0000.RLE, the portrait
//     frame, and SANGRE.BMP, the energy bar
//
// Output:
//   ui.json                 geometry of the frame and the bar, the portraits and their animation
//   marco.png               the frame (62×48): MARC0000.RLE with a top like its bottom
//   sangre.png              the energy bar (9×37)
//   portraits/<NAME>.png    one strip of 10 portraits of 38×38 per commando

import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { decodeWadImage, parseWad, type WadFile } from '../src/formats/wad.ts'
import { mirrorBottomStrip, type Rect } from './frame.ts'
import { encodePng } from './png.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SYSTEM = join(ROOT, 'source-data', 'original', 'DATOS', 'RECURSOS', 'BMPS', 'SYSTEM')
const OUT = join(ROOT, 'assets', 'ui')

/** Side of a portrait (the BMPs of CARAS/*.WAD), pixels. */
const PORTRAIT_SIZE = 38

/** The hole of MARC0000.RLE the portrait shows through: 38×38, its transparent pixels. */
const FRAME_WINDOW: Rect = { x: 6, y: 1, width: PORTRAIT_SIZE, height: PORTRAIT_SIZE }
/**
 * Where FUN_0060c670 draws the energy bar over the frame: at x 47 (65·i + 47, the frames 65 apart),
 * 9 wide, with its bottom at y 39 (the top is 39 − rows): rows 2–38 when full.
 */
const FRAME_BAR: Rect = { x: 47, y: 2, width: 9, height: 37 }

/**
 * The game's portrait descriptors, built at start-up (0x6d5ba0 → FUN_005e6fe0, one per commando,
 * 0x4c bytes from 0x7b32b8): the commando's name (`bicho+0x14`), its WAD in CARAS, the prefix of
 * its nine portraits (`<PREFIX>0001.BMP`…`0009.BMP`, from the tables at 0x7714a0) and the dead one.
 */
const COMMANDOS = [
  { name: 'COMANDO', wad: 'COMANDO.WAD', prefix: 'COM', dead: 'COM0010.BMP' },
  { name: 'FRANCOT', wad: 'FRANCOT.WAD', prefix: 'FRA', dead: 'FRA0010.BMP' },
  { name: 'LANCHERO', wad: 'LANCHERO.WAD', prefix: 'LAN', dead: 'LANC0010.BMP' },
  { name: 'ARTIFIC', wad: 'ARTIFIC.WAD', prefix: 'BOM', dead: 'BOM0010.BMP' },
  { name: 'CONDUC', wad: 'CONDUC.WAD', prefix: 'MEC', dead: 'MEC0010.BMP' },
  { name: 'ESPIA', wad: 'ESPIA.WAD', prefix: 'ESP', dead: 'ESP0010.BMP' },
  { name: 'PILOTO', wad: 'PILOTO.WAD', prefix: 'PIL', dead: 'PIL0010.BMP' },
  { name: 'PRESO', wad: 'PRESO.WAD', prefix: 'PRI', dead: 'PRI0010.BMP' },
] as const

/**
 * The portraits the selection animation shows, in order (0-based: 0 is `0001`). The game's table
 * for each commando (0x7714a0, 0x50 bytes each): 1…8, then 7 6 7 8 three times and 7 6. The last
 * one stays.
 */
const ACTIVATION = [0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 6, 7, 6, 5, 6, 7, 6, 5]

export interface UiManifest {
  /** The frame, the window its portrait shows through and the slot of the energy bar. */
  frame: { file: string; width: number; height: number; window: Rect; bar: Rect }
  /** SANGRE.BMP: the rows of the bar are cut from its bottom (FUN_0060c670). */
  bar: { file: string; width: number; height: number }
  portraits: {
    size: number
    /** Portraits per strip: 0–8 the nine of the animation (0 in black and white), 9 dead. */
    frames: number
    activation: number[]
    dead: number
    /** Strip of each commando, by its name in the MIS. */
    files: Record<string, string>
  }
}

function findFile(dir: string, name: string): string {
  const wanted = name.toUpperCase()
  const found = readdirSync(dir).find((f) => f.toUpperCase() === wanted)
  if (!found) throw new Error(`${name} not found in ${relative(ROOT, dir)}`)
  return join(dir, found)
}

function image(wad: WadFile, name: string, file: string) {
  const found = wad.images.find((i) => i.name.toUpperCase() === name)
  if (!found) throw new Error(`${name} not in ${file}`)
  return { image: found, rgba: decodeWadImage(found, wad.palettes[found.paletteId]!) }
}

function portraitStrip(commando: (typeof COMMANDOS)[number]): Uint8Array {
  const wad = parseWad(readFileSync(findFile(join(SYSTEM, 'CARAS'), commando.wad)))
  const names = [
    ...Array.from(
      { length: 9 },
      (_, i) => `${commando.prefix}${String(i + 1).padStart(4, '0')}.BMP`,
    ),
    commando.dead,
  ]
  const width = PORTRAIT_SIZE * names.length
  const strip = new Uint8Array(width * PORTRAIT_SIZE * 4)
  names.forEach((name, k) => {
    const { image: img, rgba } = image(wad, name, commando.wad)
    if (img.width !== PORTRAIT_SIZE || img.height !== PORTRAIT_SIZE)
      throw new Error(`${name}: ${img.width}×${img.height}, expected ${PORTRAIT_SIZE}²`)
    for (let y = 0; y < PORTRAIT_SIZE; y++) {
      strip.set(
        rgba.subarray(y * PORTRAIT_SIZE * 4, (y + 1) * PORTRAIT_SIZE * 4),
        (y * width + k * PORTRAIT_SIZE) * 4,
      )
    }
  })
  return encodePng(strip, width, PORTRAIT_SIZE)
}

/** Checks that the frame's window is a transparent hole the size of a portrait. */
function checkWindow(rgba: Uint8Array, width: number, window: Rect) {
  const alpha = (x: number, y: number) => rgba[(y * width + x) * 4 + 3]!
  for (let y = window.y - 1; y <= window.y + window.height; y++) {
    for (let x = window.x - 1; x <= window.x + window.width; x++) {
      const inside =
        x >= window.x &&
        x < window.x + window.width &&
        y >= window.y &&
        y < window.y + window.height
      if (inside !== (alpha(x, y) === 0))
        throw new Error(`MARC0000.RLE: the portrait window is not where expected (at ${x}, ${y})`)
    }
  }
}

function main() {
  rmSync(OUT, { recursive: true, force: true })
  mkdirSync(join(OUT, 'portraits'), { recursive: true })

  const files: Record<string, string> = {}
  for (const commando of COMMANDOS) {
    const file = `portraits/${commando.name}.png`
    writeFileSync(join(OUT, file), portraitStrip(commando))
    files[commando.name] = file
  }

  const global = parseWad(readFileSync(findFile(join(SYSTEM, 'GLOBAL'), 'GLOBAL.WAD')))
  const sangre = image(global, 'SANGRE.BMP', 'GLOBAL.WAD')
  writeFileSync(
    join(OUT, 'sangre.png'),
    encodePng(sangre.rgba, sangre.image.width, sangre.image.height),
  )

  const marco = image(global, 'MARC0000.RLE', 'GLOBAL.WAD')
  checkWindow(marco.rgba, marco.image.width, FRAME_WINDOW)
  // Floating over the map, the frame needs a top as thick as its bottom (frame.ts).
  const mirrored = mirrorBottomStrip({
    width: marco.image.width,
    height: marco.image.height,
    rgba: marco.rgba,
    window: FRAME_WINDOW,
    bar: FRAME_BAR,
  })
  writeFileSync(join(OUT, 'marco.png'), encodePng(mirrored.rgba, mirrored.width, mirrored.height))
  const frame = {
    file: 'marco.png',
    width: mirrored.width,
    height: mirrored.height,
    window: mirrored.window,
    bar: mirrored.bar,
  }

  const manifest: UiManifest = {
    frame,
    bar: { file: 'sangre.png', width: sangre.image.width, height: sangre.image.height },
    portraits: {
      size: PORTRAIT_SIZE,
      frames: 10,
      activation: ACTIVATION,
      dead: 9,
      files,
    },
  }
  writeFileSync(join(OUT, 'ui.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log(`UI → ${relative(ROOT, OUT)}: ${COMMANDOS.length} portrait strips, frame and bar`)
}

main()

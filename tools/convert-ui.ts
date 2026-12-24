// Converts the interface graphics shared by every mission into assets/ui/.
// Usage: pnpm convert:ui
//
// Input:
//   source-data/original/DATOS/RECURSOS/BMPS/SYSTEM/CARAS/*.WAD    the commandos' portraits
//   source-data/original/DATOS/RECURSOS/BMPS/SYSTEM/GLOBAL/GLOBAL.WAD   MARC0000.RLE, the portrait
//     frame, SANGRE.BMP, the energy bar, and AGACHAR.RLE / DEPIE.RLE, the posture's icons
//   source-data/original/DATOS/RECURSOS/BMPS/SYSTEM/OPCIONES/*.WAD   the other verbs' pictures
//   source-data/original/DATOS/RECURSOS/BMPS/SYSTEM/GLOBAL/CURSORES.WAD   the mouse cursors
//   source-data/original/DATOS/RECURSOS/ELEM/BARCA.WAD   the raft, for our verb to get out of it
//   source-data/original/DATOS/RECURSOS/ELEM/CAMION.WAD  the truck, for our verb to get out of it
//   source-data/original/DATOS/RECURSOS/BMPS/MAP/FASE0000.WAD  MAPA0000's house by the sentry
//     box (CASA0000–CASA0003), for our verb to get out of a house
//   source-data/original/DATOS/RECURSOS/BMPS/SYSTEM/MISC/PUNT000–PUNT011.BMP
//     the score screen: its icons and, for each rank, the uniform
//   source-data/original/DATOS/MISIONES/MISIONES.DAT   the order of the campaign
//   tools/verb-icons.json   how each verb's icon is made from its picture
//
// Output:
//   ui.json                 geometry of the frames and the bar, the portraits and their animation,
//                           the verbs' icons
//   marco.png               the frame (62×48): MARC0000.RLE with a top like its bottom
//   sangre.png              the energy bar (9×37)
//   portraits/<NAME>.png    one strip of 10 portraits of 38×38 per commando
//   marco-verbo.png         the verb frame (50×48): the portrait frame's left half and its mirror
//   verbs/<IT>-<w>.png      each verb's icon, w × w on black, one per density
//   score.json              the score screen's images and the campaign's missions
//   score/*.png             its icons, stars and uniforms
//   cursors/<C_…>.png       the cursors the map marks a tap with (CURSORS) and the sniper scope's
//                           reticle (RETICLE)

import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { decodeWadImage, parseWad, type WadFile } from '../src/formats/wad.ts'
import { parseMis, type MisEntry, type MisList, type MisValue } from '../src/formats/mis.ts'
import { readBmp, type Picture } from './bmp.ts'
import { mirrorBottomStrip, verbFrame, type Rect } from './frame.ts'
import { encodePng } from './png.ts'
import { figure, outlinedIcon, type Box } from './scoreArt.ts'
import { compose, iconLayers, type IconRecipe, type Img } from './verbIcons.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const RESOURCES = join(
  process.env.COMMANDOS_ORIGINAL || join(ROOT, 'source-data', 'original'),
  'DATOS',
  'RECURSOS',
)
const SYSTEM = join(RESOURCES, 'BMPS', 'SYSTEM')
const RECIPES = join(ROOT, 'tools', 'verb-icons.json')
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

/**
 * The cursors the map marks a tap with: the mouse's cursor over what the tap acts on, which a
 * finger does not have (OURS). Their images and hot spots are the game's cursor table's
 * (FUN_006d5d10 → FUN_005ec4d0): each cursor has up to five frames `{hot spot, image, n}`, and
 * FUN_005ec3a0, once a game frame (FUN_0059bad0 → FUN_005ebf00), moves on to the next frame when
 * its counter goes past `n`, so a frame stays `n + 1` game frames. CUR_PIOLET, id 0x20, is
 * C_PICO.RLE with its hot spot at the tip of the ice axe; the interface shows it over a wall the
 * commando climbs. CUR_USAR, id 0x15, is a hand pulling a lever, C_USAR1.RLE and C_USAR2.RLE two
 * game frames past `n` = 2 each; the interface shows it over an element the commando uses: a
 * barrel he lifts, a vehicle he gets in (FUN_005e0f10). CUR_NPISTOLA, id 0x1d, is C_NPIPA.RLE with
 * its hot spot at (0, 11): the pistol's cursor when it cannot shoot there (ClassAUDisparar's
 * method 14, FUN_004276f0, the test of its shot at the point under the mouse); CUR_PISTOLA, id
 * 0x1c, C_PIPA.RLE with its hot spot at (0, 3), the one where it can (the verb's `+0x78` and
 * `+0x7c`, IT_PISTOLA's). The submachine gun's (IT_METRALLETA's) are CUR_PTOMIRA, id 0x1e,
 * C_MIRA1.RLE, the sight, with its hot spot in its middle (8, 8), and CUR_NPTOMIRA, id 0x1f,
 * C_NMIRA1.RLE, the sight crossed out, at (16, 16).
 */
const CURSORS = [
  { name: 'PIOLET', frames: [{ image: 'C_PICO.RLE', hotspot: [1, 8], n: 1 }] },
  {
    name: 'USAR',
    frames: [
      { image: 'C_USAR1.RLE', hotspot: [0, 11], n: 2 },
      { image: 'C_USAR2.RLE', hotspot: [0, 9], n: 2 },
    ],
  },
  { name: 'PISTOLA', frames: [{ image: 'C_PIPA.RLE', hotspot: [0, 3], n: 1 }] },
  { name: 'NPISTOLA', frames: [{ image: 'C_NPIPA.RLE', hotspot: [0, 11], n: 1 }] },
  { name: 'PTOMIRA', frames: [{ image: 'C_MIRA1.RLE', hotspot: [8, 8], n: 1 }] },
  { name: 'NPTOMIRA', frames: [{ image: 'C_NMIRA1.RLE', hotspot: [16, 16], n: 1 }] },
] as const

/**
 * The reticle over the sniper's lens (FUN_0059f2d0 → FUN_005978a0): a thick black ring with a thin
 * cross, open in the middle, with its hot spot in its centre. It is not in CURSORES.WAD but in the
 * verb's.
 */
const RETICLE = { wad: 'MIRILLA.WAD', image: 'C_MIRILL.RLE', hotspot: [47, 47] } as const

/** A frame of a cursor: its image, its hot spot in it and how many game frames (50 ms) it stays. */
export interface CursorFrame {
  file: string
  width: number
  height: number
  hotspot: [number, number]
  ticks: number
}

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
  verbs: {
    /** The verb frame and its window, where the icon goes (the portrait's). */
    frame: { file: string; width: number; height: number; window: Rect }
    /** Each verb's icon, by its `IT_…` name: one file per width, for a `srcset`. */
    icons: Record<string, { width: number; file: string }[]>
  }
  /** Each cursor of CURSORS, by its name (`CUR_` off): its frames, which it goes round in order. */
  cursors: Record<string, { frames: CursorFrame[] }>
  /** The reticle of the sniper's scope, and the point of it that goes on the lens' centre. */
  reticle: { file: string; width: number; height: number; hotspot: [number, number] }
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

/** Every image of the WADs in OPCIONES, by name: where the verbs' pictures are. */
function optionImages(): Map<string, Img> {
  const dir = join(SYSTEM, 'OPCIONES')
  const out = new Map<string, Img>()
  for (const file of readdirSync(dir).sort()) {
    if (!file.toUpperCase().endsWith('.WAD')) continue
    const wad = parseWad(readFileSync(join(dir, file)))
    for (const i of wad.images) {
      const name = i.name.toUpperCase()
      if (out.has(name)) continue
      const rgba = decodeWadImage(i, wad.palettes[i.paletteId]!)
      out.set(name, { width: i.width, height: i.height, rgba })
    }
  }
  return out
}

/** The verb icons, written to `verbs/`; their files by `IT_…`. */
function verbIcons(global: WadFile): Record<string, { width: number; file: string }[]> {
  const recipes = JSON.parse(readFileSync(RECIPES, 'utf8')) as IconRecipe[]
  const options = optionImages()
  mkdirSync(join(OUT, 'verbs'), { recursive: true })
  const icons: Record<string, { width: number; file: string }[]> = {}
  for (const recipe of recipes) {
    const name = recipe.file.toUpperCase()
    let original: Img | undefined
    if (recipe.wad === 'GLOBAL') {
      const { image: i, rgba } = image(global, name, 'GLOBAL.WAD')
      original = { width: i.width, height: i.height, rgba }
    } else if (recipe.wad) {
      // A sprite of the game's graphics (`ELEM/BARCA`, `ELEM/CAMION`: the raft and the truck;
      // `ELEM/METRBASE` with `ELEM/METRALLA`, the machine-gun nest; and `BMPS/MAP/FASE0000`, the
      // house by the sentry box of MAPA0000, in its pieces: for our verbs to get out of them).
      const sprite = (n: string, path: string = recipe.wad!): Img => {
        const slash = path.lastIndexOf('/')
        const dir = path.slice(0, slash)
        const file = `${path.slice(slash + 1)}.WAD`
        const wad = parseWad(readFileSync(findFile(join(RESOURCES, ...dir.split('/')), file)))
        const { image: i, rgba } = image(wad, n.toUpperCase(), file)
        return { width: i.width, height: i.height, rgba }
      }
      original = sprite(name)
      if (recipe.parts)
        original = compose(
          original,
          recipe.parts.map((p) => ({ img: sprite(p.file, p.wad), x: p.x, y: p.y })),
        )
    } else original = options.get(name)
    if (!original) throw new Error(`${recipe.file} (${recipe.item}) not in OPCIONES`)
    icons[recipe.item] = [...iconLayers(original, recipe)].map(([width, layer]) => {
      const file = `verbs/${recipe.item}-${width}.png`
      writeFileSync(join(OUT, file), encodePng(layer.rgba, layer.width, layer.height))
      return { width, file }
    })
  }
  return icons
}

/** The boxes of PUNT000.BMP's three icons, a little wider than them. */
const ICONS: Record<'soldiers' | 'vehicles' | 'buildings', Box> = {
  soldiers: { x: 28, y: 54, width: 46, height: 36 },
  vehicles: { x: 18, y: 100, width: 57, height: 30 },
  buildings: { x: 20, y: 138, width: 51, height: 35 },
}

/**
 * The tank's and the building's outlines are too dark in places to be found by their colour, as
 * the helmet's is: they are traced here, in PUNT000.BMP's pixels.
 */
const TRACED: Record<'vehicles' | 'buildings', [number, number][]> = {
  vehicles: [
    [22, 116],
    [23, 112],
    [30, 108],
    [37, 107],
    [41, 103],
    [51, 103],
    [57, 105],
    [58, 107],
    [69, 107],
    [69, 109],
    [66, 112],
    [72, 114],
    [74, 116],
    [74, 122],
    [70, 124],
    [61, 126],
    [53, 128],
    [48, 129],
    [32, 128],
    [26, 126],
    [22, 122],
  ],
  buildings: [
    [35, 141],
    [37, 140],
    [46, 140],
    [50, 141],
    [53, 143],
    [68, 143],
    [70, 145],
    [70, 165],
    [67, 167],
    [64, 170],
    [55, 170],
    [53, 169],
    [43, 169],
    [42, 168],
    [26, 168],
    [25, 167],
    [25, 156],
    [31, 154],
    [35, 151],
  ],
}

/** The uniform on PUNT001–PUNT011.BMP: its shoulder and sleeve, with the rank's badges. */
const UNIFORM: Box = { x: 0, y: 136, width: 296, height: 344 }
const SHOULDER: [number, number][] = [
  [4, 480],
  [20, 420],
  [36, 362],
  [55, 303],
  [75, 265],
  [99, 226],
  [120, 201],
  [141, 189],
  [165, 180],
  [200, 165],
  [225, 147],
  [250, 139],
  [272, 152],
  [296, 158],
  [296, 480],
]

export interface ScoreImage {
  file: string
  width: number
  height: number
}

export interface ScoreManifest {
  icons: Record<keyof typeof ICONS, ScoreImage>
  /** ESTRELLA1.RLE, for time and damage, and ESTRELLA2.RLE, for merits (FUN_005741d0). */
  stars: { mission: ScoreImage; merit: ScoreImage }
  /** One per rank, from 0 (PUNT001.BMP). */
  uniforms: ScoreImage[]
  /** The mission (`0000`) of each `.NUMMISION` of MISIONES.DAT. */
  campaign: Record<string, string>
}

function entryValue(list: MisList, key: string): MisValue | null {
  const found = list.find(
    (i): i is MisEntry => typeof i === 'object' && 'key' in i && i.key === key,
  )
  return found?.value ?? null
}

function child(list: MisList, key: string): MisList {
  const value = entryValue(list, key)
  if (!Array.isArray(value)) throw new Error(`MISIONES.DAT has no .${key} list`)
  return value
}

function scoreScreen(global: WadFile): number {
  const misc = join(SYSTEM, 'MISC')
  const loose = (name: string) => readBmp(readFileSync(findFile(misc, name)), name)
  mkdirSync(join(OUT, 'score'), { recursive: true })
  let bytes = 0
  const save = (name: string, { rgba, width, height }: Picture): ScoreImage => {
    const file = `score/${name}.png`
    const png = encodePng(rgba, width, height)
    bytes += png.length
    writeFileSync(join(OUT, file), png)
    return { file, width, height }
  }
  const star = (name: string, file: string) => {
    const { image: img, rgba } = image(global, file, 'GLOBAL.WAD')
    return save(name, { rgba, width: img.width, height: img.height })
  }

  const left = loose('PUNT000.BMP')
  const data = join(RESOURCES, '..', 'MISIONES', 'MISIONES.DAT')
  const campaign: Record<string, string> = {}
  // `.DATOSMISIONES [ .LISTA [ [ .NUMMISION 1 .TOKEN FASE0000 … ] … ] ]`
  const list = child(child(parseMis(readFileSync(data, 'latin1')), 'DATOSMISIONES'), 'LISTA')
  for (const fields of list as MisList[]) {
    const number = entryValue(fields, 'NUMMISION')
    // The training missions have no number.
    if (number !== null)
      campaign[String(number)] = String(entryValue(fields, 'TOKEN')).replace('FASE', '')
  }

  const manifest: ScoreManifest = {
    icons: {
      soldiers: save('soldiers', outlinedIcon(left, ICONS.soldiers)),
      vehicles: save('vehicles', figure(left, ICONS.vehicles, TRACED.vehicles)),
      buildings: save('buildings', figure(left, ICONS.buildings, TRACED.buildings)),
    },
    stars: { mission: star('star', 'ESTRELLA1.RLE'), merit: star('merit', 'ESTRELLA2.RLE') },
    uniforms: Array.from({ length: 11 }, (_, rank) => {
      const name = `PUNT${String(rank + 1).padStart(3, '0')}.BMP`
      return save(`rank${rank}`, figure(loose(name), UNIFORM, SHOULDER, { right: 48, bottom: 56 }))
    }),
    campaign,
  }
  writeFileSync(join(OUT, 'score.json'), JSON.stringify(manifest, null, 2) + '\n')
  return bytes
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

  const verb = verbFrame(mirrored)
  writeFileSync(join(OUT, 'marco-verbo.png'), encodePng(verb.rgba, verb.width, verb.height))
  const icons = verbIcons(global)

  mkdirSync(join(OUT, 'cursors'), { recursive: true })
  const cursorWad = parseWad(readFileSync(findFile(join(SYSTEM, 'GLOBAL'), 'CURSORES.WAD')))
  const cursors: UiManifest['cursors'] = {}
  for (const cursor of CURSORS) {
    const frames = cursor.frames.map((frame): CursorFrame => {
      const { image: img, rgba } = image(cursorWad, frame.image, 'CURSORES.WAD')
      const file = `cursors/${frame.image.replace(/\.[^.]+$/, '')}.png`
      writeFileSync(join(OUT, file), encodePng(rgba, img.width, img.height))
      return {
        file,
        width: img.width,
        height: img.height,
        hotspot: [frame.hotspot[0], frame.hotspot[1]],
        ticks: frame.n + 1,
      }
    })
    cursors[cursor.name] = { frames }
  }
  const reticleWad = parseWad(readFileSync(findFile(join(SYSTEM, 'OPCIONES'), RETICLE.wad)))
  const reticle = image(reticleWad, RETICLE.image, RETICLE.wad)
  const reticleFile = `cursors/${RETICLE.image.replace(/\.[^.]+$/, '')}.png`
  writeFileSync(
    join(OUT, reticleFile),
    encodePng(reticle.rgba, reticle.image.width, reticle.image.height),
  )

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
    verbs: {
      frame: {
        file: 'marco-verbo.png',
        width: verb.width,
        height: verb.height,
        window: verb.window,
      },
      icons,
    },
    cursors,
    reticle: {
      file: reticleFile,
      width: reticle.image.width,
      height: reticle.image.height,
      hotspot: [RETICLE.hotspot[0], RETICLE.hotspot[1]],
    },
  }
  const scoreBytes = scoreScreen(global)

  writeFileSync(join(OUT, 'ui.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log(
    `UI → ${relative(ROOT, OUT)}: ${COMMANDOS.length} portrait strips, frame and bar, ` +
      `score screen (${Math.round(scoreBytes / 1024)} KB), ` +
      `verb frame, ${Object.keys(icons).length} verb icons and ${CURSORS.length} cursors`,
  )
}

main()

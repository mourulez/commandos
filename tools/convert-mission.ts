// Converts one mission from source-data/original into assets/missions/<id>/.
// Usage: pnpm convert:mission 0000
//
// Output:
//   mission.json   manifest: linked files, WAD used, map size, animated water, goals, counts
//   mis.json       MIS as a generic tree
//   vol.json       map volumes (VolFile)
//   choq.json      CHOQ obstacles (VolFile): solid obstacles for the simulation, not drawn.
//                  Without polygons when the MIS links no CHOQ: the game loads the file anyway
//   sec.json       navmesh (SecFile)
//   sprites.json   WAD images ⇄ VOL names cross-check
//   atlas.json     Pixi spritesheet, keys are the original WAD names
//   atlas.png
//   sprites/*.png  one RGBA PNG per WAD image
//   entities.json  MIS elements and patrols, macros expanded, still pose resolved; alarm sensors
//   texts.json     title, date, place, hints, objectives and end messages (docs/formatos/str.md)
//   briefing.png   the mission's picture for the menu, cropped from BRIEFING/BRnn_RE.BMP
//   minimap.webp   the whole map reduced, for the «Mapa y objetivos» screen
//   interface.json `.INTERFACE`: each commando's verbs, the multiple interface, the faces' order
//   anims.json     the ELEM ANMs those entities use
//   elem-atlas.json, elem-atlas.png   their sprites; keys are `ANM/SPRITE`

import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { actionWarnings } from '../src/formats/actions.ts'
import { resolveSensors } from '../src/formats/alarm.ts'
import { missionPhase, type EntitiesFile } from '../src/formats/entities.ts'
import { resolveInterface } from '../src/formats/interface.ts'
import {
  parseMis,
  resolveBriefingTexts,
  resolveHouseExplosions,
  resolveMissionFiles,
  resolveWater,
} from '../src/formats/mis.ts'
import { resolveMissionGoals } from '../src/formats/mission.ts'
import { parseSec } from '../src/formats/sec.ts'
import { parseStr } from '../src/formats/str.ts'
import { decodeLatin1 } from '../src/formats/text.ts'
import { parseVol, type VolFile } from '../src/formats/vol.ts'
import { decodeWadImage, parseWad } from '../src/formats/wad.ts'
import { packAtlas, spritesheetJson } from './atlas.ts'
import { briefingImageName, cropBriefing } from './briefingArt.ts'
import { runWithFFmpeg } from './audio-processing.ts'
import { convertElements, debrisAnims } from './elements.ts'
import { renderMinimap } from './minimap.ts'
import { missingText, missionTexts, type ObjectivesFile } from './missionTexts.ts'
import { encodePng } from './png.ts'
import { buildSpriteIndex } from './spriteIndex.ts'
import { encodeWebp } from './webp.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(process.env.COMMANDOS_ORIGINAL || join(ROOT, 'source-data', 'original'), 'DATOS')
const MISSIONS_DIR = join(DATA, 'MISIONES')
const WAD_DIR = join(DATA, 'RECURSOS', 'BMPS', 'MAP')
const ELEM_DIR = join(DATA, 'RECURSOS', 'ELEM')
const BRIEFING_DIR = join(DATA, 'BRIEFING')

/** The game's names are upper case, but the copy on disk may not be: match case-insensitively. */
function findFile(dir: string, name: string): string {
  const wanted = name.toUpperCase()
  const found = readdirSync(dir).find((f) => f.toUpperCase() === wanted)
  if (!found) throw new Error(`${name} not found in ${relative(ROOT, dir)}`)
  return join(dir, found)
}

const readText = (path: string) => decodeLatin1(readFileSync(path))

function writeJson(path: string, value: unknown) {
  writeFileSync(path, JSON.stringify(value) + '\n')
}

function main(id: string | undefined) {
  if (!id || !/^\d{4}$/.test(id)) {
    console.error('Usage: pnpm convert:mission <4-digit id>   (e.g. pnpm convert:mission 0000)')
    process.exit(1)
  }
  const out = join(ROOT, 'assets', 'missions', id)
  console.log(`Mission ${id} → ${relative(ROOT, out)}`)

  // 1. MIS: which files make up the mission.
  const misTree = parseMis(readText(findFile(MISSIONS_DIR, `MAPA${id}.MIS`)))
  const files = resolveMissionFiles(misTree, id)
  if (!files.volumes || !files.sectors)
    throw new Error('the MIS does not link .VOLUMENES and .SECTORES')
  if (files.wadMapIsDefault) console.log(`  no .WADMAP in the MIS: assuming ${files.wadMap}`)

  // The texts, first: a missing phrase should fail before the slow part.
  const briefingTexts = resolveBriefingTexts(misTree)
  if (!briefingTexts) throw new Error('the MIS does not link .BRIEFING .TEXTOS')
  const readStr = (name: string) => parseStr(readText(findFile(MISSIONS_DIR, name)))
  const objectivesFile = JSON.parse(
    readFileSync(join(ROOT, 'tools', 'objectives-es.json'), 'utf8'),
  ) as ObjectivesFile
  // What the mission asks for: the same objectives get their phrase and are played.
  const goals = resolveMissionGoals(misTree)
  const objectives = goals.objectives.map((o) => o.name)
  const texts = missionTexts(id, {
    notes: readStr(briefingTexts),
    own: files.texts ? readStr(files.texts) : [],
    global: readStr('GLOBAL.STR'),
    objectives,
    entry: objectivesFile[id],
  })

  const briefingName = briefingImageName(files.introScript)
  const briefing = cropBriefing(readFileSync(findFile(BRIEFING_DIR, briefingName)), briefingName)

  // 2–3. Text formats.
  const vol = parseVol(readText(findFile(MISSIONS_DIR, files.volumes)))
  const choq: VolFile = files.staticDynamic
    ? parseVol(readText(findFile(MISSIONS_DIR, files.staticDynamic)))
    : { mapWidth: vol.mapWidth, mapHeight: vol.mapHeight, polys: [], extraSprites: [] }
  const sec = parseSec(readText(findFile(MISSIONS_DIR, files.sectors)))

  // 4. WAD → per-image PNGs + atlas.
  const wad = parseWad(readFileSync(findFile(WAD_DIR, `${files.wadMap}.WAD`)))
  const decoded = wad.images.map((image) => ({
    image,
    rgba: decodeWadImage(image, wad.palettes[image.paletteId]!),
  }))

  // 5. Fail if a drawn sprite is missing. Everything that can fail on the data runs before the
  // mission's folder is emptied, so a failed conversion leaves the last one as it was.
  const spriteIndex = buildSpriteIndex(wad.images, vol, choq)

  // The animated sea redraws one 256×256 texture of the WAD in place (docs/motor/agua.md).
  const water = resolveWater(misTree)
  if (water) {
    const image = wad.images.find((i) => i.name.toUpperCase() === water.texture.toUpperCase())
    if (!image) console.log(`   warning: .WATER texture ${water.texture} is not in the WAD`)
    else if (image.width !== 256 || image.height !== 256)
      console.log(`   warning: .WATER texture ${water.texture} is not 256×256: not animated`)
  }

  // 6. Entities and their graphics. Missing files are reported, not fatal.
  const elements = convertElements(misTree, MISSIONS_DIR, ELEM_DIR, debrisAnims(vol))
  const elemAtlas = packAtlas(elements.atlasInputs)
  const atlas = packAtlas(
    decoded.map(({ image, rgba }) => ({
      name: image.name,
      width: image.width,
      height: image.height,
      rgba,
      // BMP textures tile across the ground; RLE sprites do not.
      edge: image.kind === 'BMP' ? 'wrap' : 'clamp',
    })),
  )
  const missionInterface = resolveInterface(missionPhase(misTree) ?? [])
  // The houses the header makes destructible (`.AUTOEXPCASAS`, `.CASASFUERTES`).
  const houseExplosions = resolveHouseExplosions(misTree)

  // Before the folder is emptied: it needs FFmpeg.
  const images = new Map(decoded.map(({ image, rgba }) => [image.name, { ...image, rgba }]))
  const minimap = encodeWebp(renderMinimap(vol, images))

  // 7. Write the mission.
  rmSync(out, { recursive: true, force: true })
  mkdirSync(join(out, 'sprites'), { recursive: true })
  for (const { image, rgba } of decoded) {
    writeFileSync(
      join(out, 'sprites', `${image.name}.png`),
      encodePng(rgba, image.width, image.height),
    )
  }
  writeFileSync(join(out, 'atlas.png'), encodePng(atlas.rgba, atlas.width, atlas.height))
  writeJson(join(out, 'atlas.json'), spritesheetJson(atlas, 'atlas.png'))

  writeJson(join(out, 'mis.json'), misTree)
  writeJson(join(out, 'vol.json'), vol)
  writeJson(join(out, 'choq.json'), choq)
  writeJson(join(out, 'sec.json'), sec)
  writeJson(join(out, 'sprites.json'), spriteIndex)
  writeFileSync(
    join(out, 'elem-atlas.png'),
    encodePng(elemAtlas.rgba, elemAtlas.width, elemAtlas.height),
  )
  writeJson(join(out, 'elem-atlas.json'), spritesheetJson(elemAtlas, 'elem-atlas.png'))
  writeJson(join(out, 'anims.json'), elements.anims)
  const entitiesFile: EntitiesFile = {
    entities: elements.entities,
    sensors: resolveSensors(misTree),
    missing: elements.missing,
    warnings: elements.warnings,
  }
  writeJson(join(out, 'entities.json'), entitiesFile)
  writeJson(join(out, 'interface.json'), missionInterface)
  writeJson(join(out, 'texts.json'), texts)
  writeFileSync(join(out, 'minimap.webp'), minimap)
  writeFileSync(
    join(out, 'briefing.png'),
    encodePng(briefing.rgba, briefing.width, briefing.height),
  )

  const tiles = vol.polys.flatMap((p) => p.tiles)
  const manifest = {
    id,
    files,
    mapWidth: vol.mapWidth,
    mapHeight: vol.mapHeight,
    water,
    houseExplosions,
    goals,
    counts: {
      polys: vol.polys.length,
      tiles: tiles.length,
      hiddenTiles: tiles.filter((t) => t.hidden).length,
      choqPolys: choq.polys.length,
      secVertices: sec.vertices.length,
      secSectors: sec.sectors.length,
      wadPalettes: wad.palettes.length,
      wadImages: wad.images.length,
      entities: elements.entities.length,
      allies: missionInterface.allies.length,
      anims: Object.keys(elements.anims).length,
      elemSprites: elements.atlasInputs.length,
    },
    atlas: { width: atlas.width, height: atlas.height },
    elemAtlas: { width: elemAtlas.width, height: elemAtlas.height },
  }
  writeJson(join(out, 'mission.json'), manifest)

  console.log('  ', manifest.counts)
  console.log(`   atlas ${atlas.width}×${atlas.height}`)
  console.log(`   elem-atlas ${elemAtlas.width}×${elemAtlas.height}`)
  for (const what of elements.missing) console.log(`   MISSING: ${what}`)
  if (!objectivesFile[id]) console.log(`   ${missingText(id, objectives)}`)
  for (const warning of elements.warnings) console.log(`   warning: ${warning}`)
  for (const line of actionWarnings(elements.entities)) console.log(line)
  for (const [what, names] of Object.entries(spriteIndex.missing)) {
    if (names.length > 0) console.log(`   not in the WAD (${what}, not drawn): ${names.join(', ')}`)
  }
}

runWithFFmpeg(() => main(process.argv[2]))

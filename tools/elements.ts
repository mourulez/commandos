// Mission entities (MIS + MAC) and their graphics (ELEM ANM + WAD) → entities.json, anims.json
// and one atlas with every sprite those animations use.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { anmSpriteNames, initialSequence, parseAnm, type AnmFile } from '../src/formats/anm.ts'
import {
  BODY_ON_BACK,
  elemFrameName,
  entityDeath,
  missionPhase,
  resolveEntities,
  type MissionEntity,
} from '../src/formats/entities.ts'
import { parseMac } from '../src/formats/mac.ts'
import type { MisList } from '../src/formats/mis.ts'
import { decodeLatin1 } from '../src/formats/text.ts'
import { decodeWadImage, parseWad, type WadImage } from '../src/formats/wad.ts'
import type { AtlasInput } from './atlas.ts'

export interface ElementsOutput {
  entities: MissionEntity[]
  /** Parsed ANMs by name. */
  anims: Record<string, AnmFile>
  /** Atlas inputs; frame names are `ANM/SPRITE` (the same sprite name can differ per WAD). */
  atlasInputs: AtlasInput[]
  /** Missing files or sprites. */
  missing: string[]
  /** Everything else worth reading (unresolved macro variables, ANM quirks). */
  warnings: string[]
}

/** Case-insensitive lookup: the game's names are upper case, the copy on disk may not be. */
function finder(dir: string) {
  const files = new Map(readdirSync(dir).map((f) => [f.toUpperCase(), f]))
  return (name: string): string | undefined => {
    const found = files.get(name.toUpperCase())
    return found === undefined ? undefined : join(dir, found)
  }
}

/**
 * The ANMs a mission needs that no entity names: a bomb (`acBomba`) explodes with EXPLOS1 and
 * leaves a hole of BOQUETET (FUN_004e5480, FUN_004e4c10); whoever dies (`acMuerte`) leaves a pool
 * of SANGRE (FUN_005129d0); a commando with `AuGarfio` carries a body drawn with the graphic of
 * the table at `0x750898` for its own (`BODY_ON_BACK`: COMANDO → MUERTO-C), and the spy also the
 * one of its disguise (ESPIADES → MUERT-ED), which it looks up while disguised.
 */
export function extraAnims(entities: readonly MissionEntity[]): string[] {
  const has = (e: MissionEntity, action: string) =>
    e.actions.some((a) => a.name.toUpperCase() === action)
  const out: string[] = []
  if (entities.some((e) => has(e, 'ACBOMBA'))) out.push('EXPLOS1', 'BOQUETET')
  if (entities.some((e) => entityDeath(e) !== null)) out.push('SANGRE')
  for (const e of entities) {
    if (!has(e, 'AUGARFIO')) continue
    for (const { anim } of e.graphics) {
      const name = anim.toUpperCase()
      const bodies = [BODY_ON_BACK[name], name === 'ESPIA' ? BODY_ON_BACK.ESPIADES : undefined]
      for (const body of bodies) if (body && !out.includes(body)) out.push(body)
    }
  }
  return out
}

export function convertElements(
  misTree: MisList,
  missionsDir: string,
  elemDir: string,
): ElementsOutput {
  const missing: string[] = []
  const warnings: string[] = []
  const inMissions = finder(missionsDir)
  const inElem = existsSync(elemDir) ? finder(elemDir) : () => undefined

  const phase = missionPhase(misTree)
  if (!phase) throw new Error('the MIS has no .FASExxxx [ … ] block')
  const resolved = resolveEntities(phase, (name) => {
    const path = inMissions(`${name}.MAC`)
    return path ? parseMac(decodeLatin1(readFileSync(path))) : undefined
  })
  for (const name of resolved.missingMacros) missing.push(`macro ${name}.MAC`)
  warnings.push(...resolved.warnings)

  // Some ANMs borrow sprites from another WAD (METRALLA.ANM uses DSPV*.RLE from DISPARO.WAD).
  // Indexed only when needed: it means parsing every ELEM WAD.
  let elemIndex: Map<string, { wad: string; image: WadImage; palette: Uint8Array }> | undefined
  const findElsewhere = (sprite: string) => {
    if (!elemIndex) {
      elemIndex = new Map()
      const wads = readdirSync(elemDir).filter((f) => f.toUpperCase().endsWith('.WAD'))
      for (const file of wads.sort()) {
        const wad = parseWad(readFileSync(join(elemDir, file)))
        for (const image of wad.images) {
          const key = image.name.toUpperCase()
          if (!elemIndex.has(key))
            elemIndex.set(key, { wad: file, image, palette: wad.palettes[image.paletteId]! })
        }
      }
    }
    return elemIndex.get(sprite.toUpperCase())
  }

  const animNames = [
    ...new Set([
      ...resolved.entities.flatMap((e) => e.graphics.map((g) => g.anim)),
      ...extraAnims(resolved.entities),
    ]),
  ]
  animNames.sort()
  const anims: Record<string, AnmFile> = {}
  const atlasInputs: AtlasInput[] = []
  for (const name of animNames) {
    const anmPath = inElem(`${name}.ANM`)
    if (!anmPath) {
      missing.push(`${name}.ANM`)
      continue
    }
    const anm = parseAnm(decodeLatin1(readFileSync(anmPath)))
    anims[name] = anm
    for (const w of anm.warnings) warnings.push(`${name}.ANM: ${w}`)

    const wadPath = inElem(`${name}.WAD`)
    if (!wadPath) {
      missing.push(`${name}.WAD`)
      continue
    }
    const wad = parseWad(readFileSync(wadPath))
    const images = new Map(wad.images.map((image) => [image.name.toUpperCase(), image]))
    const lost: string[] = []
    const borrowed = new Map<string, string[]>()
    for (const sprite of anmSpriteNames(anm)) {
      // An empty sprite draws nothing (BOQUETET's NADA).
      if (sprite === '') continue
      const own = images.get(sprite.toUpperCase())
      const found = own
        ? { image: own, palette: wad.palettes[own.paletteId]! }
        : findElsewhere(sprite)
      if (!found) {
        lost.push(sprite)
        continue
      }
      if ('wad' in found) borrowed.set(found.wad, [...(borrowed.get(found.wad) ?? []), sprite])
      atlasInputs.push({
        name: elemFrameName(name, sprite),
        width: found.image.width,
        height: found.image.height,
        rgba: decodeWadImage(found.image, found.palette),
        edge: 'clamp',
      })
    }
    if (lost.length > 0) missing.push(`sprites of ${name}.ANM in no WAD: ${lost.join(', ')}`)
    for (const [wadFile, sprites] of borrowed) {
      warnings.push(`${name}.ANM takes ${sprites.length} sprites from ${wadFile} (${sprites[0]}…)`)
    }
  }

  // The still pose: its sequence, or null if the ANM is missing.
  const entities: MissionEntity[] = resolved.entities.map((entity) => ({
    ...entity,
    graphics: entity.graphics.map((graphic) => {
      const anm = anims[graphic.anim]
      return {
        ...graphic,
        sequence: anm ? (initialSequence(anm, graphic.pose)?.name ?? null) : null,
      }
    }),
  }))
  return { entities, anims, atlasInputs, missing, warnings }
}

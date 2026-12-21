// Mission entities (MIS + MAC) and their graphics (ELEM ANM + WAD) → entities.json, anims.json
// and one atlas with every sprite those animations use.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { anmSpriteNames, initialSequence, parseAnm, type AnmFile } from '../src/formats/anm.ts'
import {
  BODY_ON_BACK,
  elemFrameName,
  entityDeath,
  entityTurret,
  missionPhase,
  resolveEntities,
  type MissionEntity,
} from '../src/formats/entities.ts'
import { debrisAnim } from '../src/formats/debris.ts'
import { parseMac } from '../src/formats/mac.ts'
import { misGet, sameKey, type MisList } from '../src/formats/mis.ts'
import { decodeLatin1 } from '../src/formats/text.ts'
import type { VolFile } from '../src/formats/vol.ts'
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
 * The weapons the entities fire with `auDisparar` (its `.ARMAS`, one word or a list), in upper
 * case.
 */
function firedWeapons(entities: readonly MissionEntity[]): Set<string> {
  const out = new Set<string>()
  for (const e of entities) {
    for (const a of e.actions) {
      if (!sameKey(a.name, 'auDisparar')) continue
      const value = misGet(a.params, 'ARMAS')
      const words = Array.isArray(value) ? value : value === undefined ? [] : [value]
      for (const w of words) if (typeof w === 'string') out.add(w.toUpperCase())
    }
  }
  return out
}

/** The commandos' weapons the port fires, with their muzzle flash in DISPARO.ANM (FUN_00426cf0). */
const GUN_FLASHES: Readonly<Record<string, string>> = {
  PISTOLA: 'DISPAROPISTOLA',
  METRALLETA: 'DISPAROMETRALLETA',
}

/** The commandos' weapons the mission fires that the port models (`GUN_FLASHES`). */
const firedGuns = (entities: readonly MissionEntity[]) =>
  [...firedWeapons(entities)].filter((w) => w in GUN_FLASHES)

/** The mission has a machine-gun nest (`AcNidoMetralleta`, ClassAcNidoMetralleta). */
const hasNest = (entities: readonly MissionEntity[]) =>
  entities.some((e) => e.actions.some((a) => a.name.toUpperCase() === 'ACNIDOMETRALLETA'))

/** The graphics of the vehicles' turrets (`acTorreta .TORRETA .ANIM`: the patrol boat's TLANC). */
const turretAnims = (entities: readonly MissionEntity[]) =>
  entities.flatMap((e) => entityTurret(e)?.anim ?? [])

/**
 * The sequences kept of an extra ANM that is not taken whole: DISPARO.ANM has the flashes of
 * every weapon and vehicle (48 directions some of them), and the port only draws the pistol's
 * and the submachine gun's (DISPAROPISTOLA, DISPAROMETRALLETA, FUN_00426cf0) and the machine-gun
 * nest's (RAFAGANIDO and DISPARONIDO, FUN_00514e80, FUN_00515240); DISPFALL.ANM also has the
 * cannon's splash in the water (FALLOCANONAGUA), and the port only raises the dust (ANDAR,
 * FUN_005d1380). The others are taken whole.
 */
export function extraSequences(entities: readonly MissionEntity[]): Record<string, string[]> {
  const flashes = firedGuns(entities).map((g) => GUN_FLASHES[g]!)
  if (hasNest(entities)) flashes.push('RAFAGANIDO', 'DISPARONIDO')
  // A turret's hot spots flash DISPAROVEHICULOS (FUN_005ec970).
  if (turretAnims(entities).length > 0) flashes.push('DISPAROVEHICULOS')
  if (flashes.length === 0) return {}
  return { DISPARO: flashes, DISPFALL: ['ANDAR'] }
}

/**
 * The ANMs a mission needs that no entity names: a bomb (`acBomba`) or a barrel (`acBarrilExpl`)
 * explodes with EXPLOS1 and leaves a hole of BOQUETET (FUN_004e5480, FUN_004e4c10, FUN_004e42f0),
 * and what its explosion destroys burns with the flames of EXPLCASA (FUN_00503580); a vehicle that
 * blows up (`acExplotaVeh`) burns with those of GRNDEXPL (AnimLlamaradasDinamico, FUN_00501ed0);
 * whoever dies (`acMuerte`) leaves a pool
 * of SANGRE (FUN_005129d0); a commando with `AuGarfio` carries a body drawn with the graphic of
 * the table at `0x750898` for its own (`BODY_ON_BACK`: COMANDO → MUERTO-C), and the spy also the
 * one of its disguise (ESPIADES → MUERT-ED), which it looks up while disguised; whoever fires the
 * pistol or the submachine gun (`auDisparar .ARMAS PISTOLA`, `METRALLETA`) shows its muzzle flash
 * (DISPARO, `extraSequences`) and raises the dust where it misses (DISPFALL, FUN_005d1380), and
 * so do the machine-gun nest (`AcNidoMetralleta`) and a vehicle's turret (`acTorreta`), which is
 * drawn with its own graphic (`.TORRETA .ANIM`).
 */
export function extraAnims(entities: readonly MissionEntity[]): string[] {
  const has = (e: MissionEntity, action: string) =>
    e.actions.some((a) => a.name.toUpperCase() === action)
  const out: string[] = []
  if (entities.some((e) => has(e, 'ACBOMBA') || has(e, 'ACBARRILEXPL')))
    out.push('EXPLOS1', 'BOQUETET', 'EXPLCASA')
  if (entities.some((e) => has(e, 'ACEXPLOTAVEH'))) out.push('GRNDEXPL')
  if (entities.some((e) => entityDeath(e) !== null)) out.push('SANGRE')
  const turrets = turretAnims(entities)
  if (firedGuns(entities).length > 0 || hasNest(entities) || turrets.length > 0)
    out.push('DISPARO', 'DISPFALL')
  for (const anim of turrets) if (!out.includes(anim)) out.push(anim)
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

/**
 * The ANMs of the pieces the VOL's polygons throw when their house burns: the ANM of each of their
 * EXTRAINFO ids (FUN_00628540). Every polygon with one, destroyable or not.
 */
export function debrisAnims(vol: VolFile): string[] {
  const ids = vol.polys.flatMap((p) => (p.extraInfo ?? []).slice(0, 8))
  return [...new Set(ids.flatMap((id) => debrisAnim(id) ?? []))]
}

/** `extra`: other ANMs the mission draws (`debrisAnims`). */
export function convertElements(
  misTree: MisList,
  missionsDir: string,
  elemDir: string,
  extra: readonly string[] = [],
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
      ...extra,
    ]),
  ]
  animNames.sort()
  const kept = extraSequences(resolved.entities)
  const anims: Record<string, AnmFile> = {}
  const atlasInputs: AtlasInput[] = []
  for (const name of animNames) {
    const anmPath = inElem(`${name}.ANM`)
    if (!anmPath) {
      missing.push(`${name}.ANM`)
      continue
    }
    const parsed = parseAnm(decodeLatin1(readFileSync(anmPath)))
    const only = kept[name.toUpperCase()]
    const anm = only
      ? { ...parsed, sequences: parsed.sequences.filter((s) => only.includes(s.name)) }
      : parsed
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

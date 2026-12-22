// What a mission's explosions can destroy, as the game makes it when the mission loads: the trees
// of the VOL (FUN_00556d90), its houses (FUN_0056ee30: `.AUTOEXPCASAS` and the `CASA…` polygons)
// and the elements of the MIS with acExplotaCasa or acExplotaEstatico. No Pixi: the tests run it on
// the converted missions. docs/motor/explosiones.md.

import {
  isMisEntry,
  misCode,
  misGet,
  type MisList,
  type MissionHouseExplosions,
} from '@/formats/mis'
import type { MissionEntity } from '@/formats/entities'
import type { VolPoly } from '@/formats/vol'
import {
  DEFAULT_BURN_TIME,
  DEFAULT_DAMAGE,
  FIRE_LOOP,
  HOUSE_BLAST_TYPE,
  HOUSE_IMPACTS,
  STATIC_BLAST_TYPE,
  STATIC_IMPACTS,
  houseSound,
  impactCounts,
  type DestructibleInit,
  type TileSwap,
} from '@/sim/destructible'
import { debrisAnim } from '@/formats/debris'
import { impactTypeByName, type Volume } from '@/sim/explosion'
import { VEHICLE_BLAST_TYPE, VEHICLE_IMPACTS, WRECK_DEFAULTS, type WreckInit } from '@/sim/wreck'

/** The polygons by name (FUN_00617b70 with its last argument 1: the name itself). */
type Polys = ReadonlyMap<string, VolPoly>

const isFlameTile = (sprite: string) => sprite.toUpperCase().startsWith('-E')

/** FUN_00501000: the flames are the tiles of `.VOLTOKENLLAMAS` whose sprite starts with `-E`. */
function flameCount(polys: Polys, name: string | null): number {
  const poly = name ? polys.get(name) : undefined
  return poly ? poly.tiles.filter((t) => isFlameTile(t.sprite)).length : 0
}

/** The middle of the `.CAMBIATILES` polygons found, where `.SONFIS` sounds (FUN_00500df0). */
function soundPoint(polys: Polys, swaps: readonly TileSwap[], x: number, y: number) {
  const found = swaps.flatMap((s) => polys.get(s.poly) ?? [])
  if (found.length === 0) return [x, y] as const
  const sx = found.reduce((a, p) => a + p.cx, 0) / found.length
  const sy = found.reduce((a, p) => a + p.cy, 0) / found.length
  return [sx, sy] as const
}

/**
 * What it throws when it starts burning (FUN_00500df0): for each `.CAMBIATILES` polygon found, in
 * order, each of its 8 EXTRAINFO ids (a byte each) that has an ANM, from the polygon's centre.
 */
function debrisOf(polys: Polys, swaps: readonly TileSwap[]): DestructibleInit['debris'] {
  return swaps.flatMap((s) => {
    const poly = polys.get(s.poly)
    if (!poly) return []
    return (poly.extraInfo ?? []).slice(0, 8).flatMap((id) => {
      const anim = debrisAnim(id)
      return anim ? [{ at: [poly.cx, poly.cy, poly.cz] as const, anim }] : []
    })
  })
}

/** `.TILES [ from to … ]` as pairs: an odd or empty list gives none (FUN_004ffd30). */
function pairsOf(tiles: readonly string[]): TileSwap['pairs'] {
  if (tiles.length === 0 || tiles.length % 2 !== 0) return []
  const pairs: [string, string][] = []
  for (let i = 0; i < tiles.length; i += 2) pairs.push([tiles[i]!, tiles[i + 1]!])
  return pairs
}

/**
 * A tree (FUN_00556d90): every VOL polygon named ARBOL and digits only, unless an element has that
 * name. A cylinder of its `RADIO` and its height at its centre; acExplotaEstatico with `.TIEMPO 50`,
 * its first tile not hidden and its shadow's (the polygon with an `S` after its name) swapped for
 * nothing, and its flames in `<name>EXP1`. With no sound (the reader gives a tree none).
 */
function trees(vol: readonly VolPoly[], polys: Polys, taken: Set<string>): DestructibleInit[] {
  return vol.flatMap((poly) => {
    if (!/^ARBOL\d+$/.test(poly.name) || taken.has(poly.name)) return []
    taken.add(poly.name)
    const first = (p: VolPoly | undefined) => p?.tiles.find((t) => !t.sprite.startsWith('-'))
    const swaps: TileSwap[] = [poly, polys.get(`${poly.name}S`)].map((p, i) => {
      const tile = first(p)
      return {
        poly: i === 0 ? poly.name : `${poly.name}S`,
        pairs: tile ? [[tile.sprite, 'NADA'] as const] : [],
      }
    })
    const flamePoly = `${poly.name}EXP1`
    return [
      {
        id: poly.name,
        kind: 'static',
        x: poly.cx,
        y: poly.cy,
        z: poly.cz,
        volume: {
          kind: 'cylinder',
          radius: Math.trunc(poly.radius ?? 0),
          height: Math.trunc(poly.height),
        },
        counts: impactCounts(STATIC_IMPACTS),
        burnTime: 50,
        swaps,
        flamePoly,
        flameCount: flameCount(polys, flamePoly),
        blast: { type: STATIC_BLAST_TYPE, ...DEFAULT_DAMAGE },
        burst: null,
        loop: null,
        soundAt: soundPoint(polys, swaps, poly.cx, poly.cy),
        debris: debrisOf(polys, swaps),
      },
    ]
  })
}

/**
 * FUN_0056e9a0's volume for a house made from a polygon: a prism over its points, at the middle of
 * its points, as high as the polygon. ASSUMED: a polygon with no points (none in the two maps)
 * would be a cylinder of its `RADIO` (the game takes two values not read).
 */
function polyVolume(poly: VolPoly): { x: number; y: number; z: number; volume: Volume } {
  if (poly.points.length === 0)
    return {
      x: poly.cx,
      y: poly.cy,
      z: poly.cz,
      volume: { kind: 'cylinder', radius: poly.radius ?? 0, height: poly.height },
    }
  const n = poly.points.length
  const mx = poly.points.reduce((a, p) => a + p[0], 0) / n
  const my = poly.points.reduce((a, p) => a + p[1], 0) / n
  return {
    x: poly.cx + mx,
    y: poly.cy + my,
    z: poly.cz,
    volume: {
      kind: 'prism',
      points: poly.points.map(([px, py]) => [poly.cx + px, poly.cy + py] as [number, number]),
      height: poly.height,
    },
  }
}

/**
 * FUN_0056e5d0: a house whose polygons start with `prefix` (FUN_00617b70 with 0: the start of the
 * name). Its `.CAMBIATILES`, each of those polygons with the same `tiles`, but for the flames'
 * (after 4 letters and the digits, `EXP1`); its counts, all one but for a strong house
 * (`.CASASFUERTES`), which only a bomb destroys; `.TIEMPO 50`; its flames in `<prefix>EXP1`.
 * ClassAcExplotaCasa's own: an explosion of type EXPLOTACASA with ProductorDanoDef's defaults, and
 * its sound by its radius (none for a prism, whose `+0x54` the game does not set: XCA0).
 */
function house(
  poly: VolPoly,
  prefix: string,
  tiles: readonly string[],
  vol: readonly VolPoly[],
  polys: Polys,
  strong: boolean,
): DestructibleInit {
  const swaps = vol
    .filter((p) => p.name.startsWith(prefix) && suffixOf(p.name) !== 'EXP1')
    .map((p) => ({ poly: p.name, pairs: pairsOf(tiles) }))
  const counts = impactCounts(
    HOUSE_IMPACTS,
    strong
      ? { BOMBA: 1, EXPLOSIONMENOR: -1, PEPINAZOTANQUE: -1, EXPLOTAVEH: -1 }
      : { BOMBA: 1, EXPLOSIONMENOR: 1, PEPINAZOTANQUE: 1, EXPLOTAVEH: 1 },
  )
  const at = polyVolume(poly)
  const flamePoly = `${prefix}EXP1`
  return {
    id: poly.name,
    kind: 'house',
    ...at,
    counts,
    burnTime: 50,
    swaps,
    flamePoly,
    flameCount: flameCount(polys, flamePoly),
    blast: { type: HOUSE_BLAST_TYPE, ...DEFAULT_DAMAGE },
    burst: houseSound(at.volume.kind === 'cylinder' ? at.volume.radius : 0),
    loop: FIRE_LOOP,
    soundAt: soundPoint(polys, swaps, at.x, at.y),
    debris: debrisOf(polys, swaps),
  }
}

/** What follows the first 4 letters and the digits after them (FUN_0056ee30, FUN_0056e5d0). */
function suffixOf(name: string): string {
  let i = 4
  while (i < name.length && name[i]! >= '0' && name[i]! <= '9') i++
  return name.slice(i)
}

/**
 * The houses (FUN_0056ee30), unless an element has the polygon's name:
 * - each `.AUTOEXPCASAS` entry: the polygon of its name, a house of that name and its tiles;
 * - each polygon starting with CASA but for the flames' (its suffix `EXP1`): with no suffix or one
 *   starting with A (`CASA01A`), a house of its prefix (`CASA01`) with no tiles; with any other
 *   (`CASA01B`), a part that passes its impacts on to `<prefix>A` (AcTransmiteImpacto), with a
 *   volume of its own. Made in this order, so a name already taken is skipped.
 */
function houses(
  vol: readonly VolPoly[],
  polys: Polys,
  header: MissionHouseExplosions,
  taken: Set<string>,
): DestructibleInit[] {
  const strong = new Set(header.strong)
  const out: DestructibleInit[] = []
  for (const { map, tiles } of header.auto) {
    const poly = polys.get(map)
    if (!poly || taken.has(poly.name)) continue
    taken.add(poly.name)
    out.push(house(poly, map, tiles, vol, polys, strong.has(map)))
  }
  for (const poly of vol) {
    if (!poly.name.startsWith('CASA')) continue
    const suffix = suffixOf(poly.name)
    if (suffix === 'EXP1' || taken.has(poly.name)) continue
    taken.add(poly.name)
    const prefix = poly.name.slice(0, poly.name.length - suffix.length)
    if (suffix === '' || suffix.startsWith('A'))
      out.push(house(poly, prefix, [], vol, polys, strong.has(prefix)))
    else out.push(forwarder(poly.name, polyVolume(poly), `${prefix}A`))
  }
  return out
}

/** A part that only passes its impacts on (AcTransmiteImpacto `.CEREBRO`). */
function forwarder(
  id: string,
  at: { x: number; y: number; z: number; volume: Volume },
  to: string,
): DestructibleInit {
  return {
    id,
    kind: 'house',
    ...at,
    counts: impactCounts({}),
    burnTime: DEFAULT_BURN_TIME,
    swaps: [],
    flamePoly: null,
    flameCount: 0,
    blast: null,
    burst: null,
    loop: null,
    soundAt: [at.x, at.y],
    forwardTo: to,
  }
}

const num = (params: MisList, key: string) => {
  const v = misGet(params, key)
  return typeof v === 'number' ? v : undefined
}
const str = (params: MisList, key: string) => {
  const v = misGet(params, key)
  return typeof v === 'string' || typeof v === 'number' ? String(v) : undefined
}

/**
 * Whether the element goes into the physics' list (`[0x7b72f0]+0x218`): its `.LISTAS` names
 * `CHOC` (FUN_005aa0f0 compares each word with lstrcmpiA, so in any case, and puts it in with
 * FUN_00619830). Without `.LISTAS` it goes into none (RADIOEXP in MAPA0000, DEPOSITO in MAPA0001).
 */
function inPhysicsList(e: MissionEntity): boolean {
  const lists = misGet(e.tree, 'LISTAS')
  const words = Array.isArray(lists) ? lists : [lists]
  return words.some((w) => typeof w === 'string' && w.toUpperCase() === 'CHOC')
}

/** `.CAMBIATILES [ [ .MAPA poly .TILES [ from to … ] ] … ]`. */
function swapsOf(params: MisList): TileSwap[] {
  const list = misGet(params, 'CAMBIATILES')
  if (!Array.isArray(list)) return []
  return list.flatMap((entry) => {
    if (!Array.isArray(entry)) return []
    const poly = str(entry, 'MAPA')
    const tiles = misGet(entry, 'TILES')
    if (poly === undefined) return []
    const names = Array.isArray(tiles)
      ? tiles.flatMap((t) => (typeof t === 'string' || typeof t === 'number' ? [String(t)] : []))
      : []
    return [{ poly, pairs: pairsOf(names) }]
  })
}

/** `.IMPACTOS [ .NAME n … ]` (FUN_005000e0). */
function impactsOf(params: MisList): Record<string, number> {
  const list = misGet(params, 'IMPACTOS')
  const out: Record<string, number> = {}
  if (!Array.isArray(list)) return out
  for (const item of list) {
    if (isMisEntry(item) && typeof item.value === 'number') out[item.key.toUpperCase()] = item.value
  }
  return out
}

/**
 * A vehicle that blows up: its acExplotaVeh (FUN_00506380), or null without one. Its receptor
 * (ReceptorImpactosVeh: VEHICLE_IMPACTS and `.IMPACTOS`), its explosion (ProductorDanoDef:
 * `.RADIO`, `.DANO`, `.TIPOIMPACTO`, EXPLOTAVEH if not given) and its fire (AnimLlamaradasDinamico,
 * FUN_00500990: `.ANM`, `.SEC`, `.TIEMPO`, `.SECEXPLO`, `.SONFIS`, `.SONFISBUCLADO`). The truck's
 * (CAMION.MAC, CAMION_V.MAC): 30 shots, a bomb, a tank's shell or a minor explosion (and a run-over),
 * an explosion of 200 and 180, 200 ticks of fire, XPLO.
 */
export function wreckOf(e: MissionEntity): WreckInit | null {
  const action = e.actions.find((a) => a.name.toUpperCase() === 'ACEXPLOTAVEH')
  if (!action) return null
  const { params } = action
  const typeName = str(params, 'TIPOIMPACTO')
  const type = typeName !== undefined ? impactTypeByName(typeName) : -1
  const radius = num(params, 'RADIO') ?? DEFAULT_DAMAGE.radius
  return {
    counts: impactCounts(VEHICLE_IMPACTS, impactsOf(params)),
    blast:
      radius > 0
        ? {
            type: type >= 0 ? type : VEHICLE_BLAST_TYPE,
            radius,
            power: num(params, 'DANO') ?? DEFAULT_DAMAGE.power,
          }
        : null,
    burnTime: num(params, 'TIEMPO') ?? WRECK_DEFAULTS.burnTime,
    burst: str(params, 'SONFIS') ?? null,
    loop: str(params, 'SONFISBUCLADO') ?? WRECK_DEFAULTS.loop,
    wreckSequence: str(params, 'SECEXPLO') ?? WRECK_DEFAULTS.wreckSequence,
    flameAnim: str(params, 'ANM') ?? WRECK_DEFAULTS.flameAnim,
    flameSequence: str(params, 'SEC') ?? WRECK_DEFAULTS.flameSequence,
  }
}

/** The element's collision as a volume on the map, turned by its angle. */
function entityVolume(e: MissionEntity): Volume {
  const c = e.collision
  if (c?.kind === 'poly') {
    const a = (e.angle * Math.PI) / 180
    const [x, y] = e.position!
    return {
      kind: 'prism',
      height: c.h,
      points: c.vertices.map(
        ([vx, vy]) =>
          [x + vx * Math.cos(a) - vy * Math.sin(a), y + vx * Math.sin(a) + vy * Math.cos(a)] as [
            number,
            number,
          ],
      ),
    }
  }
  return { kind: 'cylinder', radius: c?.r ?? e.collisionRadius, height: c?.h ?? 0 }
}

/**
 * The elements of the MIS that an explosion destroys: an explosion detector (`.DETECTAEXPLOSION`,
 * the list FUN_00619880 fills) with acExplotaCasa (RADIOEXP in MAPA0000) or acExplotaEstatico (with
 * `.CAMBIATILES` or `.VOLTOKENLLAMAS`: the other kind of animation is not modelled). Its reader's
 * keys: `.TIEMPO`, `.CAMBIATILES`, `.VOLTOKENLLAMAS`, `.IMPACTOS`, `.SONFIS`, and ProductorDanoDef's
 * `.RADIO`, `.DANO`, `.QUEMA`, `.EVENTO` and `.TIPOIMPACTO` (`.VOLESTATICO`, RADIOEXP's, is read by nobody: the game has
 * no such string). `.QUEMA` counts only for one in the physics' list (`inPhysicsList`): nobody
 * touches any other. AcTransmiteImpacto with a `.CEREBRO` passes its impacts on; without one
 * (DEPO_SUB in MAPA0001) it finds no receiver on its first impact (FUN_00535760: a debug message)
 * and does nothing, so it is left out.
 */
function elements(
  entities: readonly MissionEntity[],
  polys: Polys,
  taken: Set<string>,
): DestructibleInit[] {
  return entities.flatMap((e): DestructibleInit[] => {
    if (!e.position || e.carried || !num(e.tree, 'DETECTAEXPLOSION')) return []
    const action = (name: string) => e.actions.find((a) => a.name.toUpperCase() === name)
    const casa = action('ACEXPLOTACASA')
    const estatico = action('ACEXPLOTAESTATICO')
    const relay = action('ACTRANSMITEIMPACTO')
    const [x, y, z] = e.position
    const volume = entityVolume(e)
    taken.add(e.name)
    if (!casa && !estatico) {
      const to = relay && str(relay.params, 'CEREBRO')
      return to ? [forwarder(e.name, { x, y, z, volume }, to)] : []
    }
    const params = (casa ?? estatico)!.params
    if (!casa && !misGet(params, 'CAMBIATILES') && !misGet(params, 'VOLTOKENLLAMAS')) return []
    const swaps = swapsOf(params)
    const flamePoly = str(params, 'VOLTOKENLLAMAS') ?? null
    const typeName = str(params, 'TIPOIMPACTO')
    const type = typeName !== undefined ? impactTypeByName(typeName) : -1
    const radius = num(params, 'RADIO') ?? DEFAULT_DAMAGE.radius
    const blastType = type >= 0 ? type : casa ? HOUSE_BLAST_TYPE : STATIC_BLAST_TYPE
    const sound = str(params, 'SONFIS')
    return [
      {
        id: e.name,
        kind: casa ? 'house' : 'static',
        x,
        y,
        z,
        volume,
        counts: impactCounts(casa ? HOUSE_IMPACTS : STATIC_IMPACTS, impactsOf(params)),
        burnTime: num(params, 'TIEMPO') ?? DEFAULT_BURN_TIME,
        swaps,
        flamePoly,
        flameCount: flameCount(polys, flamePoly),
        blast:
          radius > 0
            ? { type: blastType, radius, power: num(params, 'DANO') ?? DEFAULT_DAMAGE.power }
            : null,
        event: misCode(params, 'EVENTO'),
        burst: sound ?? (casa ? houseSound(volume.kind === 'cylinder' ? volume.radius : 0) : null),
        loop: casa ? FIRE_LOOP : null,
        soundAt: soundPoint(polys, swaps, x, y),
        debris: debrisOf(polys, swaps),
        // Only what is in the physics' list is touched (burnOnContact).
        burns: inPhysicsList(e) ? (num(params, 'QUEMA') ?? 0) : 0,
      },
    ]
  })
}

/**
 * Everything of the mission an explosion destroys: the MIS's elements first (their names are
 * taken), then the trees and the houses of the VOL.
 */
export function missionRuins(
  vol: readonly VolPoly[],
  entities: readonly MissionEntity[],
  header: MissionHouseExplosions = { auto: [], strong: [] },
): DestructibleInit[] {
  const polys: Polys = new Map(vol.map((p) => [p.name, p]))
  const taken = new Set(entities.map((e) => e.name))
  const fromMis = elements(entities, polys, new Set())
  return [...fromMis, ...trees(vol, polys, taken), ...houses(vol, polys, header, taken)]
}

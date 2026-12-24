// A small world for the knife, death and bodies' tests: the green beret, the marine and soldiers on
// ten cells of 100 × 100 by three rows.

import type { SequenceInfo } from '../animation'
import { buildNavMesh } from '../nav/navMesh'
import type { Obstacle } from '../nav/obstacles'
import { gridSec, type CellSpec } from '../nav/__tests__/fixtures'
import type { ObjectInit } from '../objects'
import type { KitInput } from '../verbs'
import { World, type Behaviour, type UnitInit, type WorldOptions } from '../world'

export const seq = (
  name: string,
  frames: number,
  distance: number,
  duration: number,
  loop = true,
) => ({ name, frames, directions: 8, distance, duration, loop }) satisfies SequenceInfo

const WALKING: Record<string, SequenceInfo> = {
  ANDAR: seq('ANDAR', 8, 33, 0),
  CORRE: seq('CORRE', 8, 75, 0),
  REPOSO: seq('REPOSO', 1, 0, 2, false),
}

/** COMANDO.ANM, as far as the knife, death and bodies go. */
export const COMANDO: Record<string, SequenceInfo> = {
  ...WALKING,
  SACACUCHILLO: seq('SACACUCHILLO', 4, 0, 13, false),
  MUERTE1: seq('MUERTE1', 6, 0, 14, false),
  MUERTE2: seq('MUERTE2', 6, 0, 14, false),
  HERIDO1: seq('HERIDO1', 1, 0, 5, false),
  LLEVARMUERTO: seq('LLEVARMUERTO', 8, 33, 0),
  COGEBARRIL: seq('COGEBARRIL', 1, 0, 3, false),
  LLEVABARRIL: seq('LLEVABARRIL', 8, 33, 0),
  DESENFUNDAPISTOLA: seq('DESENFUNDAPISTOLA', 3, 0, 6, false),
  APUNTAPISTOLA: seq('APUNTAPISTOLA', 1, 0, 2, false),
  DISPARAPISTOLA: seq('DISPARAPISTOLA', 1, 0, 2, false),
}

/** LANCHIST.ANM: the marine's knife. */
export const LANCHIST: Record<string, SequenceInfo> = {
  ...WALKING,
  SACACUCHILLO: seq('SACACUCHILLO', 4, 0, 13, false),
  MUERTE1: seq('MUERTE1', 7, 0, 14, false),
  MUERTE2: seq('MUERTE2', 6, 0, 14, false),
  HERIDO1: seq('HERIDO1', 1, 0, 5, false),
  DESENFUNDAPISTOLA: seq('DESENFUNDAPISTOLA', 2, 0, 4, false),
  APUNTAPISTOLA: seq('APUNTAPISTOLA', 1, 0, 2, false),
  DISPARAPISTOLA: seq('DISPARAPISTOLA', 1, 0, 2, false),
}

/** FRANCO.ANM: the sniper with his rifle and his pistol. */
export const FRANCO: Record<string, SequenceInfo> = {
  ...LANCHIST,
  DESENFUNDARIFLE: seq('DESENFUNDARIFLE', 3, 0, 6, false),
  APUNTARIFLE: seq('APUNTARIFLE', 1, 0, 2, false),
  DISPARARIFLE: seq('DISPARARIFLE', 1, 0, 2, false),
}

/** ALEMAN2.ANM: a soldier who dies, draws its rifle and fires. */
export const ALEMAN2: Record<string, SequenceInfo> = {
  ...WALKING,
  FUMAR: seq('FUMAR', 20, 0, 80),
  MUERTE1: seq('MUERTE1', 6, 0, 14, false),
  MUERTE2: seq('MUERTE2', 5, 0, 14, false),
  HERIDO1: seq('HERIDO1', 1, 0, 5, false),
  DESENFUNDAR: seq('DESENFUNDAR', 1, 0, 2, false),
  DISPARAR: seq('DISPARAR', 2, 0, 6, false),
}

const DEATH = { charisma: 999 }

/** The green beret of MAPA0000, as far as the knife, the hand, the barrel and bodies go. */
export const BERET: KitInput = {
  items: [
    { token: 'IT_CUCHILLO', available: true },
    { token: 'IT_MANO', available: true },
  ],
  actions: [
    { name: 'acMuerte', charisma: 999 },
    { name: 'auAcuchillar', charisma: 200 },
    { name: 'auGoto', charisma: 200 },
    { name: 'auCoger', charisma: 200 },
    { name: 'auUsar', charisma: 200 },
    { name: 'auCogeBarril', charisma: 200 },
    { name: 'AuGarfio', charisma: 200 },
  ],
}

/** A kit with the pistol too (`auDisparar .ARMAS PISTOLA`, IT_PISTOLA). */
export const armed = (kit: KitInput): KitInput => ({
  ...kit,
  items: [{ token: 'IT_PISTOLA', available: true }, ...kit.items],
  actions: [...(kit.actions ?? []), { name: 'auDisparar', charisma: 200 }],
  weapons: ['PISTOLA'],
})

/** The marine: the knife and the hand, and no AuGarfio. */
export const MARINE: KitInput = {
  items: [
    { token: 'IT_CUCHILLO', available: true },
    { token: 'IT_MANO', available: true },
  ],
  actions: [
    { name: 'acMuerte', charisma: 999 },
    { name: 'auAcuchillar', charisma: 200 },
    { name: 'auGoto', charisma: 200 },
    { name: 'auCoger', charisma: 200 },
  ],
}

/** The sniper of MAPA0001: the rifle with 5 rounds (`.MUNMIRILLA`), the pistol and the hand. */
export const SNIPER: KitInput = {
  items: [
    { token: 'IT_PISTOLA', available: true },
    { token: 'IT_MIRILLA', available: true },
    { token: 'IT_MANO', available: true },
  ],
  actions: [
    { name: 'acMuerte', charisma: 999 },
    { name: 'auGoto', charisma: 200 },
    { name: 'auCoger', charisma: 200 },
    { name: 'auDisparar', charisma: 200 },
  ],
  weapons: ['PISTOLA', 'MIRILLA'],
  ammo: { MIRILLA: 5 },
}

export const sniper = (x: number, y = 150, id = 'A', kit = SNIPER): UnitInit => ({
  id,
  anim: 'FRANCO',
  x,
  y,
  angle: 0,
  sequences: FRANCO,
  leavesFootprints: false,
  kit,
  death: DEATH,
})

export const beret = (x: number, y = 150, id = 'A', kit = BERET): UnitInit => ({
  id,
  anim: 'COMANDO',
  x,
  y,
  angle: 0,
  sequences: COMANDO,
  leavesFootprints: false,
  kit,
  death: DEATH,
})

export const marine = (x: number, y = 150, id = 'B', kit = MARINE): UnitInit => ({
  id,
  anim: 'LANCHIST',
  x,
  y,
  angle: 0,
  sequences: LANCHIST,
  leavesFootprints: false,
  kit,
  death: DEATH,
})

export const soldier = (
  id: string,
  x: number,
  y = 150,
  extra: Partial<UnitInit> & { behaviour?: Behaviour } = {},
): UnitInit => ({
  id,
  anim: 'ALEMAN2',
  x,
  y,
  angle: 180,
  sequences: ALEMAN2,
  leavesFootprints: false,
  death: DEATH,
  ...extra,
})

/** Vista01 with no keys (FUN_005b6820): 800 long, 70° wide, `.ALT` 150, `.PASO` 90; eyes at 29. */
export const SOLDIER_VISION = { range: 800, aperture: 70, head: 0, height: 150, turn: 90, eyes: 29 }

/**
 * A BAP2 soldier of MAPA0000 standing guard (facing west): Vista01, AcVigilar with no sweep,
 * AcBap2 with NERVIOSISMO 1 and AcDisparar with the rifle.
 */
export const sentry = (
  id: string,
  x: number,
  y = 150,
  extra: Partial<UnitInit> & { behaviour?: Behaviour } = {},
): UnitInit =>
  soldier(id, x, y, {
    vision: SOLDIER_VISION,
    watch: { sweep: 0, period: 100, elliptic: true },
    brain: { kind: 'bap2', nerv: 1 },
    gun: { weapon: 0, reload: 15 },
    ...extra,
  })

export const barrel = (id: string, x: number, y = 150): ObjectInit => ({
  id,
  kind: 'barrel',
  macro: 'BARRIL',
  actions: ['acBarrilExpl'],
  anim: 'BARRIL',
  radius: 10,
  height: 20,
  holder: null,
  x,
  y,
})

/** Ten cells of 100 × 100 by three rows, all ground (`typeId` of cell `c`, `r` by `types`). */
export function world(
  units: UnitInit[],
  objects: ObjectInit[] = [],
  types: (c: number, r: number) => number = () => 0,
  options: Omit<WorldOptions, 'objects'> = {},
) {
  const cells = Array.from({ length: 30 }, (_, i) => {
    const c = i % 10
    const r = Math.floor(i / 10)
    return { c, r, typeId: types(c, r) }
  })
  return new World(buildNavMesh(gridSec(cells, 10, 3)), units, { ...options, objects })
}

/**
 * Ten cells of 100 × 100 by three rows, as `world`, each one as `cell` says (null: no cell), with
 * these CHOQ obstacles.
 */
export function worldOn(
  units: UnitInit[],
  cell: (c: number, r: number) => Partial<CellSpec> | null,
  obstacles: Obstacle[] = [],
  objects: ObjectInit[] = [],
) {
  const cells = Array.from({ length: 30 }, (_, i) => {
    const c = i % 10
    const r = Math.floor(i / 10)
    const spec = cell(c, r)
    return spec && { c, r, ...spec }
  }).filter((c) => c !== null)
  return new World(buildNavMesh(gridSec(cells, 10, 3)), units, { objects, obstacles })
}

export const run = (w: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) w.step()
}

export const lines = (w: World) => w.takeSaid().map((s) => s.line)

/** Steps until `done`, `max` ticks at most; returns how many it took. */
export function until(w: World, done: () => boolean, max = 400) {
  let ticks = 0
  while (!done() && ticks < max) {
    w.step()
    ticks++
  }
  return ticks
}

/** A verb with a target at the unit `target`'s feet (the tap on its body). */
export function aim(w: World, unit: string, verb: 'CUCHILLO' | 'MANO', target: string) {
  const t = w.unit(target)!
  w.command({ type: 'verb', unit, verb, target: { x: t.x, y: t.y, unit: t.id, object: null } })
}

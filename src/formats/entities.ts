// Entities of a mission: the MIS `.ELEMENTOS` and `.PATRULLAS` blocks resolved into plain data
// (macros expanded, children flattened, patrols split into soldiers).
// See docs/formatos/entidades.md.

import { expandMacro, type MacFile } from './mac.ts'
import {
  isMisEntry,
  misGet,
  misGetAll,
  sameKey,
  type MisEntry,
  type MisList,
  type MisValue,
} from './mis.ts'

export type EntityCollision =
  | { kind: 'cylinder'; r: number; h: number }
  /** Vertices relative to the entity, before rotating by its angle. */
  | { kind: 'poly'; h: number; vertices: [number, number][] }

export interface EntityAction {
  /** `acMuerte`, `AcPatrulla`… (or a `$Name` left unresolved). */
  name: string
  params: MisList
}

export interface EntityGraphic {
  /** ANM (and WAD) name in DATOS/RECURSOS/ELEM. */
  anim: string
  /** Sequences to try for the still pose, in order (the first sequence if none exists). */
  pose: string[]
  /** The still pose found in the ANM (its first frame is drawn). Null until resolved. */
  sequence: string | null
}

export interface MissionEntity {
  token: string
  /** `.CLASS`: BICHO, BICHOALIADO…; a macro keeps its template's class, or MACRO if it has none. */
  class: string
  macro: string | null
  /** `.BANDO`: ALIADO, ALEMAN, NEUTRAL. */
  side: string | null
  /** World coordinates (same as the SEC). Null for carried items. */
  position: [number, number, number] | null
  /** Degrees: 0 east, clockwise (+y is south). */
  angle: number
  /** Where `angle` came from: the data, the parent element, a patrol route, or 0 by default. */
  angleSource: 'data' | 'parent' | 'route' | 'default'
  graphics: EntityGraphic[]
  collision: EntityCollision | null
  /** `.R` of `.VOLCOLISION`, 10 if there is none (or it is a polygon). */
  collisionRadius: number
  actions: EntityAction[]
  /** `.ORGANOS` as written. */
  organs: MisList | null
  /** Token of the element that contains this one (`.ELEMENTOS` inside an element). */
  parent: string | null
  /** Inside a character: an inventory item, not drawn. */
  carried: boolean
  origin: 'element' | 'patrol'
  /** ASSUMPTION: the data does not give this position (patrol soldiers other than the leader). */
  positionAssumed: boolean
  /** `$Name` placeholders of the macro with no value. */
  unresolved: string[]
  /** The resolved entry (macro expanded), for anything not lifted into the fields above. */
  tree: MisList
}

/** `entities.json`, as `pnpm convert:mission` writes it. */
export interface EntitiesFile {
  entities: MissionEntity[]
  /** Macros, ANMs, WADs or sprites that were referenced and not found. */
  missing: string[]
  warnings: string[]
}

export interface ResolvedEntities {
  entities: MissionEntity[]
  /** Macros referenced but not found. */
  missingMacros: string[]
  warnings: string[]
}

/** Name of an ANM sprite in the ELEM atlas: the same sprite name can differ between WADs. */
export const elemFrameName = (anim: string, sprite: string): string => `${anim}/${sprite}`

/** Default collision radius when `.VOLCOLISION` gives none. */
export const DEFAULT_COLLISION_RADIUS = 10
/** ASSUMPTION: gap between patrol soldiers standing in a row behind their leader (world units). */
export const PATROL_SPACING = 25

const asString = (v: MisValue | null | undefined): string | null =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : null
const asNumber = (v: MisValue | null | undefined): number | null =>
  typeof v === 'number' ? v : null

function asPosition(v: MisValue | null | undefined): [number, number, number] | null {
  if (!Array.isArray(v) || v.length < 2) return null
  const [x, y, z = 0] = v
  return typeof x === 'number' && typeof y === 'number' && typeof z === 'number' ? [x, y, z] : null
}

export function parseCollision(v: MisValue | null | undefined): EntityCollision | null {
  if (!Array.isArray(v)) return null
  const [shape, params] = v
  if (typeof shape !== 'string' || !Array.isArray(params)) return null
  const h = asNumber(misGet(params, 'H')) ?? 0
  if (sameKey(shape, 'CILINDRO')) {
    const r = asNumber(misGet(params, 'R'))
    return r === null ? null : { kind: 'cylinder', r, h }
  }
  if (sameKey(shape, 'POLY')) {
    const vert = misGet(params, 'VERT')
    if (!Array.isArray(vert)) return null
    const vertices = vert.flatMap((p): [number, number][] =>
      Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number'
        ? [[p[0], p[1]]]
        : [],
    )
    return { kind: 'poly', h, vertices }
  }
  return null
}

/** `.ACCIONES [ [ name [ params ] [ more params ] ] … ]`. */
export function parseActions(v: MisValue | null | undefined): EntityAction[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((item): EntityAction[] => {
    if (!Array.isArray(item)) return []
    const name = item.find((x): x is string => typeof x === 'string')
    if (!name) return []
    const params = item.filter((x): x is MisList => Array.isArray(x)).flat()
    return [{ name, params }]
  })
}

/** `.ANIM` names inside `.GRAPH` (an element can have more than one). */
function graphAnims(tree: MisList): string[] {
  const graph = misGet(tree, 'GRAPH')
  if (!Array.isArray(graph)) return []
  return misGetAll(graph, 'ANIM').flatMap((v) => {
    const s = asString(v)
    return s === null || s.startsWith('$') ? [] : [s]
  })
}

/**
 * ASSUMPTION: the gunner of a machine-gun nest (a child of an element with the
 * `AcNidoMetralleta` action) sits at the gun, which CABO.ANM draws with `CANONERO`.
 */
function poseFor(parentActions: readonly EntityAction[]): string[] {
  return parentActions.some((a) => sameKey(a.name, 'AcNidoMetralleta'))
    ? ['CANONERO', 'REPOSO']
    : ['REPOSO']
}

/** Facing of the first leg of a route, in the `.ANGULO` convention (0 east, clockwise). */
function routeAngle(entry: MisList): number | null {
  const routes = misGet(entry, 'RUTADEF')
  if (!Array.isArray(routes) || !Array.isArray(routes[0])) return null
  const points = misGet(routes[0], 'RUTA')
  if (!Array.isArray(points) || points.length < 2) return null
  const [a, b] = points
    .slice(0, 2)
    .map((p) => (Array.isArray(p) ? asPosition(misGet(p, 'XYZ')) : null))
  if (!a || !b) return null
  return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
}

/**
 * Resolves the `.ELEMENTOS` and `.PATRULLAS` of a mission (the `.FASExxxx` block).
 * `loadMacro` returns the parsed `<NAME>.MAC`, or undefined if it does not exist.
 */
export function resolveEntities(
  phase: MisList,
  loadMacro: (name: string) => MacFile | undefined,
): ResolvedEntities {
  const entities: MissionEntity[] = []
  const missingMacros = new Set<string>()
  const warnings: string[] = []
  // `$Name` with no value, per macro, with the tokens that hit it.
  const unresolvedByMacro = new Map<string, Map<string, string[]>>()

  const addElement = (entry: MisList, parent: MissionEntity | null) => {
    let tree = entry
    let macro: string | null = null
    let unresolved: string[] = []
    if (sameKey(asString(misGet(entry, 'CLASS')) ?? '', 'MACRO')) {
      macro = asString(misGet(entry, 'MACRO'))
      const mac = macro === null ? undefined : loadMacro(macro)
      if (!mac) {
        missingMacros.add(macro ?? '(no .MACRO)')
      } else {
        const expansion = expandMacro(mac, entry)
        tree = expansion.tree
        unresolved = expansion.unresolved
      }
    }

    const token = asString(misGet(tree, 'TOKEN')) ?? `(sin token #${entities.length})`
    if (macro && unresolved.length > 0) {
      const byName = unresolvedByMacro.get(macro) ?? new Map<string, string[]>()
      for (const name of unresolved) byName.set(name, [...(byName.get(name) ?? []), token])
      unresolvedByMacro.set(macro, byName)
    }

    const ownAngle = asNumber(misGet(tree, 'ANGULO'))
    const collision = parseCollision(misGet(tree, 'VOLCOLISION'))
    const isCharacter = parent !== null && sameKey(parent.class, 'BICHOALIADO')
    const entity: MissionEntity = {
      token,
      class: asString(misGet(tree, 'CLASS')) ?? 'MACRO',
      macro,
      side: asString(misGet(tree, 'BANDO')),
      position:
        asPosition(misGet(tree, 'XYZ')) ?? (isCharacter ? null : (parent?.position ?? null)),
      angle: ownAngle ?? parent?.angle ?? 0,
      angleSource: ownAngle !== null ? 'data' : parent ? 'parent' : 'default',
      graphics: graphAnims(tree).map((anim) => ({
        anim,
        pose: poseFor(parent?.actions ?? []),
        sequence: null,
      })),
      collision,
      collisionRadius: collision?.kind === 'cylinder' ? collision.r : DEFAULT_COLLISION_RADIUS,
      actions: parseActions(misGet(tree, 'ACCIONES')),
      organs: Array.isArray(misGet(tree, 'ORGANOS')) ? (misGet(tree, 'ORGANOS') as MisList) : null,
      parent: parent?.token ?? null,
      carried: isCharacter,
      origin: 'element',
      positionAssumed: false,
      unresolved,
      tree,
    }
    entities.push(entity)

    const children = misGet(tree, 'ELEMENTOS')
    if (Array.isArray(children)) {
      for (const child of children) if (Array.isArray(child)) addElement(child, entity)
    }
  }

  const elements = misGet(phase, 'ELEMENTOS')
  if (Array.isArray(elements)) {
    for (const entry of elements) if (Array.isArray(entry)) addElement(entry, null)
  }

  const patrols = misGet(phase, 'PATRULLAS')
  if (Array.isArray(patrols)) {
    for (const entry of patrols) {
      if (!Array.isArray(entry)) continue
      const token = asString(misGet(entry, 'TOKEN')) ?? `(patrulla #${entities.length})`
      const count = asNumber(misGet(entry, 'NSOLDIERS')) ?? 1
      const leader = asPosition(misGet(entry, 'XYZ'))
      const dataAngle = asNumber(misGet(entry, 'ANGULO'))
      const fromRoute = dataAngle === null ? routeAngle(entry) : null
      const angle = dataAngle ?? fromRoute ?? 0
      const rad = (angle * Math.PI) / 180
      const cabo = asString(misGet(entry, 'ANIMCABO'))
      const soldier = asString(misGet(entry, 'ANIMSOLDADO')) ?? cabo
      for (let i = 0; i < count; i++) {
        const anim = i === 0 ? cabo : soldier
        // ASSUMPTION: the others stand in a row behind the leader, facing the same way.
        const position: [number, number, number] | null = leader && [
          leader[0] - Math.cos(rad) * PATROL_SPACING * i,
          leader[1] - Math.sin(rad) * PATROL_SPACING * i,
          leader[2],
        ]
        entities.push({
          token: `${token}#${i}`,
          class: 'PATRULLA',
          macro: null,
          side: 'ALEMAN',
          position,
          angle,
          angleSource: dataAngle !== null ? 'data' : fromRoute !== null ? 'route' : 'default',
          graphics: anim ? [{ anim, pose: ['REPOSO'], sequence: null }] : [],
          collision: null,
          collisionRadius: DEFAULT_COLLISION_RADIUS,
          actions: [],
          organs: null,
          parent: null,
          carried: false,
          origin: 'patrol',
          positionAssumed: i > 0,
          unresolved: [],
          tree: entry,
        })
      }
    }
  }

  for (const [macro, byName] of [...unresolvedByMacro].sort(([a], [b]) => (a < b ? -1 : 1))) {
    for (const [name, tokens] of byName) {
      warnings.push(`${macro}.MAC: ${name} has no value (${tokens.join(', ')})`)
    }
  }
  return { entities, missingMacros: [...missingMacros].sort(), warnings }
}

/** The `.FASExxxx [ … ]` block of a MIS tree (the first top-level FASE key). */
export function missionPhase(tree: MisList): MisList | undefined {
  const entry = tree.find(
    (item): item is MisEntry => isMisEntry(item) && /^FASE\d+$/i.test(item.key),
  )
  return entry && Array.isArray(entry.value) ? entry.value : undefined
}

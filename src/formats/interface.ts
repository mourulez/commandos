// The mission's interface: the verbs of each commando (`.INTERFACE .SUBINTERFACES`), the order of
// the faces (`.INFOCARAS`), and what a commando carries for them: its actions with their CARISMA
// and parameters, and its inventory. See docs/motor/verbos.md.

import type { EntityAction, MissionEntity } from './entities.ts'
import { misGet, sameKey, type MisList, type MisValue } from './mis.ts'

/** One verb of a subinterface (`.ITEMS [ [ .TOKEN IT_… ] … ]`), as FUN_005dcf70 reads it. */
export interface InterfaceItem {
  /** `.TOKEN`: `IT_PISTOLA`, `IT_MANO`… */
  token: string
  /** `.DISPONIBLE NO`: the verb exists but starts hidden. */
  available: boolean
  /** `.ACCION`: the action that runs it instead of the usual one (`AUQUIETO`), or null. */
  action: string | null
  /** `.CURSOR`: the mouse cursor while it is armed (`IDC_PISTOLA`), or null. */
  cursor: string | null
}

/** A `SUBINTERFACEALIADO`: one commando's interface. */
export interface AllyInterface {
  /** `.TOKEN`: the commando's token. */
  token: string
  /** `.CARETO`: its face in the game's top bar. */
  face: string | null
  /** `.ITEMS`, in the order of the MIS (it changes from one mission to another). */
  items: InterfaceItem[]
}

/** `SUBINTERFACEMULTIPLE`: the interface with several commandos selected. */
export interface MultipleInterface {
  /** `.ITEMS`: only 5 missions give it any, always `IT_PISTOLA` and `IT_MANO`. */
  items: InterfaceItem[]
  /** `.ELEMUSABLES`: elements of the map the commandos act on (vehicles, buildings, ladders). */
  usable: string[]
}

/** `interface.json`, as `pnpm convert:mission` writes it. */
export interface MissionInterface {
  allies: AllyInterface[]
  multiple: MultipleInterface | null
  /** `.INFOCARAS`: the commandos' tokens in the order of their faces. */
  faces: string[]
}

const asString = (v: MisValue | null | undefined): string | null =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : null

/** The words of a value: one word, or a list of them (`.ARMAS PISTOLA`, `.ARMAS [ … ]`). */
function words(v: MisValue | null | undefined): string[] {
  if (Array.isArray(v))
    return v.flatMap((w) => (typeof w === 'string' || typeof w === 'number' ? [String(w)] : []))
  const s = asString(v)
  return s === null ? [] : [s]
}

/** `.DISPONIBLE NO`; anything else (or nothing) is available. */
const isAvailable = (v: MisValue | null | undefined) => !sameKey(asString(v) ?? 'SI', 'NO')

function parseItems(v: MisValue | null | undefined): InterfaceItem[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((item): InterfaceItem[] => {
    if (!Array.isArray(item)) return []
    const token = asString(misGet(item, 'TOKEN'))
    if (!token) return []
    return [
      {
        token: token.toUpperCase(),
        available: isAvailable(misGet(item, 'DISPONIBLE')),
        action: asString(misGet(item, 'ACCION')),
        cursor: asString(misGet(item, 'CURSOR')),
      },
    ]
  })
}

/**
 * The `.INTERFACE` block of a mission (the `.FASExxxx` block). `.SUBINTERFACES` is a list of
 * `[ CLASS [ params ] ]`; `.INFOCARAS` of `[ CARA [ .TOKEN … ] ]`. Missing parts are empty.
 */
export function resolveInterface(phase: MisList): MissionInterface {
  const block = misGet(phase, 'INTERFACE')
  const out: MissionInterface = { allies: [], multiple: null, faces: [] }
  if (!Array.isArray(block)) return out
  const subs = misGet(block, 'SUBINTERFACES')
  for (const sub of Array.isArray(subs) ? subs : []) {
    if (!Array.isArray(sub)) continue
    const kind = sub.find((x): x is string => typeof x === 'string') ?? ''
    const params = sub.find((x): x is MisList => Array.isArray(x)) ?? []
    if (sameKey(kind, 'SUBINTERFACEMULTIPLE')) {
      out.multiple = {
        items: parseItems(misGet(params, 'ITEMS')),
        usable: words(misGet(params, 'ELEMUSABLES')),
      }
    } else if (sameKey(kind, 'SUBINTERFACEALIADO')) {
      const token = asString(misGet(params, 'TOKEN'))
      if (!token) continue
      out.allies.push({
        token,
        face: asString(misGet(params, 'CARETO')),
        items: parseItems(misGet(params, 'ITEMS')),
      })
    }
  }
  const faces = misGet(block, 'INFOCARAS')
  for (const face of Array.isArray(faces) ? faces : []) {
    if (!Array.isArray(face)) continue
    const params = face.find((x): x is MisList => Array.isArray(x))
    const token = params && asString(misGet(params, 'TOKEN'))
    if (token) out.faces.push(token)
  }
  return out
}

/**
 * The ammunition keys `auDisparar` reads (FUN_00426560), by the weapon they load. `PETARDOS` is
 * read too, but which weapon it loads is not known; `MUNFUSIL`, which some MIS carry, nobody reads.
 */
export const AMMO_KEYS: Readonly<Record<string, string | null>> = {
  MUNPISTOLA: 'PISTOLA',
  MUNMIRILLA: 'MIRILLA',
  MUNMETRA: 'METRALLETA',
  FLECHAS: 'BALLESTA',
  GRANADAS: 'GRANADA',
  PETARDOS: null,
  MUNARPON: 'ARPON',
}

/** What a commando takes into the mission for its verbs, read from its element. */
export interface CommandoLoadout {
  /** The commando's token. */
  token: string
  /** Its `.ACCIONES`: name and `.CARISMA` (0 if not given), in order. */
  actions: { name: string; charisma: number }[]
  /** `auDisparar .ARMAS`: the weapons it can fire. */
  weapons: string[]
  /** The `auDisparar` ammunition keys it gives (AMMO_KEYS), by weapon. */
  ammo: Record<string, number>
  /**
   * The tokens of the objects its `auManeja*` actions handle: `.OBJETOS [ [ .TOKEN … ] ]` of the
   * decoy and the bombs, `.TOKENCEPO` of the trap.
   */
  handles: string[]
  /**
   * The bombs of its `auManejaBomba .OBJETOS` with `.ACTIVABLE SI` (FUN_0042f750, `+0x30` of the
   * entry): charges that wait for the detonator. The others are time bombs, armed when dropped.
   */
  activable: string[]
  /** `AuManejacepo .TOKENCEPO`: the start of its trap's name, or null without the action. */
  trap: string | null
  /** `auInsignia .USOS`, or null. */
  uses: number | null
  /** Its `.ELEMENTOS`: what it carries, with the macro each one is made from. */
  carried: { token: string; macro: string | null }[]
  /**
   * The object it deploys and folds with a verb (ClassAUManejaItem, `auManejaBalsa`): `.OTOK`, the
   * start of the object's name; `.ITTOK`, its verb; `.BICHOSOLTAR`, the commando's animation to
   * put it down (backwards to pick it up). Null if it has none.
   */
  item: ItemHandling | null
  /**
   * `auEscalar .ESCALAMUROS SI` (FUN_004284b0: bit 1 of `bicho+0x30c`): it climbs the walls the
   * SEC marks. Only the green beret's MIS gives it.
   */
  climbsWalls: boolean
}

/** The `.OTOK`, `.ITTOK` and `.BICHOSOLTAR` of ClassAUManejaItem (read by FUN_0042d710). */
export interface ItemHandling {
  action: string
  object: string
  verb: string
  release: string
}

const param = (action: EntityAction | undefined, key: string) =>
  action ? misGet(action.params, key) : undefined

/** The commando's loadout. `entities`: the mission's, to find what it carries. */
export function commandoLoadout(
  commando: MissionEntity,
  entities: readonly MissionEntity[],
): CommandoLoadout {
  const action = (name: string) => commando.actions.find((a) => sameKey(a.name, name))
  const fire = action('auDisparar')
  const ammo: Record<string, number> = {}
  for (const [key, weapon] of Object.entries(AMMO_KEYS)) {
    const value = param(fire, key)
    if (weapon && typeof value === 'number') ammo[weapon] = value
  }
  const handles: string[] = []
  const activable: string[] = []
  let trap: string | null = null
  for (const a of commando.actions) {
    if (!/^auManeja/i.test(a.name)) continue
    const objects = misGet(a.params, 'OBJETOS')
    for (const o of Array.isArray(objects) ? objects : []) {
      const token = Array.isArray(o) ? asString(misGet(o, 'TOKEN')) : null
      if (!token) continue
      handles.push(token)
      const flag = asString(misGet(o as MisList, 'ACTIVABLE'))
      if (sameKey(a.name, 'auManejaBomba') && flag?.toUpperCase() === 'SI') activable.push(token)
    }
    const tokens = words(misGet(a.params, 'TOKENCEPO'))
    handles.push(...tokens)
    if (sameKey(a.name, 'auManejacepo')) trap ??= tokens[0] ?? null
  }
  const uses = param(action('auInsignia'), 'USOS')
  let item: ItemHandling | null = null
  for (const a of commando.actions) {
    const object = asString(misGet(a.params, 'OTOK'))
    const verb = asString(misGet(a.params, 'ITTOK'))
    if (!object || !verb) continue
    item = {
      action: a.name,
      object,
      verb,
      release: asString(misGet(a.params, 'BICHOSOLTAR')) ?? '',
    }
    break
  }
  return {
    token: commando.token,
    actions: commando.actions.map((a) => {
      const charisma = misGet(a.params, 'CARISMA')
      return { name: a.name, charisma: typeof charisma === 'number' ? charisma : 0 }
    }),
    weapons: words(param(fire, 'ARMAS')).map((w) => w.toUpperCase()),
    ammo,
    handles,
    activable,
    trap,
    uses: typeof uses === 'number' ? uses : null,
    carried: entities
      .filter((e) => e.carried && e.parent === commando.token)
      .map((e) => ({ token: e.token, macro: e.macro })),
    item,
    climbsWalls: asString(param(action('auEscalar'), 'ESCALAMUROS'))?.toUpperCase() === 'SI',
  }
}

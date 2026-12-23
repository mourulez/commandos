// Entities of a mission: the MIS `.ELEMENTOS` and `.PATRULLAS` blocks resolved into plain data
// (macros expanded, children flattened, patrols split into soldiers).
// See docs/formatos/entidades.md.

import type { MissionSensors } from './alarm.ts'
import { expandMacro, type MacFile } from './mac.ts'
import {
  isMisEntry,
  misGet,
  misGetAll,
  parseMis,
  sameKey,
  type MisEntry,
  type MisItem,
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

/**
 * `.TIPORUTA`: what a route does past its last point (FUN_00516780 → FUN_00517560). `LOOP` starts
 * again, `PINGPONG` (any word but the others) turns back, `JUMP` jumps to the first point, `EXIT`
 * ends the patrol and `STOPPED` stays on the last point.
 */
export type RouteType = 'LOOP' | 'PINGPONG' | 'JUMP' | 'EXIT' | 'STOPPED'

export interface RoutePoint {
  /** `.XYZ`, world coordinates. */
  position: [number, number, number]
  /** `.ESPERA`: ticks to stand on the point. */
  wait: number
  /** `.ANGULO`: where to face on arriving (degrees); 0 means do not turn. */
  angle: number
  /** `.VELOCIDADTRAMO`: walking speed of the leg (u/tick), the route's `.VEL` if not given. */
  speed: number
  /**
   * `.CONT` (`+0x14`): the element the patroller gets into on the point (a vehicle or a house),
   * or out of, if it is already in a vehicle. Absent if not given.
   */
  link?: string
  /** `.CASA` (`+0x34`): getting out on the point leaves the vehicle as it goes. Absent if 0. */
  house?: number
  /** `.ENLAZAR` (`+0x48`): here an event can change its route (FUN_00518650). Absent if 0. */
  chain?: number
}

/** A patrol route: an `acPatrulla`'s `.PATRULLA [ … ]` or a patrol's `.RUTADEF [ … ]`. */
export interface EntityRoute {
  name: string | null
  type: RouteType
  /** `.VEL`, u/tick: DEFAULT_ROUTE_SPEED if missing or empty (`.VEL [ ]`). */
  speed: number
  points: RoutePoint[]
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
  /**
   * The game's name for it (`bicho+0x14`, copied by FUN_006214c0, 31 characters at most): the
   * `.TOKEN` of an element, `TOKEN_0001`, `TOKEN_0002`… for the members of a patrol. AcPisar
   * seeds its random numbers with it.
   */
  name: string
  /** `.CLASS`: BICHO, BICHOALIADO…; a macro keeps its template's class, or MACRO if it has none. */
  class: string
  macro: string | null
  /** `.BANDO`: ALIADO, ALEMAN, NEUTRAL. */
  side: string | null
  /** World coordinates (same as the SEC). Null for carried items. */
  position: [number, number, number] | null
  /** Degrees: 0 east, clockwise (+y is south). */
  angle: number
  /** Where `angle` came from: the data, the parent element, or 0 by default. */
  angleSource: 'data' | 'parent' | 'default'
  graphics: EntityGraphic[]
  collision: EntityCollision | null
  /** `.R` of `.VOLCOLISION`, 10 if there is none (or it is a polygon). */
  collisionRadius: number
  actions: EntityAction[]
  /** Patrol routes: of its `acPatrulla` action, or of the patrol for a patrol's corporal. */
  routes: EntityRoute[]
  /**
   * A member of a `.PATRULLAS` patrol: 0 the corporal, 1… the soldiers, and the patrol's
   * formation (`.NCOLUMNS`, `.FORMX`, `.FORMY`) and combat keys. Null for the elements.
   */
  formation: {
    index: number
    columns: number
    formX: number
    formY: number
    combat: EntityPatrolCombat
  } | null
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
  /** The mission's sensors by zone (alarm.ts). */
  sensors: MissionSensors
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

/** The game keeps 31 characters of a name (`strncpy` of 0x20 and a 0 at the end, FUN_006214c0). */
const NAME_LENGTH = 31

/**
 * The numbered names of the patrol members (FUN_00570b80): the prefix and a 4-digit counter of
 * that prefix, which goes up before it is used (FUN_00570910), so the first is `0001`. The world
 * empties the counters when a mission starts (FUN_00599bf0, from FUN_0059a070 before it loads
 * the mission). ASSUMPTION: no other name of the mission takes up the table's 50 prefixes.
 */
class NameCounter {
  private readonly counts = new Map<string, number>()

  next(prefix: string): string {
    const n = (this.counts.get(prefix) ?? 0) + 1
    this.counts.set(prefix, n)
    return `${prefix}${String(n).padStart(4, '0')}`.slice(0, NAME_LENGTH)
  }
}

/**
 * Whether the character leaves marks in the snow: it carries `AcPisar`. An element when its
 * actions say so; every member of a patrol, which the game gives it when it creates them
 * (FUN_004684d0, FUN_00468da0).
 */
export function carriesAcPisar(entity: MissionEntity): boolean {
  return entity.origin === 'patrol' || entity.actions.some((a) => sameKey(a.name, 'AcPisar'))
}

/** `acMuerte`'s `.CARISMA` when nothing gives it: the commandos' and the soldiers' macros' 999. */
export const DEATH_CHARISMA = 999

/**
 * The character's `acMuerte` (ClassAcMuerte, docs/motor/muerte.md): what makes it die. An element
 * when its actions say so, with its `.CARISMA` (999 in the commandos' MIS and the soldiers'
 * macros, 600 in `BAP1_MURO`); every member of a patrol, which the game gives it when it creates
 * them (FUN_004684d0, FUN_00468da0), with DEATH_CHARISMA (ASSUMPTION: its value there has not
 * been read). Null: it cannot die (the boat, the vehicles, the barrels).
 */
export function entityDeath(entity: MissionEntity): { charisma: number } | null {
  if (entity.origin === 'patrol') return { charisma: DEATH_CHARISMA }
  const action = entity.actions.find((a) => sameKey(a.name, 'acMuerte'))
  if (!action) return null
  const charisma = misGet(action.params, 'CARISMA')
  return { charisma: typeof charisma === 'number' ? charisma : DEATH_CHARISMA }
}

/** The side of an element (`.BANDO`, FUN_00559320): 0 neutral, 1 German, 2 allied. */
export function entitySide(entity: MissionEntity): 0 | 1 | 2 {
  const side = entity.side?.toUpperCase()
  return side === 'ALEMAN' ? 1 : side === 'ALIADO' ? 2 : 0
}

/** The soldier's brain: AcBap1, AcBanpe1, AcBap2 or AcBanpe2 (`kind`), with its NERVIOSISMO. */
export interface EntityBrain {
  kind: 'bap1' | 'banpe1' | 'bap2' | 'banpe2'
  /** `.NERVIOSISMO`, as AcBap's reader leaves it (FUN_004da390): at least 1; 1 without it. */
  nerv: number
  /**
   * `.CARISMA`: the priority it tells its vision where to look with. Without it, the soldiers'
   * macros' 600 (BAP1.MAC, BAP2.MAC); BANPE1 gives 400.
   */
  charisma: number
}

/** The brains' `.CARISMA` in the soldiers' macros, and AcVigilar's. */
export const BRAIN_CHARISMA_DEFAULT = 600
export const WATCH_CHARISMA_DEFAULT = 400

/** The brains' actions, by the MIS's name (the factory's names, `0x6f7330..`). */
const BRAINS = [
  ['AcBap1', 'bap1'],
  ['AcBanpe1', 'banpe1'],
  ['AcBap2', 'bap2'],
  ['AcBanpe2', 'banpe2'],
] as const

/**
 * The character's `AcBap1`, `AcBanpe1`, `AcBap2` or `AcBanpe2`. An empty macro hole
 * (`$UmbralNerviosismo` with no value in the MIS) reads as no value: NERVIOSISMO 1. Null without
 * one (the patrols' members have none).
 */
export function entityBrain(entity: MissionEntity): EntityBrain | null {
  for (const a of entity.actions) {
    const kind = BRAINS.find(([name]) => sameKey(a.name, name))?.[1]
    if (!kind) continue
    const nerv = asNumber(misGet(a.params, 'NERVIOSISMO'))
    const charisma = asNumber(misGet(a.params, 'CARISMA')) ?? BRAIN_CHARISMA_DEFAULT
    return { kind, nerv: Math.max(1, Math.trunc(nerv ?? 1)), charisma }
  }
  return null
}

/** How a `.PATRULLAS` patrol fights (its reader, FUN_005bec90, and FUN_0054c430). */
export interface EntityPatrolCombat {
  /** `.DISPARARCABO` and `.DISPARARSOLDADO`: the weapon's word, as `.TIPOARMA`. */
  corporalWeapon: string
  soldierWeapon: string
  /** `.NSOLDIERSATTACK`: how many soldiers go for each target, at most. */
  soldiersAttack: number
  /** `.TOLERANCIA`: what it stands from a commando it watches before it attacks. */
  tolerance: number
  /** `.DISTANCIA`: how far from the target the points around it are. */
  distance: number
  /** `.TIEMPORECARGA`: the reload of every weapon. */
  reload: number
  /** `.NONSTOP`: it arrests nobody. */
  nonstop: boolean
  /**
   * `.JAIL`, if an element of the mission has that name (FUN_004665a0, exact); null without one,
   * and then the patrol is as good as `.NONSTOP` (FUN_0054c430).
   */
  jail: string | null
  /** `.HOME`, the same way: the house its reinforcements come out of. */
  home: string | null
  /**
   * `.EXITPOINTS` of the mission's `.INTENDENCIAINFO`, the same for every patrol: where a corporal
   * left alone leaves the map (FUN_00549f40). EXIT_POINTS at most.
   */
  exitPoints: [number, number, number][]
}

/** The ways out the intendencia keeps, at most. */
const EXIT_POINTS = 20

/** What AcDisparar reads (FUN_004fd360): the weapon (0 rifle, 1 submachine gun, 2 pistol) and its reload. */
export interface EntityGun {
  weapon: 0 | 1 | 2
  reload: number
}

/** AcDisparar's reload when the MIS gives none (FUN_004fda00). */
export const GUN_RELOAD = 15

/** AcDisparar's weapon by its word: METRALLETA, PISTOLA, anything else the rifle. */
function weaponOf(word: string | null | undefined): EntityGun['weapon'] {
  const type = word?.toUpperCase()
  return type === 'METRALLETA' ? 1 : type === 'PISTOLA' ? 2 : 0
}

/**
 * The character's `AcDisparar`: `.TIPOARMA` and `.TIEMPORECARGA`. OURS, until it is checked
 * whether the MIS reader treats them the same: `.TIEMPO_RECARGA` (BAP2MET.MAC) counts as
 * `.TIEMPORECARGA`. A patrol's members have theirs from its keys (FUN_004684d0, FUN_00468da0).
 * Null without one.
 */
export function entityGun(entity: MissionEntity): EntityGun | null {
  if (entity.formation) {
    const { index, combat } = entity.formation
    const word = index === 0 ? combat.corporalWeapon : combat.soldierWeapon
    return { weapon: weaponOf(word), reload: combat.reload }
  }
  const action = entity.actions.find((a) => sameKey(a.name, 'AcDisparar'))
  if (!action) return null
  const reload =
    asNumber(misGet(action.params, 'TIEMPORECARGA')) ??
    asNumber(misGet(action.params, 'TIEMPO_RECARGA'))
  return {
    weapon: weaponOf(asString(misGet(action.params, 'TIPOARMA'))),
    reload: reload === null ? GUN_RELOAD : Math.trunc(reload),
  }
}

/** Whether the character leaves logical footprints the soldiers see: it carries `acDejarRastro`. */
export function carriesAcDejarRastro(entity: MissionEntity): boolean {
  return entity.actions.some((a) => sameKey(a.name, 'acDejarRastro'))
}

/**
 * The table at `0x750898` (records of `0x40`): the graphic of a body on the back of a commando
 * with `AuGarfio`, by the commando's graphic (ClassAUGarfio's tick, FUN_0042a290). A disguised spy
 * looks for ESPIADES.
 */
export const BODY_ON_BACK: Readonly<Record<string, string>> = {
  ESPIA: 'MUERTO',
  ESPIAA: 'MUERTO',
  ESPIADES: 'MUERT-ED',
  COMANDO: 'MUERTO-C',
  COMADES: 'MUERT-CD',
}

/**
 * The `.VISTA` organ of a character, as `Vista01` keeps it (reader FUN_005b6150). See
 * docs/motor/vision.md.
 */
export interface EntityVision {
  organ: 'Vista01'
  /** World units: twice `.MOD` (the reader doubles it, `+0x64` and `+0x70`). */
  range: number
  /** `.ANG`, degrees: the whole opening, centred on where the head looks (`+0x68`, `+0x74`). */
  aperture: number
  /** `.CABEZA`, degrees: where the head looks, from the body's facing (`+0x6c`). */
  head: number
  /** `.ALT` (`+0x60`): the vertical opening, half above and half below the eyes. */
  height: number
  /** `.PASO` (`+0x84`). Not used by the cone; kept as read. */
  step: number
}

/** What Vista01's constructor (FUN_005b6820) leaves when a key is missing: `.MOD` 400. */
export const VISION_DEFAULTS: Readonly<Omit<EntityVision, 'organ'>> = {
  range: 800,
  aperture: 70,
  head: 0,
  height: 150,
  step: 90,
}

/**
 * The character's vision, or null if it has none the port draws. A patrol member gets a
 * `Vista01` with no keys (FUN_004672f0 → FUN_00466e20); an element, the one in its `.ORGANOS`.
 * Only `Vista01` is read: `Vista02` (the truck) and `Vista03` are other classes, not modelled.
 * ASSUMPTION: a key left as an unfilled `$Name` counts as missing.
 */
export function entityVision(entity: MissionEntity): EntityVision | null {
  if (entity.origin === 'patrol') return { organ: 'Vista01', ...VISION_DEFAULTS }
  const organ = entity.organs && misGet(entity.organs, 'VISTA')
  const name = Array.isArray(organ) && typeof organ[0] === 'string' ? organ[0] : ''
  if (!Array.isArray(organ) || !sameKey(name, 'Vista01')) return null
  const params = Array.isArray(organ[1]) ? organ[1] : []
  const key = (name: string) => asNumber(misGet(params, name))
  const mod = key('MOD')
  return {
    organ: 'Vista01',
    range: mod === null ? VISION_DEFAULTS.range : mod * 2,
    aperture: key('ANG') ?? VISION_DEFAULTS.aperture,
    head: key('CABEZA') ?? VISION_DEFAULTS.head,
    height: key('ALT') ?? VISION_DEFAULTS.height,
    step: key('PASO') ?? VISION_DEFAULTS.step,
  }
}

/** What `AcVigilar` reads (FUN_0053ca20): the head's sweep. See docs/motor/vision.md. */
export interface EntityWatch {
  /** `.ANGBARRIDO`, degrees: how far the head turns to each side. 0: it does not sweep. */
  sweep: number
  /** `.DEMORA`, ticks: one whole sweep, there and back. 0: it does not sweep. */
  period: number
  /** `.VISTAELIPTICA`: the range shrinks as the head turns (an ellipse). */
  elliptic: boolean
  /** `.CARISMA`: the priority it tells the vision where to look with (400 without it). */
  charisma: number
}

/** What AcVigilar's constructor (FUN_0053cb90) leaves when a key is missing. */
export const WATCH_DEFAULTS: Readonly<EntityWatch> = {
  sweep: 50,
  period: 100,
  elliptic: true,
  charisma: WATCH_CHARISMA_DEFAULT,
}

/**
 * The character's `AcVigilar`, or null if it has none. An element, its action's keys; a patrol
 * member, the patrol's `.VIGILARDEF` (read by FUN_005bec90, handed to every member's AcVigilar
 * by FUN_004684d0 and FUN_00468da0). The keys are read as integers (truncated). A `$Name` with no
 * value is emptied by the macro reader (FUN_005af720 → FUN_005aeb10) but still counts as present,
 * so it reads as 0: BAP2 and BANPE2 in MAPA0000 do not sweep.
 */
export function entityWatch(entity: MissionEntity): EntityWatch | null {
  let params: MisList
  if (entity.origin === 'patrol') {
    const def = misGet(entity.tree, 'VIGILARDEF')
    params = Array.isArray(def) ? def : []
  } else {
    const action = entity.actions.find((a) => sameKey(a.name, 'AcVigilar'))
    if (!action) return null
    params = action.params
  }
  const key = (name: string, fallback: number) => {
    const v = misGet(params, name)
    if (v === undefined || v === null) return fallback
    return typeof v === 'number' ? Math.trunc(v) : 0
  }
  return {
    sweep: key('ANGBARRIDO', WATCH_DEFAULTS.sweep),
    period: key('DEMORA', WATCH_DEFAULTS.period),
    elliptic: key('VISTAELIPTICA', WATCH_DEFAULTS.elliptic ? 1 : 0) !== 0,
    charisma: asNumber(misGet(params, 'CARISMA')) ?? WATCH_DEFAULTS.charisma,
  }
}

/**
 * The radius the game gives a shape, `forma+4` (copied to `bicho+0x54`): a cylinder's `.R`; a
 * polygon's farthest vertex from the entity's point (FUN_0061df30). Null without a shape. Unlike
 * `collisionRadius`, which keeps 10 for a polygon.
 */
export function shapeRadius(shape: EntityCollision | null): number | null {
  if (!shape) return null
  if (shape.kind === 'cylinder') return shape.r
  let radius = 0
  for (const [x, y] of shape.vertices) radius = Math.max(radius, Math.fround(Math.hypot(x, y)))
  return radius
}

/**
 * The `.MOTOR` organ of an element (`.ORGANOS .MOTOR [ MotorLancha [ … ] ]`): its class and the
 * keys the vehicles' common reader takes (MotorVehiculo method 1, FUN_004587b0). Null without one.
 */
export interface EntityMotor {
  /** The organ's class as written: `MotorLancha`, `MotorAuto`, `MotorAliado`… */
  organ: string
  /** `.VELMAX` (`motor+0xb4`): the speed a new point starts at. Null if not given. */
  maxSpeed: number | null
  /** `.WAV`: the engine's sound, by its code in the game's table. Null if not given. */
  sound: string | null
  /**
   * MotorAuto's `.ANGREV` (`motor+0xcc`, FUN_00455ce0): it backs to a point further round than
   * this from its facing (degrees). Null if not given.
   */
  reverseAngle: number | null
  /**
   * MotorAuto's `.CAPGIRO [ gain min max ]` (`motor+0xc4`, `+0xc8`, `+0xc0`, read only with three
   * values): its simulator turns at most `gain` degrees for each unit of its step, none under
   * `min`, never over `max`. Null if not given.
   */
  turnCap: { gain: number; min: number; max: number } | null
}

export function entityMotor(entity: MissionEntity): EntityMotor | null {
  const organ = entity.organs && misGet(entity.organs, 'MOTOR')
  if (!Array.isArray(organ) || typeof organ[0] !== 'string') return null
  const params = Array.isArray(organ[1]) ? organ[1] : []
  const wav = misGet(params, 'WAV')
  const cap = misGet(params, 'CAPGIRO')
  const [gain, min, max] =
    Array.isArray(cap) && cap.length === 3 ? cap.map((c) => (typeof c === 'number' ? c : null)) : []
  return {
    organ: organ[0],
    maxSpeed: asNumber(misGet(params, 'VELMAX')),
    sound: typeof wav === 'string' ? wav : null,
    reverseAngle: asNumber(misGet(params, 'ANGREV')),
    turnCap:
      typeof gain === 'number' && typeof min === 'number' && typeof max === 'number'
        ? { gain, min, max }
        : null,
  }
}

/** One seat of a vehicle (`.INFO`, records of `0x50` read by FUN_0051cb60). */
export interface EntitySeat {
  /** `.ENTRADA`: where the passenger sits, from the vehicle's point before turning by its angle. */
  entry: [number, number, number]
  /** `.SALIDA`: where it gets out (the truck's); null if not given. */
  exit: [number, number, number] | null
  /** `.PINTABLE`: it is drawn on an open vehicle (acVehDescubierto). */
  drawn: boolean
  /** `.ANIMACION`: the sequence it is drawn with; null if not given. */
  animation: string | null
  /** `.ANGULO`: where it faces, from the vehicle's facing (default 0). */
  angle: number
  /** `.ANGULOSALIDA`: where it tries to get out first, from the vehicle's facing; null: −1, none. */
  exitAngle: number | null
}

/** Its `acPilotaje` (ClassAcPilotaje, FUN_0051cb60): what kind of vehicle it is, and its seats. */
export interface EntityPilotage {
  /** `.TIPOVEH` (`+0x78`): TIERRA 1, AGUA 2, AIRE 4, BALSA 8, CABINA 0x20. */
  type: number
  /** `.NORMALVEL` (`+0x80`, default 5) and `.FASTVEL` (`+0x84`, default 10). */
  normalSpeed: number
  fastSpeed: number
  /** `.FTCANSHOOT` (`+0x7c` bit 8): the sniper's rifle can be fired from it. */
  canShoot: boolean
  /** `.SALIDAATIERRA` (`+0x6c`): getting out looks for the shore. */
  toLand: boolean
  /** `.REPARTEIMPACTO` (`+0x3c`): an impact on it is shared out among its passengers. */
  sharesImpact: boolean
  /** `.CHIVABANDO` (`+0x28`): it takes the side of a passenger that gets in. */
  takesSide: boolean
  /** `.NOSIGUECHIVANDO` not 0 (`+0x2c` = 0): empty, it goes back to its own side. */
  givesSideBack: boolean
  /** `.ATROPELLA` (`+0x40`, default 1): it runs over what it hits fast enough. */
  runsOver: boolean
  /** `.FUERZA` (`+0x4c`, default 0): the power of running over somebody. */
  force: number
  seats: EntitySeat[]
}

/** The words of `.TIPOVEH` and `.HABILIDAD`, and their bits (FUN_0051cb60, FUN_00537100). */
const VEHICLE_TYPES: Readonly<Record<string, number>> = {
  TIERRA: 1,
  AGUA: 2,
  AIRE: 4,
  BALSA: 8,
  ARMA_ESTATICA: 0x10,
  CABINA: 0x20,
}

/** The bits of the words of a value: one word or a list of them. */
function wordBits(v: MisValue | null | undefined, table: Readonly<Record<string, number>>): number {
  const words = Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]
  let bits = 0
  for (const w of words) if (typeof w === 'string') bits |= table[w.toUpperCase()] ?? 0
  return bits
}

const findAction = (entity: MissionEntity, name: string) =>
  entity.actions.find((a) => sameKey(a.name, name))

export function entityPilotage(entity: MissionEntity): EntityPilotage | null {
  const action = findAction(entity, 'acPilotaje')
  if (!action) return null
  const p = action.params
  const info = misGet(p, 'INFO')
  const seats = (Array.isArray(info) ? info : []).flatMap((s): EntitySeat[] => {
    if (!Array.isArray(s)) return []
    const entry = asPosition(misGet(s, 'ENTRADA'))
    if (!entry) return []
    const animation = misGet(s, 'ANIMACION')
    return [
      {
        entry,
        exit: asPosition(misGet(s, 'SALIDA')),
        drawn: (asNumber(misGet(s, 'PINTABLE')) ?? 0) !== 0,
        animation: typeof animation === 'string' ? animation : null,
        angle: asNumber(misGet(s, 'ANGULO')) ?? 0,
        exitAngle: asNumber(misGet(s, 'ANGULOSALIDA')),
      },
    ]
  })
  return {
    type: wordBits(misGet(p, 'TIPOVEH'), VEHICLE_TYPES),
    normalSpeed: asNumber(misGet(p, 'NORMALVEL')) ?? 5,
    fastSpeed: asNumber(misGet(p, 'FASTVEL')) ?? 10,
    canShoot: (asNumber(misGet(p, 'FTCANSHOOT')) ?? 0) !== 0,
    toLand: (asNumber(misGet(p, 'SALIDAATIERRA')) ?? 0) !== 0,
    sharesImpact: (asNumber(misGet(p, 'REPARTEIMPACTO')) ?? 0) !== 0,
    takesSide: (asNumber(misGet(p, 'CHIVABANDO')) ?? 0) !== 0,
    givesSideBack: (asNumber(misGet(p, 'NOSIGUECHIVANDO')) ?? 0) !== 0,
    runsOver: (asNumber(misGet(p, 'ATROPELLA')) ?? 1) !== 0,
    force: asNumber(misGet(p, 'FUERZA')) ?? 0,
    seats,
  }
}

/** What ClassAcNidoMetralleta reads (FUN_00513d40), with its constructor's defaults (FUN_00514a80). */
export interface EntityNest {
  /** `.CARISMA`: 100. */
  charisma: number
  /** `.TIEMPO_RECARGA`: 10. */
  reload: number
  /** `.TAMANO_RAFAGA`: 10, at least 1. */
  burst: number
  /** `.AUTOMATICO`: 0. */
  automatic: boolean
  /** `.RADIO_DE_ACCION`: 600. */
  range: number
  /** `.GIRO`: 180; `.BUNKER` makes it 90. */
  turn: number
  /** `.BUNKER`. */
  bunker: boolean
}

/** The machine-gun nest's `AcNidoMetralleta`, or null without one. */
export function entityNest(entity: MissionEntity): EntityNest | null {
  const action = findAction(entity, 'AcNidoMetralleta')
  if (!action) return null
  const key = (name: string) => asNumber(misGet(action.params, name))
  const bunker = (key('BUNKER') ?? 0) !== 0
  return {
    charisma: key('CARISMA') ?? 100,
    reload: Math.trunc(key('TIEMPO_RECARGA') ?? 10),
    burst: Math.max(1, Math.trunc(key('TAMANO_RAFAGA') ?? 10)),
    automatic: (key('AUTOMATICO') ?? 0) !== 0,
    range: key('RADIO_DE_ACCION') ?? 600,
    turn: bunker ? 90 : Math.trunc(key('GIRO') ?? 180),
    bunker,
  }
}

/** What ClassAcMetrallero reads (FUN_0050f740): `.RANGOVISION` (180) and its `.CARISMA`. */
export interface EntityGunner {
  range: number
  charisma: number
}

/** The nest's gunner's `acMetrallero`, or null without one. */
export function entityGunner(entity: MissionEntity): EntityGunner | null {
  const action = findAction(entity, 'acMetrallero')
  if (!action) return null
  return {
    range: Math.trunc(asNumber(misGet(action.params, 'RANGOVISION')) ?? 180),
    charisma: asNumber(misGet(action.params, 'CARISMA')) ?? 300,
  }
}

/**
 * What ClassAcTorreta reads (FUN_005343b0; the defaults, its constructor FUN_00534160): a vehicle's
 * turret (the patrol boat's `acTorreta`). `.ALCANCE`, which the boat's gives, is not one of its
 * keys.
 */
export interface EntityTurret {
  /** `.TORRETA .ANIM`: its graphic. */
  anim: string
  /** `.POSICION [ x y z ]`: where it is drawn from the vehicle's point. */
  position: [number, number, number]
  /** `.LIMITEIZ` (360) and `.LIMITEDE` (0), degrees. */
  left: number
  right: number
  /** `.TIPODISPARO CANON` (METRALLETA by default). */
  cannon: boolean
  /** `.RANGOSEGURIDAD`: 0. */
  safety: number
  /** `.ALCANCEMINIMO`: 100. */
  minRange: number
  /** `.ARCO`: 15. */
  arc: number
  /** `.RAFAGA`: 10. */
  rounds: number
  /** `.RECARGA`: 20. */
  reload: number
  /**
   * `.SONIDOMETRALLETA` (FUN_005cf7d0 on its burst): LANCHA `METL`, TANQUE `METT`, NORMAL `MET0`,
   * PESADA `MET1`; MET0 by default.
   */
  sound: string
}

const TURRET_SOUNDS: Readonly<Record<string, string>> = {
  LANCHA: 'METL',
  TANQUE: 'METT',
  NORMAL: 'MET0',
  PESADA: 'MET1',
}

/** The vehicle's `acTorreta`, or null without one (or without its graphic). */
export function entityTurret(entity: MissionEntity): EntityTurret | null {
  const action = findAction(entity, 'acTorreta')
  if (!action) return null
  const key = (name: string) => asDecimal(misGet(action.params, name) as MisItem | undefined)
  const block = misGet(action.params, 'TORRETA')
  const graph = Array.isArray(block) ? block : []
  const anim = asString(misGet(graph, 'ANIM'))
  if (!anim) return null
  // The MIS writes it inside `.TORRETA` (`.TORRETA [ .ANIM TLANC .POSICION [ 0 0 12 ] ]`).
  const [x = 0, y = 0, z = 0] = numberList(
    misGet(graph, 'POSICION') ?? misGet(action.params, 'POSICION'),
  )
  const sound = asString(misGet(action.params, 'SONIDOMETRALLETA'))?.toUpperCase()
  const kind = asString(misGet(action.params, 'TIPODISPARO'))?.toUpperCase()
  return {
    anim: anim.toUpperCase(),
    position: [x, y, z],
    left: key('LIMITEIZ') ?? 360,
    right: key('LIMITEDE') ?? 0,
    cannon: kind === 'CANON',
    safety: key('RANGOSEGURIDAD') ?? 0,
    minRange: key('ALCANCEMINIMO') ?? 100,
    arc: key('ARCO') ?? 15,
    rounds: Math.trunc(key('RAFAGA') ?? 10),
    reload: Math.trunc(key('RECARGA') ?? 20),
    sound: (sound && TURRET_SOUNDS[sound]) ?? 'MET0',
  }
}

/** The patrol boat's reaction (`acclancha`, ClassAcCLancha): its `.CARISMA` (FUN_004f7830), or null. */
export function entityBoatCrew(entity: MissionEntity): { charisma: number } | null {
  const action = findAction(entity, 'acclancha')
  if (!action) return null
  return { charisma: asNumber(misGet(action.params, 'CARISMA')) ?? 0 }
}

/** A commando's way into vehicles: its `acUsaHab` and its `auUsarVehiculo`. */
export interface EntityRider {
  /** `acUsaHab .HABILIDAD` (`+0x54`): the kinds of vehicle it drives (TIERRA 1, …, BALSA 8). */
  skills: number
  /**
   * `auUsarVehiculo .VEHICULOS` (FUN_00433280): the bits it adds to what it uses (`comando+0x304`):
   * TIERRA 2, AGUA and BALSA 4, ARMA_ESTATICA 0x10.
   */
  use: number
}

const RIDER_USE: Readonly<Record<string, number>> = {
  TIERRA: 2,
  AGUA: 4,
  BALSA: 4,
  ARMA_ESTATICA: 0x10,
}

/** Its `acUsaHab` and `auUsarVehiculo`, or null without the first: it gets into nothing. */
export function entityRider(entity: MissionEntity): EntityRider | null {
  const hab = findAction(entity, 'acUsaHab')
  if (!hab) return null
  const user = findAction(entity, 'auUsarVehiculo')
  return {
    skills: wordBits(misGet(hab.params, 'HABILIDAD'), VEHICLE_TYPES),
    use: user ? wordBits(misGet(user.params, 'VEHICULOS'), RIDER_USE) : 0,
  }
}

/**
 * The element turns the head of its vision round and round while calm: it has `acLVigilar`
 * (ClassAcLVigilar, the patrol boat's), whose MIS block gives nothing but its `.CARISMA`.
 */
export function hasLookout(entity: MissionEntity): boolean {
  return entity.actions.some((a) => sameKey(a.name, 'acLVigilar'))
}

/** One hose of a wake (`.MANGUERAS`, read by FUN_004807f0): where its particles come out. */
export interface WakeHose {
  /** `.POS`: map pixels from the emitter, before turning by the system's angle. */
  x: number
  y: number
  /** `.FORCEMOD`: the speed it throws them at. */
  forceMod: number
  /** `.FORCEANG`, degrees: where it throws them, from the system's angle. */
  forceAngle: number
  /** `.COLOR [ r g b ]`: the first colour of its ramp. */
  color: readonly [number, number, number]
}

/** A character's `AcPSTail` (ClassAcPSTail, init FUN_00521c00): its wake on deep water. */
export interface EntityWake {
  /** `.NPARTICLES`. */
  particles: number
  /** `.PARTICLELIFE`, ticks; null: the system's own (50). */
  life: number | null
  /** `.FIXEDANGLES [ [ from to angle ] … ]`, as written. */
  fixedAngles: readonly (readonly [number, number, number])[]
  hoses: readonly WakeHose[]
}

/**
 * What AcPSTail reads a key from when the MIS does not give it (the text at 0x6ef138). `.NAMEVOL`
 * names the VOL element that draws the particles; the port draws them on the ground.
 */
const WAKE_DEFAULTS = parseMis(`.CARISMA 0 .NAMEVOL BASE .NPARTICLES 1000
  .FIXEDANGLES [ [ -8 7 0 ] [ 7 22 15 ] [ 22 37 30 ] [ 37 52 45 ] [ 52 67 60 ] [ 67 82 75 ]
    [ 82 97 90 ] [ 97 112 105 ] [ 112 127 120 ] [ 127 142 135 ] [ 142 157 150 ] [ 157 172 165 ]
    [ 172 187 180 ] [ 187 202 195 ] [ 202 217 210 ] [ 217 232 225 ] [ 232 247 240 ]
    [ 247 262 255 ] [ 262 277 270 ] [ 277 292 285 ] [ 292 307 300 ] [ 307 322 315 ]
    [ 322 337 330 ] [ 337 352 345 ] ]
  .MANGUERAS [
    [ .POS [ -30 3 ] .WIDTH 10 .HEIGHT 10 .ANG 0 .FORCEMOD 1.0 .FORCEANG 120.0 .COLOR [ 0 63 63 ] ]
    [ .POS [ -30 -3 ] .WIDTH 5 .HEIGHT 5 .ANG 0 .FORCEMOD 1.0 .FORCEANG -120.0 .COLOR [ 0 63 63 ] ]
    [ .POS [ 30 0 ] .WIDTH 5 .HEIGHT 5 .ANG 0 .FORCEMOD 1.0 .FORCEANG 115.0 .COLOR [ 0 127 127 ] ] ]`)

/**
 * A number as the game reads it (`atof`): also a word the MIS reader keeps as text because it does
 * not round-trip, like `1.0` or `-135.0`.
 */
const asDecimal = (v: MisItem | null | undefined): number | null => {
  if (typeof v === 'number') return v
  if (typeof v !== 'string' || v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

const numberList = (v: MisValue | null | undefined): number[] =>
  Array.isArray(v) ? v.flatMap((x) => asDecimal(x) ?? []) : []

/**
 * The character's wake, or null without `AcPSTail`. Each key the MIS leaves out is read from the
 * game's default text (ASSUMPTION: key by key, as the other actions do). `.WIDTH`, `.HEIGHT` and
 * `.ANG` of a hose are read by the game but not used by the water's particles. ASSUMPTION: a key
 * missing in a hose reads 0.
 */
export function entityWake(entity: MissionEntity): EntityWake | null {
  const action = entity.actions.find((a) => sameKey(a.name, 'AcPSTail'))
  if (!action) return null
  const key = (name: string) => misGet(action.params, name) ?? misGet(WAKE_DEFAULTS, name)
  const angles = key('FIXEDANGLES')
  const hoses = key('MANGUERAS')
  return {
    particles: Math.max(0, Math.trunc(asDecimal(key('NPARTICLES')) ?? 0)),
    life: asDecimal(misGet(action.params, 'PARTICLELIFE')),
    fixedAngles: (Array.isArray(angles) ? angles : []).flatMap((a) => {
      if (!Array.isArray(a)) return []
      const [from = 0, to = 0, angle = 0] = numberList(a)
      return [[from, to, angle] as const]
    }),
    hoses: (Array.isArray(hoses) ? hoses : []).flatMap((h): WakeHose[] => {
      if (!Array.isArray(h)) return []
      const [x = 0, y = 0] = numberList(misGet(h, 'POS'))
      const [r = 0, g = 0, b = 0] = numberList(misGet(h, 'COLOR'))
      return [
        {
          x,
          y,
          forceMod: asDecimal(misGet(h, 'FORCEMOD')) ?? 0,
          forceAngle: asDecimal(misGet(h, 'FORCEANG')) ?? 0,
          color: [r, g, b],
        },
      ]
    }),
  }
}

/** Name of an ANM sprite in the ELEM atlas: the same sprite name can differ between WADs. */
export const elemFrameName = (anim: string, sprite: string): string => `${anim}/${sprite}`

/** `.VEL` of a route that does not give one (FUN_00516780: the float 1.5). */
export const DEFAULT_ROUTE_SPEED = 1.5

/** Default collision radius when `.VOLCOLISION` gives none. */
export const DEFAULT_COLLISION_RADIUS = 10
/**
 * What the game's patrol reader (FUN_005bec90) takes when a key is missing: soldiers besides the
 * corporal, their graphics, the formation (columns and gaps across and along, world units) and
 * how it fights.
 */
export const PATROL_DEFAULTS = {
  soldiers: 4,
  animCabo: 'CABO',
  animSoldado: 'ALEGABAR',
  columns: 2,
  formX: 40,
  formY: 30,
  weapon: 'FUSIL',
  soldiersAttack: 5,
  tolerance: 100,
  distance: 200,
  reload: GUN_RELOAD,
} as const

/**
 * Where the game creates soldier `i` (0-based) of a patrol, after its corporal (FUN_0046aac0):
 * rows of `columns` soldiers, `formY` apart along the angle, centred across it `formX` apart.
 * The along offset goes along `(cos a, −sin a)` and the across one along `(−sin a, −cos a)`, as
 * the code does it (with y growing south, that mirrors the angle).
 */
export function patrolSoldierPosition(
  leader: readonly [number, number, number],
  angle: number,
  i: number,
  columns: number,
  formX: number,
  formY: number,
): [number, number, number] {
  const rad = Math.fround(angle * 0.017453292)
  const c = Math.fround(Math.cos(rad))
  const s = Math.fround(Math.sin(rad))
  const along = (Math.trunc(i / columns) + 1) * formY
  const across = formX * (1 - columns) * 0.5 + (i % columns) * formX
  return [leader[0] + c * along - s * across, leader[1] - along * s - c * across, leader[2]]
}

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

/** A value the game reads as a number: a missing key or an empty list (`.VEL [ ]`) is none. */
const presentNumber = (v: MisValue | null | undefined): number | null =>
  typeof v === 'number' ? v : Array.isArray(v) && typeof v[0] === 'number' ? v[0] : null

/** A point's `.CONT`, `.CASA` and `.ENLAZAR` (FUN_00516780), only when given. */
function linkOf(p: MisList): Pick<RoutePoint, 'link' | 'house' | 'chain'> {
  const link = asString(misGet(p, 'CONT'))
  const house = Math.trunc(presentNumber(misGet(p, 'CASA')) ?? 0)
  const chain = Math.trunc(presentNumber(misGet(p, 'ENLAZAR')) ?? 0)
  return { ...(link ? { link } : {}), ...(house ? { house } : {}), ...(chain ? { chain } : {}) }
}

/** One route, as FUN_00516780 reads it. */
export function parseRoute(route: MisList): EntityRoute {
  const kind = asString(misGet(route, 'TIPORUTA'))?.toUpperCase()
  const type: RouteType =
    kind === undefined || kind === 'LOOP'
      ? 'LOOP'
      : kind === 'JUMP' || kind === 'EXIT' || kind === 'STOPPED'
        ? kind
        : 'PINGPONG'
  const speed = presentNumber(misGet(route, 'VEL')) ?? DEFAULT_ROUTE_SPEED
  const list = misGet(route, 'RUTA')
  const points = (Array.isArray(list) ? list : []).flatMap((p): RoutePoint[] => {
    if (!Array.isArray(p)) return []
    return [
      {
        position: asPosition(misGet(p, 'XYZ')) ?? [0, 0, 0],
        wait: Math.trunc(presentNumber(misGet(p, 'ESPERA')) ?? 0),
        angle: presentNumber(misGet(p, 'ANGULO')) ?? 0,
        speed: presentNumber(misGet(p, 'VELOCIDADTRAMO')) ?? speed,
        ...linkOf(p),
      },
    ]
  })
  return { name: asString(misGet(route, 'NOMBRE')), type, speed, points }
}

/** A list of routes (`.PATRULLA [ [ … ] … ]`, `.RUTADEF [ [ … ] … ]`). */
function parseRoutes(v: MisValue | null | undefined): EntityRoute[] {
  if (!Array.isArray(v)) return []
  return v.filter((r): r is MisList => Array.isArray(r)).map(parseRoute)
}

/** The routes of an element's `acPatrulla` action. */
function actionRoutes(actions: readonly EntityAction[]): EntityRoute[] {
  const patrol = actions.find((a) => sameKey(a.name, 'acPatrulla'))
  return patrol ? parseRoutes(misGet(patrol.params, 'PATRULLA')) : []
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
  const names = new NameCounter()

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

    const dataToken = asString(misGet(tree, 'TOKEN'))
    const token = dataToken ?? `(sin token #${entities.length})`
    if (macro && unresolved.length > 0) {
      const byName = unresolvedByMacro.get(macro) ?? new Map<string, string[]>()
      for (const name of unresolved) byName.set(name, [...(byName.get(name) ?? []), token])
      unresolvedByMacro.set(macro, byName)
    }

    const ownAngle = asNumber(misGet(tree, 'ANGULO'))
    const collision = parseCollision(misGet(tree, 'VOLCOLISION'))
    const isCharacter = parent !== null && sameKey(parent.class, 'BICHOALIADO')
    const actions = parseActions(misGet(tree, 'ACCIONES'))
    const entity: MissionEntity = {
      token,
      // The loader creates the bicho with its `.TOKEN` (FUN_005acc30 → FUN_0055ca10).
      // ASSUMPTION: without one, an empty name.
      name: (dataToken ?? '').slice(0, NAME_LENGTH),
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
      actions,
      routes: actionRoutes(actions),
      formation: null,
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

  /** The name an element has, exactly; null if none has it (FUN_004665a0). */
  const elementCalled = (name: string | null) =>
    entities.some((e) => e.origin === 'element' && e.name === name) ? name : null
  const intendencia = misGet(phase, 'INTENDENCIAINFO')
  const exits = Array.isArray(intendencia) ? misGet(intendencia, 'EXITPOINTS') : undefined
  const exitPoints = (Array.isArray(exits) ? exits : [])
    .flatMap((point) => {
      const at = Array.isArray(point) ? asPosition(point) : null
      return at ? [at] : []
    })
    .slice(0, EXIT_POINTS)

  const patrols = misGet(phase, 'PATRULLAS')
  let patrolCount = 0
  if (Array.isArray(patrols)) {
    for (const entry of patrols) {
      if (!Array.isArray(entry)) continue
      const dataToken = asString(misGet(entry, 'TOKEN'))
      const token = dataToken || `(patrulla #${entities.length})`
      // FUN_0046aac0: the members' names start with `TOKEN_`, or without a token with
      // `PATRULLA(A)_`, `(B)_`… ASSUMPTION: the letter counts the patrols before this one (the
      // world's `+0xd2c`, which FUN_00465950 increments).
      const prefix = dataToken
        ? `${dataToken}_`
        : `PATRULLA(${String.fromCharCode(65 + patrolCount)})_`
      patrolCount++
      // The reader truncates these to integers (FUN_006519c0).
      const int = (key: string, fallback: number) => {
        const v = asNumber(misGet(entry, key))
        return v === null ? fallback : Math.trunc(v)
      }
      const soldiers = int('NSOLDIERS', PATROL_DEFAULTS.soldiers)
      const columns = Math.max(1, int('NCOLUMNS', PATROL_DEFAULTS.columns))
      const formX = int('FORMX', PATROL_DEFAULTS.formX)
      const formY = int('FORMY', PATROL_DEFAULTS.formY)
      const combat: EntityPatrolCombat = {
        corporalWeapon: asString(misGet(entry, 'DISPARARCABO')) ?? PATROL_DEFAULTS.weapon,
        soldierWeapon: asString(misGet(entry, 'DISPARARSOLDADO')) ?? PATROL_DEFAULTS.weapon,
        soldiersAttack: int('NSOLDIERSATTACK', PATROL_DEFAULTS.soldiersAttack),
        tolerance: int('TOLERANCIA', PATROL_DEFAULTS.tolerance),
        distance: int('DISTANCIA', PATROL_DEFAULTS.distance),
        reload: int('TIEMPORECARGA', PATROL_DEFAULTS.reload),
        nonstop: int('NONSTOP', 0) !== 0,
        jail: elementCalled(asString(misGet(entry, 'JAIL'))),
        home: elementCalled(asString(misGet(entry, 'HOME'))),
        exitPoints,
      }
      const leader = asPosition(misGet(entry, 'XYZ'))
      // Without `.ANGULO` the reader leaves 0.
      const dataAngle = asNumber(misGet(entry, 'ANGULO'))
      const angle = dataAngle ?? 0
      const cabo = asString(misGet(entry, 'ANIMCABO')) ?? PATROL_DEFAULTS.animCabo
      const soldier = asString(misGet(entry, 'ANIMSOLDADO')) ?? PATROL_DEFAULTS.animSoldado
      // The corporal at `.XYZ`, then `.NSOLDIERS` soldiers in formation (FUN_0046aac0).
      for (let i = 0; i <= soldiers; i++) {
        const anim = i === 0 ? cabo : soldier
        const position: [number, number, number] | null =
          leader &&
          (i === 0 ? leader : patrolSoldierPosition(leader, angle, i - 1, columns, formX, formY))
        entities.push({
          token: `${token}#${i}`,
          // The corporal first, then the soldiers in order: the same counter numbers them all.
          name: names.next(prefix),
          class: 'PATRULLA',
          macro: null,
          side: 'ALEMAN',
          position,
          angle,
          angleSource: dataAngle !== null ? 'data' : 'default',
          graphics: anim ? [{ anim, pose: ['REPOSO'], sequence: null }] : [],
          collision: null,
          collisionRadius: DEFAULT_COLLISION_RADIUS,
          actions: [],
          // The patrol's routes go with its corporal.
          routes: i === 0 ? parseRoutes(misGet(entry, 'RUTADEF')) : [],
          formation: { index: i, columns, formX, formY, combat },
          organs: null,
          parent: null,
          carried: false,
          origin: 'patrol',
          positionAssumed: false,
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

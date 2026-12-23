// What a mission puts in the simulation, read from its entities: the characters, the commandos and
// their kits, the objects the world models, and the World built from them. No Pixi: the game
// session draws it, and the tests run it on the converted missions.

import {
  entityReactivities,
  entitySensors,
  patrolEvents,
  waitsForEvent,
  type MissionSensors,
  type ZoneSensor,
} from '@/formats/alarm'
import type { AnmFile } from '@/formats/anm'
import {
  carriesAcDejarRastro,
  carriesAcPisar,
  entityBoatCrew,
  entityBrain,
  entityDeath,
  entityGun,
  entityGunner,
  entityMotor,
  entityNest,
  entityPilotage,
  entityRider,
  entitySide,
  entityTurret,
  entityVision,
  entityWake,
  entityWatch,
  hasLookout,
  shapeRadius,
  type MissionEntity,
} from '@/formats/entities'
import { commandoLoadout, type MissionInterface } from '@/formats/interface'
import { misGet } from '@/formats/mis'
import type { MissionGoals } from '@/formats/mission'
import type { SecFile } from '@/formats/sec'
import type { VolPoly } from '@/formats/vol'
import type { AlarmInit, ZoneSensorInit } from '@/sim/alarm'
import { frameAt, sequenceTable } from '@/sim/animation'
import { COMMANDOS } from '@/sim/constants'
import { DEFAULT_FOOTPRINT_CAPACITY, footprintGround, type GroundPolygon } from '@/sim/footprints'
import { CRAFT_TYPE, type CraftParams } from '@/sim/craft'
import { NEST_SEQ } from '@/sim/nest'
import { buildNavMesh, type NavMesh } from '@/sim/nav/navMesh'
import { obstaclesFromVol } from '@/sim/nav/obstacles'
import type { LadderParams } from '@/sim/ladder'
import { EXPLOSION, objectKind, type ObjectInit } from '@/sim/objects'
import { patrolRoute } from '@/sim/patrol'
import { SoldierBrains } from '@/sim/soldiers'
import { squadBehaviours } from '@/sim/squad'
import type { KitInput } from '@/sim/verbs'
import { DEFAULT_MAX_SPEED, vehicleKind, type VehicleParams } from '@/sim/vehicle'
import { SOLDIER_EYES, type VisionParams } from '@/sim/vision'
import type { WaterParams } from '@/sim/water'
import type { DestructibleInit } from '@/sim/destructible'
import { HOUSE_TYPE, World, type Behaviour, type HouseInit, type Unit } from '@/sim/world'
import { isDrawable } from '../map/entityPose'
import { worldToScreen } from '../map/projection'
import { wreckOf } from './missionRuins'
import { squadOrder } from './selection'

/**
 * The green beret: the character whose ANM can camouflage and carry a barrel (COMANDO). The
 * spec picks it this way because the MIS gives no class for it.
 */
export function isGreenBeret(entity: MissionEntity, anims: Readonly<Record<string, AnmFile>>) {
  return entity.graphics.some(({ anim }) => {
    const names = anims[anim]?.sequences.map((s) => s.name) ?? []
    return names.includes('CAMUFLARSE') && names.includes('LLEVABARRIL')
  })
}

/**
 * A character: an entity that walks (an `ANDAR` of 8 directions with more than one frame), standing
 * on the map on its own, or starting in a vehicle (the truck's driver, the machine-gun nest's
 * gunner). Characters are simulated and drawn live, not baked.
 */
export function isCharacter(
  entity: MissionEntity,
  anims: Readonly<Record<string, AnmFile>>,
  /** The vehicles a character may start in (`isPilot`): with one of them as parent, it is one. */
  vehicles: ReadonlySet<string> = new Set(),
) {
  if (entity.carried || !entity.position) return false
  if (entity.parent && !vehicles.has(entity.parent)) return false
  return entity.graphics.some(({ anim }) => {
    const walk = anims[anim]?.sequences.find((s) => s.name === 'ANDAR')
    return walk !== undefined && walk.frames.length > 1 && walk.frames[0]?.length === 8
  })
}

/**
 * A vehicle that drives on its own: an element on the map with a `.MOTOR` whose simulator is
 * modelled (`vehicleKind`: the patrol boat's MotorLancha). It is simulated and drawn live, like a
 * character. A vehicle with a pilot inside (the truck's `.PILOTO`) is not one yet: its motor is
 * not modelled. The raft is an object the world models (`missionObjects`), with its motor in it.
 */
export function isVehicle(entity: MissionEntity): boolean {
  if (entity.carried || entity.parent || !entity.position || entity.graphics.length === 0)
    return false
  if (objectKind(entity.actions.map((a) => a.name)) !== null) return false
  const motor = entityMotor(entity)
  return motor !== null && vehicleKind(motor.organ) !== null
}

/** A vehicle's motor (`isVehicle`), or null if it is not one. */
function vehicleOf(entity: MissionEntity): VehicleParams | null {
  const motor = entityMotor(entity)
  const kind = motor && vehicleKind(motor.organ)
  if (!motor || !kind) return null
  return {
    kind,
    // Without `.VELMAX` the reader leaves MotorVehiculo's constructor's value.
    maxSpeed: motor.maxSpeed ?? DEFAULT_MAX_SPEED,
    radius: shapeRadius(entity.collision) ?? entity.collisionRadius,
    hull: entity.collision?.kind === 'poly' ? entity.collision.vertices : [],
    sequence: entity.graphics[0]!.sequence ?? '',
    sound: motor.sound,
    ...(motor.reverseAngle !== null ? { reverseAngle: motor.reverseAngle } : {}),
    ...(motor.turnCap ? { turnCap: motor.turnCap } : {}),
  }
}

/**
 * A vehicle the commandos get into and drive (the raft, the truck): its acPilotaje and its
 * `.MOTOR`, if it has both and the motor is modelled. Null otherwise.
 */
function craftOf(entity: MissionEntity): CraftParams | null {
  const nest = nestCraft(entity)
  if (nest) return nest
  const pilotage = entityPilotage(entity)
  const motor = vehicleOf(entity)
  if (!pilotage || !motor) return null
  return {
    type: pilotage.type,
    normalSpeed: pilotage.normalSpeed,
    fastSpeed: pilotage.fastSpeed,
    canShoot: pilotage.canShoot,
    toLand: pilotage.toLand,
    sharesImpact: pilotage.sharesImpact,
    takesSide: pilotage.takesSide,
    givesSideBack: pilotage.givesSideBack,
    runsOver: pilotage.runsOver,
    force: pilotage.force,
    seats: pilotage.seats.map((s) => ({
      entry: s.entry,
      drawn: s.drawn,
      animation: s.animation,
      angle: s.angle,
      exitAngle: s.exitAngle,
    })),
    open: entity.actions.some((a) => a.name.toUpperCase() === 'ACVEHDESCUBIERTO'),
    motor,
  }
}

/**
 * The habitáculo ClassAcNidoMetralleta's constructor builds (FUN_00514a80, `+0x100`): of
 * ARMA_ESTATICA (`+0x110` = 0x10), one seat at its point with CANONERO, drawn by its
 * acVehDescubierto; it takes the side of whoever sits at it and is neutral again empty
 * (MSGA_ENTRA_EN_HABITACULO, MSGA_SALIDA_DE_HABITACULO). Its `MotorObjeto .FIJO` does not drive:
 * the world turns the nest, never moves it. Null: no AcNidoMetralleta.
 */
function nestCraft(entity: MissionEntity): CraftParams | null {
  const nest = entityNest(entity)
  if (!nest) return null
  const open = entity.actions.some((a) => a.name.toUpperCase() === 'ACVEHDESCUBIERTO')
  return {
    type: CRAFT_TYPE.staticGun,
    normalSpeed: 0,
    fastSpeed: 0,
    canShoot: false,
    toLand: false,
    sharesImpact: false,
    takesSide: true,
    givesSideBack: true,
    runsOver: false,
    force: 0,
    seats: [{ entry: [0, 0, 0], drawn: open, animation: 'CANONERO', angle: 0, exitAngle: null }],
    open,
    motor: {
      kind: 'car',
      maxSpeed: 0,
      radius: entity.collisionRadius,
      hull: [],
      sequence: nest.bunker ? NEST_SEQ.bunker : NEST_SEQ.still,
      sound: null,
    },
  }
}

/**
 * A commando the player controls: a character of the `BICHOALIADO` class (the allies; in MAPA0000
 * the green beret, the marine and the driver).
 */
export function isCommando(entity: MissionEntity, anims: Readonly<Record<string, AnmFile>>) {
  return entity.class.toUpperCase() === 'BICHOALIADO' && isCharacter(entity, anims)
}

/**
 * The commandos in the order of their portraits: the mission's `.INFOCARAS` (`faces`, their tokens),
 * then the game's table (COMMANDOS). That the faces' order is the one on screen is INFERRED.
 */
export function commandosOf(
  entities: readonly MissionEntity[],
  anims: Readonly<Record<string, AnmFile>>,
  faces: readonly string[] = [],
): MissionEntity[] {
  return squadOrder(
    entities.filter((e) => isCommando(e, anims)),
    (e) => e.name.toUpperCase(),
    [...faces.map((f) => f.toUpperCase()), ...Object.keys(COMMANDOS)],
  )
}

/**
 * What the mission gives a commando for its verbs: the `.ITEMS` of its subinterface (none if it
 * has no subinterface) and its loadout (actions, weapons, ammunition, objects).
 */
export function commandoKit(
  commando: MissionEntity,
  entities: readonly MissionEntity[],
  missionInterface: MissionInterface | null,
): KitInput {
  const ally = missionInterface?.allies.find(
    (a) => a.token.toUpperCase() === commando.token.toUpperCase(),
  )
  return { items: ally?.items ?? [], ...commandoLoadout(commando, entities) }
}

/**
 * The `acBomba` parameters the world uses: `.RETARDO`, `.SINSOCAVON` (no hole), and its
 * explosion's `.RADIO` and `.POTENCIA` (the factory's when the MIS gives none, as in BOMBARET).
 */
function bombParams(
  entity: MissionEntity,
): Pick<ObjectInit, 'delay' | 'crater' | 'blastRadius' | 'blastPower'> {
  const bomb = entity.actions.find((a) => a.name.toUpperCase() === 'ACBOMBA')
  if (!bomb) return {}
  const number = (key: string) => {
    const v = misGet(bomb.params, key)
    return typeof v === 'number' ? v : undefined
  }
  const delay = number('RETARDO')
  const blastRadius = number('RADIO')
  const blastPower = number('POTENCIA')
  return {
    ...(delay !== undefined ? { delay } : {}),
    crater: misGet(bomb.params, 'SINSOCAVON') === undefined,
    ...(blastRadius !== undefined ? { blastRadius } : {}),
    ...(blastPower !== undefined ? { blastPower } : {}),
  }
}

/**
 * A ladder's acEscala (its reader, FUN_00527710): `.PUNTOALTO` and `.PUNTOBAJO`, without which
 * it finds no wall; `.DESENRROLLADA`, `.PORTATIL` (0 by default) and `.BAJA` (1 by default).
 * Null: no acEscala, or no points.
 */
export function ladderParams(entity: MissionEntity): LadderParams | null {
  const action = entity.actions.find((a) => a.name.toUpperCase() === 'ACESCALA')
  if (!action) return null
  const point = (key: string) => {
    const v = misGet(action.params, key)
    return Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((n) => typeof n === 'number')
      ? ([v[0], v[1], v[2]] as [number, number, number])
      : null
  }
  const flag = (key: string, fallback: boolean) => {
    const v = misGet(action.params, key)
    return typeof v === 'number' ? Math.trunc(v) !== 0 : fallback
  }
  const high = point('PUNTOALTO')
  const low = point('PUNTOBAJO')
  if (!high || !low) return null
  return {
    high,
    low,
    unrolled: flag('DESENRROLLADA', false),
    portable: flag('PORTATIL', false),
    fromAbove: flag('BAJA', true),
  }
}

/**
 * The objects the world models (`objectKind`: the decoys, the rafts, the barrels, the bombs, the
 * traps, the ladders): the ones a commando carries (its `.ELEMENTOS`, in its container) and the
 * ones standing on the map. They are drawn live, not baked. Without their sequences:
 * `createMissionWorld` adds them from the ANM. A ladder may have no graphic (the macro ESCALA,
 * painted on the map): it is not drawn, and a tap takes it by its box once unrolled.
 */
export function missionObjects(
  entities: readonly MissionEntity[],
  commandos: readonly MissionEntity[],
): ObjectInit[] {
  const tokens = new Set(commandos.map((c) => c.token))
  return entities.flatMap((e) => {
    const actions = e.actions.map((a) => a.name)
    const kind = objectKind(actions)
    const graphic = e.graphics[0]
    const ladder = kind === 'ladder' ? ladderParams(e) : null
    if (!kind || (!graphic && !ladder)) return []
    const carried = e.carried && e.parent !== null && tokens.has(e.parent)
    const onMap = !e.carried && !e.parent && (e.position !== null || ladder !== null)
    if (!carried && !onMap) return []
    return [
      {
        id: e.token,
        name: e.name,
        kind,
        actions,
        macro: e.macro ?? e.token,
        anim: graphic?.anim ?? '',
        // A polygon's is its farthest vertex (the truck's), as the game's `bicho+0x54`.
        radius: shapeRadius(e.collision) ?? e.collisionRadius,
        height: e.collision?.h,
        holder: carried ? e.parent : null,
        x: e.position?.[0],
        y: e.position?.[1],
        angle: e.angle,
        ...bombParams(e),
        craft: craftOf(e),
        wake: entityWake(e),
        wreck: wreckOf(e),
        side: entitySide(e),
        nest: entityNest(e),
        ladder,
      },
    ]
  })
}

/**
 * Scenery that moves on its own: a drawable entity that is neither a character nor an object the
 * world models, with a single graphic whose pose (the sequence the conversion resolved) is a loop
 * of more than one frame. In MAPA0001, the flags (BANDERA.ANM: BANDERA, 9 frames every 15 ticks).
 * It is drawn live, not baked, and plays its loop from the first tick. ASSUMPTION: from frame 0
 * at the start, as every graphic; one-shot sequences (the barrier, the ladder) stay on frame 0.
 */
export function animatedScenery(
  entities: readonly MissionEntity[],
  anims: Readonly<Record<string, AnmFile>>,
  live: ReadonlySet<string>,
): MissionEntity[] {
  return entities.filter((e) => {
    if (!isDrawable(e) || live.has(e.token) || e.graphics.length !== 1) return false
    const { anim, sequence } = e.graphics[0]!
    const seq = anims[anim]?.sequences.find((s) => s.name === sequence)
    return seq !== undefined && seq.kind === 'loop' && seq.frames.length > 1
  })
}

/** The frame animated scenery shows at `tick`: its loop advances one tick at a time. */
export function sceneryFrame(
  entity: MissionEntity,
  anims: Readonly<Record<string, AnmFile>>,
  tick: number,
): number {
  const { anim, sequence } = entity.graphics[0]!
  const anm = anims[anim]
  const seq = anm && sequence !== null ? sequenceTable(anm)[sequence] : undefined
  return seq ? frameAt(tick, seq.duration, seq.frames, seq.loop) : 0
}

/** Who a mission puts in the simulation, from its entities. */
export interface MissionCast {
  /**
   * Every character, the commandos too, and the vehicles (`isVehicle`): simulated and drawn live
   * (left out of the baked map).
   */
  characters: MissionEntity[]
  /** The commandos, in the order of their portraits: the ones the player selects. */
  commandos: MissionEntity[]
  /** The commando selected at the start: the green beret, or the first one. Null: none. */
  initial: MissionEntity | null
  /** What the mission gives each commando for its verbs, by token (`commandoKit`). */
  kits: Map<string, KitInput>
  /** The objects the world models (`missionObjects`). */
  objects: ObjectInit[]
  /** The scenery that plays a loop (`animatedScenery`): the flags. */
  scenery: MissionEntity[]
  /** The houses: a patrol goes into any; a commando, into the houses. */
  houses: HouseInit[]
}

/**
 * The houses (`acCasa`): where one goes in and comes out (`.XYZENTRADA`, `.XYZSALIDA`), and the
 * kind of their habitáculo (`houseType`). The patrols' links go into any (the truck driver of
 * MAPA0001 goes into the BUNKER); the commandos, into the houses (docs/motor/casas.md). With an
 * acCasaLogica, it falls with the house or tree its `.TOKENCASA` names (`HouseInit.falls`). A
 * macro whose `$acCasaLogica` the element does not give (CARCEL_INT, the BUNKER) has none.
 */
export function missionHouses(entities: readonly MissionEntity[]): HouseInit[] {
  return entities.flatMap((e) => {
    const casa = e.actions.find((a) => a.name.toUpperCase() === 'ACCASA')
    const point = (key: string) => {
      const v = casa && misGet(casa.params, key)
      return Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number')
        ? (v as [number, number, number])
        : null
    }
    const entry = point('XYZENTRADA')
    if (!entry) return []
    const logic = e.actions.find((a) => a.name.toUpperCase() === 'ACCASALOGICA')
    const token = logic && misGet(logic.params, 'TOKENCASA')
    const falls = typeof token === 'string' && token !== '' ? token : null
    return [{ id: e.token, entry, exit: point('XYZSALIDA') ?? entry, falls, type: houseType(casa) }]
  })
}

/**
 * The kind of an acCasa's habitáculo (its reader, FUN_004eed40): `.CARCEL` above 0, the prison;
 * else `.NUMREGENSOLDIERS` above 0, the barracks; else the house, the one the commandos go into.
 */
function houseType(casa: MissionEntity['actions'][number] | undefined): number {
  const value = (key: string) => {
    const v = casa && misGet(casa.params, key)
    return typeof v === 'number' ? v : 0
  }
  if (value('CARCEL') > 0) return HOUSE_TYPE.prison
  if (Math.round(value('NUMREGENSOLDIERS')) !== 0) return HOUSE_TYPE.barracks
  return HOUSE_TYPE.house
}

export function missionCast(
  entities: readonly MissionEntity[],
  anims: Readonly<Record<string, AnmFile>>,
  missionInterface: MissionInterface,
): MissionCast {
  // The vehicles a pilot starts in (the truck of MAPA0001 and its `.PILOTO`; the machine-gun
  // nest of MAPA0000 and its gunner).
  const vehicles = new Set(
    entities
      .filter((e) => {
        const kind = objectKind(e.actions.map((a) => a.name))
        return kind === 'vehicle' || kind === 'nest'
      })
      .map((e) => e.token),
  )
  const characters = entities.filter(
    (e) => isDrawable(e) && (isCharacter(e, anims, vehicles) || isVehicle(e)),
  )
  const commandos = commandosOf(characters, anims, missionInterface.faces)
  // The entities are in the order the game makes them, the patrols' at the end.
  const made = new Map(entities.map((e, i) => [e.token, i]))
  const objects = missionObjects(entities, commandos).map((o) => ({
    ...o,
    unitsBefore: characters.filter((c) => made.get(c.token)! < made.get(o.id)!).length,
  }))
  const live = new Set([...characters.map((c) => c.token), ...objects.map((o) => o.id)])
  return {
    characters,
    commandos,
    initial: commandos.find((e) => isGreenBeret(e, anims)) ?? commandos[0] ?? null,
    kits: new Map(commandos.map((c) => [c.token, commandoKit(c, entities, missionInterface)])),
    objects,
    houses: missionHouses(entities),
    scenery: animatedScenery(entities, anims, live),
  }
}

/**
 * What drives a character on its own, from the actions the MIS gives it: its patrol. Its brain
 * (AcBap2, AcBanpe2: smoking too) is not a behaviour (`entityBrain`).
 */
function behaviourOf(entity: MissionEntity): Behaviour | undefined {
  const has = (name: string) => entity.actions.some((a) => a.name.toUpperCase() === name)
  // acPatrulla starts with its first route (`+0x28` starts at 0); an event may give it another.
  if (has('ACPATRULLA') && entity.routes[0])
    return patrolRoute(entity.routes, undefined, waitsForEvent(entity))
  return undefined
}

/**
 * The behaviours of the `.PATRULLAS` patrols, by token: their members (`TOKEN#n`) in formation
 * order, the corporal first with the patrol's route.
 */
function squads(characters: readonly MissionEntity[]): Map<string, Behaviour> {
  const byPatrol = new Map<string, MissionEntity[]>()
  for (const c of characters) {
    if (!c.formation) continue
    const patrol = c.token.slice(0, c.token.lastIndexOf('#'))
    byPatrol.set(patrol, [...(byPatrol.get(patrol) ?? []), c])
  }
  const out = new Map<string, Behaviour>()
  for (const members of byPatrol.values()) {
    members.sort((a, b) => a.formation!.index - b.formation!.index)
    const corporal = members[0]!
    const behaviours = squadBehaviours(
      members.map((m) => m.token),
      corporal.routes[0],
      corporal.formation!,
      corporal.formation!.combat,
    )
    members.forEach((m, i) => out.set(m.token, behaviours[i]!))
  }
  return out
}

/**
 * Whether it hears: the `.OIDO` of its `.ORGANOS` (Oido01, as BAP2.MAC or the nest's gunner give
 * it). A patrol's soldiers have no MIS organs: the game builds them in code with one (FUN_00466e20,
 * `Oido01 .UMBRAL 20`; the port does not use `.UMBRAL`, which Oido01's reader does not read).
 */
function hasEar(entity: MissionEntity): boolean {
  if (entity.origin === 'patrol') return true
  return entity.organs !== null && misGet(entity.organs, 'OIDO') !== undefined
}

/** Its acMetrallero, at the nest it starts in (its parent), or null. */
function gunnerOf(entity: MissionEntity) {
  const gunner = entityGunner(entity)
  return gunner && entity.parent ? { nest: entity.parent, ...gunner } : null
}

/** Its vision organ, with the eyes at its height (`bicho+0x58`, the `.H` of `.VOLCOLISION`). */
function visionOf(entity: MissionEntity): VisionParams | null {
  const vision = entityVision(entity)
  return vision && { ...vision, turn: vision.step, eyes: entity.collision?.h ?? SOLDIER_EYES }
}

/** The ANM a character is drawn with: its first graphic that has one. */
export function characterAnim(entity: MissionEntity, anims: Readonly<Record<string, AnmFile>>) {
  return entity.graphics.find((g) => anims[g.anim])?.anim ?? entity.graphics[0]!.anim
}

export interface MissionWorldInput {
  sec: SecFile
  /** VOL polygons: the `BASE*` ones hold the snow marks. */
  polygons: readonly GroundPolygon[]
  /** CHOQ volumes: solid obstacles off the SEC. */
  obstacles: readonly VolPoly[]
  anims: Readonly<Record<string, AnmFile>>
  /** The commandos, in the order of their portraits. */
  commandos: readonly MissionEntity[]
  kits: ReadonlyMap<string, KitInput>
  objects: readonly ObjectInit[]
  /** Every character, the commandos too, and the vehicles. */
  characters: readonly MissionEntity[]
  /** The mission's `.WATER`, if the sea moves. */
  water?: WaterParams
  /** The houses a patrol goes into. */
  houses?: readonly HouseInit[]
  /** What an explosion destroys (`missionRuins`). */
  destructibles?: readonly DestructibleInit[]
  /** What the mission asks for (`mission.json`). Without it, nothing is won or lost. */
  goals?: MissionGoals
  /** The zones' sensors (`entities.json`). Without them, no siren. */
  sensors?: MissionSensors
  /** Every entity: the ones that send a code of the alarm are not all characters. */
  entities?: readonly MissionEntity[]
}

/**
 * The sectors of a zone: the pairs of the first area of the SEC with its name, exactly
 * (FUN_006106a0), of the sectors or, with a first number above 0, of the bridges
 * (FUN_00611f40), which the navmesh has after them.
 */
function zoneSectors(sec: SecFile, zone: string): Set<number> {
  const area = sec.areas.find((a) => a.name === zone)
  return new Set(area?.sectors.map(([kind, i]) => (kind > 0 ? sec.sectors.length + i : i)))
}

/**
 * The alarm of the mission (docs/motor/alarma.md): its sensors, and who its codes are for: the
 * corporals of the patrols and the elements with `.REACTIVIDADES`, in the order of the MIS.
 */
export function missionAlarm(
  sec: SecFile,
  sensors: MissionSensors | undefined,
  entities: readonly MissionEntity[],
): AlarmInit {
  const zones = (list: readonly ZoneSensor[] = []): ZoneSensorInit[] =>
    list.map(({ zone, code }) => ({ zone, code, sectors: zoneSectors(sec, zone) }))
  const elements = entities.filter((e) => e.origin === 'element')
  return {
    sounds: zones(sensors?.sounds),
    explosions: zones(sensors?.explosions),
    elements: elements.flatMap((e) =>
      entitySensors(e).map(({ kind, code }) => ({
        id: e.token,
        kind,
        code,
        ear: hasEar(e) && e.position ? ([e.position[0], e.position[1]] as const) : null,
      })),
    ),
    patrols: entities
      .filter((e) => e.formation?.index === 0)
      .map((e) => ({ corporal: e.token, ...patrolEvents(e) })),
    reacting: elements.flatMap((e) => {
      const codes = entityReactivities(e)
      return codes.length > 0 ? [{ id: e.token, codes }] : []
    }),
  }
}

/** The console's warning when a goal is nothing in the world, naming it; null if all are there. */
export function missingGoalsText(names: readonly string[]): string | null {
  if (names.length === 0) return null
  return `The mission has no objectives nor end: ${names.join(', ')} not in its world`
}

export interface MissionWorld {
  mesh: NavMesh
  sim: World
  /** The characters in the order of `sim.units`. */
  characters: MissionEntity[]
  /** The commandos' units, in the order of their portraits. */
  commandos: Unit[]
}

/** The simulation of a mission: its navmesh, and a World with its characters and objects. */
export function createMissionWorld(input: MissionWorldInput): MissionWorld {
  const { anims } = input
  const characters = [
    ...input.characters,
    ...input.commandos.filter((c) => !input.characters.includes(c)),
  ]
  const mesh = buildNavMesh(input.sec)
  // MAPA0000 has no `.GESTORMAPDRAW` block: the game's default capacity.
  const ground = footprintGround(mesh, input.polygons, DEFAULT_FOOTPRINT_CAPACITY, worldToScreen)
  // Shared by every soldier's brain, as the game's object of the world.
  const brains = new SoldierBrains()
  const patrols = squads(characters)
  const sim = new World(
    mesh,
    characters.map((character) => {
      const anim = characterAnim(character, anims)
      return {
        id: character.token,
        anim,
        x: character.position![0],
        y: character.position![1],
        angle: character.angle,
        sequences: anims[anim] ? sequenceTable(anims[anim]) : {},
        radius: character.collisionRadius,
        height: character.collision?.h,
        behaviour: patrols.get(character.token) ?? behaviourOf(character),
        name: character.name,
        leavesFootprints: carriesAcPisar(character),
        vision: visionOf(character),
        watch: entityWatch(character),
        lookout: hasLookout(character),
        vehicle: vehicleOf(character),
        kit: input.kits.get(character.token) ?? null,
        wake: entityWake(character),
        death: entityDeath(character),
        side: entitySide(character),
        brain: entityBrain(character),
        gun: entityGun(character),
        gunner: gunnerOf(character),
        leavesTrail: carriesAcDejarRastro(character),
        rider: entityRider(character),
        turret: entityTurret(character),
        crew: entityBoatCrew(character),
        ears: hasEar(character),
        // Its `.PILOTO`: it starts in the vehicle the MIS gives it as parent.
        inside: character.parent,
      }
    }),
    {
      brains,
      houses: input.houses,
      destructibles: input.destructibles,
      // The sequences of the debris' ANMs, in their order (`tools/elements.ts` converts them).
      debrisSequences: Object.fromEntries(
        (input.destructibles ?? []).flatMap((d) =>
          (d.debris ?? []).map(({ anim }) => [
            anim,
            anims[anim]?.sequences.map((q) => q.name) ?? [],
          ]),
        ),
      ),
      footprints: ground,
      obstacles: obstaclesFromVol(input.obstacles),
      water: input.water,
      project: worldToScreen,
      mission: input.goals && {
        goals: input.goals,
        commandos: input.commandos.map((c) => c.token),
      },
      alarm: missionAlarm(input.sec, input.sensors, input.entities ?? characters),
      objects: input.objects.map((o) => {
        const anm = anims[o.anim]
        // A bomb or a barrel plays its explosion with EXPLOS1, a vehicle that blows up its flames
        // with GRNDEXPL (`tools/elements.ts` converts them).
        const blast = o.kind === 'bomb' || o.kind === 'barrel' ? anims[EXPLOSION.anim] : undefined
        const flames = o.wreck ? anims[o.wreck.flameAnim] : undefined
        return {
          ...o,
          sequences: {
            ...(anm ? sequenceTable(anm) : {}),
            ...(blast ? sequenceTable(blast) : {}),
            ...(flames ? sequenceTable(flames) : {}),
          },
        }
      }),
    },
  )
  // A map whose goals are not all modelled is played all the same.
  const missing = missingGoalsText(input.goals ? sim.missingGoals(input.goals) : [])
  if (missing) console.warn(missing)
  const commandos = input.commandos.map((c) => sim.units[characters.indexOf(c)]!)
  return { mesh, sim, characters, commandos }
}

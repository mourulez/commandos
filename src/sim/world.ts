// State of the simulated world and its rules, one tick at a time. Deterministic: no clock, no
// shared randomness (each character has its own seeded generator, as in the game), no DOM.
// Orders are queued and applied at the start of the next tick.

import { finished, frameAt, type SequenceInfo } from './animation'
import {
  climbableEdges,
  climbFoot,
  climbsUp,
  CLIMB_TURN_TICKS,
  faceHit,
  faceWall,
  landing,
  startClimb,
  stepClimb,
  turnClimb,
  wallFaces,
  type ClimbEdge,
  type ClimbMotor,
  type WallFace,
} from './climb'
import {
  BOARD_USE,
  chooseSeat,
  CRAFT_TYPE,
  CRAFT_USE,
  craftUse,
  DIVE_OUT_USE,
  exitCandidates,
  parkCraft,
  pastHull,
  shareImpact,
  shoreCandidates,
  sideOnEntry,
  sideOnExit,
  type CraftState,
} from './craft'
import {
  brainDies,
  brainHit,
  createBrain,
  isCalm,
  perceive,
  stepBrain,
  type BrainHost,
  type BrainParams,
  type BrainState,
  type Seen,
} from './brain'
import {
  createFootprintWalker,
  footprintSeed,
  leaveFootprint,
  nextRandom,
  type FootprintGround,
  type FootprintWalker,
} from './footprints'
import {
  answersWalls,
  asksToMove,
  closeWalkerTick,
  freshWalkerSim,
  integrateWalker,
  makeWay,
  setPhaseMask,
  standOff,
  type WalkerSim,
} from './walker'
import {
  ARRIVAL_TICKS,
  ARRIVED_DISTANCE,
  COMMANDOS,
  CRAWL_SPEED,
  DEFAULT_RUN_SPEED,
  GOTO_REACH,
  UNIT_HEIGHT,
  UNIT_RADIUS,
  WALK_SPEED,
  MAX_TURN_PER_TICK,
  WATER_SPEED_FACTOR,
} from './constants'
import { backToPathSectors, seekBackToPath, seekToPoint } from './nav/gridSeek'
import { hullWallStep, type BodyStep } from './nav/hull'
import {
  bodyWallContact,
  closestOnSegment,
  containsPoint,
  DEEP_WATER,
  inwardNormal,
  locate,
  navMeshFor,
  nearestWalkablePoint,
  sectorZ,
  sectorsUnder,
  traceCentre,
  traceSegment,
  walkerWall,
  wallContact,
  type BodyShape,
  type NavMesh,
  type Point,
  type WallHit,
  type WallTouch,
} from './nav/navMesh'
import { deflect, ObstacleField, orbit, slide, type Contact, type Obstacle } from './nav/obstacles'
import { driveRound, freshGotoMotor, planCircle, planEdge, type GotoMotor } from './goRound'
import {
  createDebris,
  HOUSE_DEBRIS,
  houseDebris,
  stepDebris,
  vehicleDebris,
  type Debris,
  type DebrisGround,
  type DebrisLaunch,
} from './debris'
import { createSparks, dustSparks, stepSparks, type Sparks } from './sparks'
import { BOMB_SHAKE, startShake, stepShake, type Shake } from './shake'
import { findPath, type Route } from './nav/path'
import {
  BARREL_LIFT_SOUND,
  BARREL_PUT_SOUND,
  DIVE_SOUND,
  EXPLOSION_SOUND,
  KNIFE_SOUND,
  NEST_SOUND,
  SMG_SOUND,
  TRAP_SOUND,
  WOUND_SOUND,
  type AttachedSound,
  type PlayedSound,
} from './sound'
import { CHARISMA, MotorArbiter, type MotorClaim } from './arbiter'
import {
  BURST_VOLUME,
  burnsOnContact,
  createDestructible,
  FIRE_IMPACT_TYPE,
  hitDestructible,
  RUIN,
  stepDestructible,
  type Destructible,
  type DestructibleInit,
  type TileSwap,
} from './destructible'
import { DEBRIS, hitWreck, stepWreck } from './wreck'
import {
  blastAround,
  blastReachesBody,
  blastReachesVolume,
  blastTouches,
  bodyTouches,
  IMPACT,
  type Blast,
} from './explosion'
import {
  aimShot,
  bulletShot,
  commandoBullet,
  MISS_DUST,
  nestBullet,
  PISTOL_FLASH,
  PUFF_RADIUS,
  RIFLE_SHOT,
  SMG,
  SMG_FLASH,
  SOLDIER_PISTOL_SHOT,
  PISTOL_RANGE,
  PISTOL_SHOT,
  resolveShot,
  shotBlocked,
  shotPoint,
  type LineBody,
  type Puff,
  type ShotEffect,
  type ShotSink,
  type Vec3,
} from './shot'
import {
  askToPickUp,
  commandoMasks,
  CRATER,
  createObject,
  DROP_ANGLES,
  dropPoint,
  enterContainer,
  handleBomb,
  impactBarrel,
  impactBomb,
  inReach,
  leaveContainer,
  lying,
  playObject,
  type Masks,
  namedLike,
  onWater,
  PICK,
  placeLadder,
  RAFT,
  solidWhenPut,
  springTrap,
  stepObject,
  unrollLadder,
  USE_BARREL,
  USE_BODY,
  type Body,
  type ObjectInit,
  type WorldObject,
} from './objects'
import {
  endVerbAction,
  isDecoyVerb,
  startVerbAction,
  stepVerbAction,
  type Burst,
  type VerbAction,
  type VerbResult,
  type VerbTarget,
} from './verbAction'
import {
  createKit,
  setAllowed,
  isVerbId,
  setAvailable,
  setPosture,
  slotOf,
  spendRounds,
  verbDef,
  verbPriority,
  verbShown,
  type Kit,
  type KitInput,
  type VerbId,
} from './verbs'
import {
  canSee,
  classify,
  FL,
  sightPass,
  type Side,
  type Sight,
  type SightResult,
  type SightTarget,
} from './sight'
import {
  createGun,
  fireAt,
  fireOff,
  GUN_SEQ,
  stepGun as stepSoldierGun,
  WEAPON,
  type GunHost,
  type GunParams,
  type GunState,
} from './soldierGun'
import { SmokeClock, SoldierBrains } from './soldiers'
import {
  ageTrail,
  createTrailWalker,
  leaveTrail,
  TRAIL_SIZE,
  type TrailPrint,
  type TrailWalker,
} from './trail'
import { createVision, setHead, visionCone, type VisionParams, type VisionState } from './vision'
import { ladderApproach, ladderStance, ladderTouch, ladderWall, LADDER } from './ladder'
import {
  createGunner,
  gunnerDies,
  gunnerFiring,
  gunnerHit,
  gunnerSees,
  stepGunner,
  type GunnerHost,
  type GunnerSeen,
  type GunnerState,
} from './gunner'
import {
  NEST_FLASH,
  NEST_SEQ,
  NEST_STATE,
  nestAim,
  nestEmptied,
  nestFire,
  nestFiring,
  stepNest,
  type NestHost,
  type NestState,
} from './nest'
import { armBurst, burstBullet } from './burst'
import {
  createCrew,
  crewLost,
  crewSees,
  stepCrew,
  type CrewHost,
  type CrewState,
} from './patrolBoat'
import {
  createTurret,
  stepTurret,
  TURRET_SEQ,
  turretAim,
  turretFacing,
  type TurretHost,
  type TurretParams,
  type TurretState,
} from './turret'
import { createWake, stepWake, type WakeParams, type WakeState } from './wake'
import { createWater, stepWater, type WaterParams, type WaterState } from './water'
import {
  createVehicle,
  settleVehicle,
  vehicleSound,
  stepVehicle,
  vehicleGoTo,
  vehicleRules,
  vehicleSetSpeed,
  vehicleStop,
  type VehicleParams,
  type VehicleState,
} from './vehicle'
import {
  createLookout,
  createWatch,
  fixLookout,
  fixWatch,
  footprintNews,
  lookoutOn,
  lookoutSaw,
  stepLookout,
  stepWatch,
  turnHead,
  watchOn,
  watchSaw,
  type LookoutState,
  type WatchParams,
  type WatchState,
} from './watch'

export type MoveMode = 'walk' | 'run' | 'crawl'

/** How the unit moves now. */
function moveMode(u: Unit): MoveMode {
  return u.crouched ? 'crawl' : u.running ? 'run' : 'walk'
}

/** World units per tick for the unit's posture and order, before the water factor. */
function baseSpeed(u: Unit): number {
  if (u.crouched) return CRAWL_SPEED
  return u.orderSpeed ?? (u.running ? u.runSpeed : WALK_SPEED)
}

/** Sequence names of a walking character (COMANDO.ANM). */
export const SEQ = {
  idle: 'REPOSO',
  walk: 'ANDAR',
  run: 'CORRE',
  crawl: 'ARRASTRARSE',
  /** CHAINSEQUENCE from ANDAR to ARRASTRARSE. */
  crouch: 'AGACHARSE',
  /** ClassAUCamuflarse's animation (COMANDO.ANM): burying itself. */
  camouflage: 'CAMUFLARSE',
  /** ClassAuBucear's animation (LANCHIST.ANM), moving or not. */
  dive: 'BUCEAR',
  /** AuCogeBarril's (COMANDO.ANM): lifting it (once, 3 ticks) and carrying it (by distance). */
  liftBarrel: 'COGEBARRIL',
  carryBarrel: 'LLEVABARRIL',
  /**
   * AuManejaBomba's and AuManejaCepo's (ARTIFIC.ANM): putting the bomb or the trap down
   * (forwards) and picking it up (backwards); once, 4 frames in 14 ticks.
   */
  placeBomb: 'PONEBOMBA',
  /** ClassAUAcuchillar's (COMANDO.ANM, LANCHIST.ANM): once, 4 frames in 13 ticks. */
  knife: 'SACACUCHILLO',
  /** ClassAcMuerte's: hurt (once, 1 frame in 5 ticks) and dying (MUERTE1 or MUERTE2, once). */
  hurt: 'HERIDO1',
  death: 'MUERTE',
  /** ClassAUGarfio's (COMANDO.ANM): carrying a body, by distance. */
  carryBody: 'LLEVARMUERTO',
  /**
   * ClassAUDisparar's with the pistol (every commando's ANM): drawing it (once, 3 frames in 6
   * ticks in COMANDO, 2 in 4 in the others), aiming (1 frame) and firing (once, 1 frame in 2
   * ticks, with the muzzle's hot spot). There are no crouched or lying ones.
   */
  drawPistol: 'DESENFUNDAPISTOLA',
  aimPistol: 'APUNTAPISTOLA',
  firePistol: 'DISPARAPISTOLA',
  drawSmg: 'DESENFUNDAMETRALLETA',
  aimSmg: 'APUNTAMETRALLETA',
  fireSmg: 'DISPARAMETRALLETA',
  /**
   * AuEscalar's (COMANDO.ANM): taking hold of the wall (a chain, 4 ticks, on to the loop), climbing
   * (a loop of 14 ticks) and getting over the top (a chain of 16, on to ANDAR).
   */
  climbStart: 'ESCALAR_EMPIEZA',
  climbEnd: 'ESCALAR_FIN',
} as const

/** Sector types (SEC) the verbs look at: shallow water (diving), snow or sand (camouflage). */
const SHALLOW_WATER = 1
const SNOW_OR_SAND = 2

/** A line the world asks a commando to say (the game's FUN_0055f9a0), for the engine's voices. */
export interface Said {
  unit: string
  /**
   * `MV` when a walk starts; `NM` and `IM` for the actions' starts, ends and failures; `SD` when it
   * is hurt and `DI` when it dies of it (FUN_00513210).
   */
  line: 'MV' | 'SD' | 'DI' | Exclude<VerbResult, 'done'>
}

/**
 * The bits of an object's use mask a plain tap acts on (`World.canUse`): the barrel's. Vehicles
 * and houses have their own check (`canBoard`, `canEnter`); the rest of auUsar (switches…) is not
 * modelled, so a tap on them is a point.
 */
const HANDLED_USE = USE_BARREL

/**
 * How an action of the commando gets to an element and faces it before acting on it: the hand's
 * (ClassAUCoger `+0x160`, `+0x178`, `+0x174`, `+0x170`) and auUsar's (FUN_00432c60), which go the
 * same way. The state is 2 while walking and 5 while turning.
 */
interface Reach {
  state: number
  object: string | null
  /** A body instead of an object (the hand's `+0x17c`). */
  unit: string | null
  ticks: number
  angle: number
}

/** auUsar (ClassAUUsar), started by a plain tap on an element the commando can use. */
interface UseAction extends Reach {
  /** The object, or the house (`house`). */
  object: string
  /**
   * A vehicle's or a house's: the point it gets in from (MSGA_POS_SUBIDA: FUN_00538de0, a house's
   * `.XYZENTRADA`), which it walks to instead of the element. Null for the others.
   */
  board: [number, number] | null
  /**
   * Into a house (`stepHouse`): `state` 2 walks to its door, 3 waits for it (acUsaHab's state 3,
   * `ticks` its count `+0x64`).
   */
  house?: boolean
  /**
   * To a ladder (`stepLadderUse`): `board` is the point of its side that MSGA_ESCALA_GET_PUNTOS
   * gives (FUN_00432720, `ladderApproach`), which it walks to.
   */
  ladder?: boolean
}

/**
 * AuEscalar climbing a wall or a ladder (ClassAUEscalar, docs/motor/escalar.md): every commando
 * with auEscalar climbs the ladders; only one with `.ESCALAMUROS SI` the walls. Its state
 * (`+0x28`): 0 idle, 2 walking to the foot of the wall, 3 turning to it, 4 climbing (the motor's
 * `climb`). A ladder starts it straight in 4 (FUN_00428f50).
 */
export interface ClimbAction {
  /** `.ESCALAMUROS SI` (bit 1 of `bicho+0x30c`): it climbs walls too. */
  readonly walls: boolean
  state: 0 | 2 | 3 | 4
  /** The ladder it climbs (`+0x190`), or null: a wall. */
  ladder: string | null
  /** The edge it goes to climb (`+0x30`…), on the side it starts from. */
  edge: ClimbEdge | null
  /** Where it walks to: CLIMB_FOOT into that side from the tapped point. */
  foot: Point | null
  /** State 3: the facing it turns to (`+0x168`) and the ticks it still waits for it (`+0x16c`). */
  angle: number
  ticks: number
  /**
   * `+0x99`: the climbing animation is on (ESCALAR_EMPIEZA and its loop); cleared when it asks for
   * ESCALAR_FIN, which asks for ESCALAR_EMPIEZA again if it goes on climbing.
   */
  animating: boolean
  /** The motor's climbing (MotorAliado mode 4); null when it is not climbing. */
  motor: ClimbMotor | null
}

/**
 * The vehicle a commando sits in (ClassAcUsaHabitaculo in its state 0: `bicho+0x138`, the
 * vehicle; `+0x13c`, it drives), and its seat.
 */
export interface Aboard {
  craft: string
  seat: number
  pilot: boolean
}

/**
 * ClassAUUsarVehiculo's tick (FUN_004349e0): the pilot's order is given to the motor again every
 * tick while the vehicle is farther than this from its point (`0x6ddc44`); then it stops it.
 */
export const CRAFT_ARRIVAL = 17

/**
 * acPatrulla's link (FUN_00516230): it only gets into an element nearer than this (the float
 * 40000 at 0x6ebea0, squared).
 */
export const LINK_REACH = 200

/** Degrees in [0, 360). */
const normalizeAngle = (deg: number) => ((deg % 360) + 360) % 360

/** Our verbs to get out of a habitáculo: the raft, the truck, a nest's gun, a house. */
const isExitVerb = (verb: VerbId) =>
  verb === 'BARCA' || verb === 'CAMION' || verb === 'NIDO' || verb === 'CASA'

/**
 * MSGO_MOTOR_GETVEL: the vehicle counts as stopped, and a commando gets out of it (auUsarVehiculo
 * method 11, FUN_00433f60), below this speed.
 */
const CRAFT_STILL = 0.01

/**
 * How near the boarding point the walk has to end for the commando to get in (OURS: the game's
 * ClassAcUsaHabitaculo walks there with MotorAndante's own reach, not read).
 */
const BOARD_REACH = 2 * GOTO_REACH

/** The sector types of land, the ones FUN_00538de0 looks for round a vehicle (0 and 2). */
const LAND_TYPES: ReadonlySet<number> = new Set([0, 2])

/**
 * AuCogeBarril (ClassAUCogeBarril, vtable `0x6dca1c`): its state (`+0x160`: 0 idle, 2 to lift,
 * 3 lifting, 4 carrying), its counter (`+0x164`) and its barrel (`+0x170`).
 */
export interface BarrelCarry {
  state: number
  ticks: number
  object: string | null
}

/** AuCogeBarril's states. */
export const BARREL = { idle: 0, lift: 2, lifting: 3, carrying: 4 } as const

/**
 * AuGarfio (ClassAUGarfio, vtable `0x6dd0ac`): its state (`+0x160`: 0 idle, 2 to take the body, 3
 * carrying it) and its body (`+0x170`).
 */
export interface GrappleCarry {
  state: number
  body: string | null
}

/** AuGarfio's states. */
export const GRAPPLE = { idle: 0, take: 2, carrying: 3 } as const

/**
 * ClassAUAcuchillar's states (`+0x160`): 1 idle, 3 going for the soldier, 5 stabbing. (2, walking
 * to a point with the knife out, is not used: OURS, a tap with the knife on no soldier is a walk.)
 */
export const KNIFE = { idle: 1, chase: 3, stab: 5 } as const

/**
 * ClassAcMuerte's state (`+0x28`, the names of its MSG_GETDEBUGINFO), once the character has been
 * hit to death: `dying` (3, EMPIEZOMURIENDO: hit, it falls on its next tick), `falling` (2,
 * MURIENDO: playing MUERTE<n>), `dead` (0, MUERTO) and `body` (1, PODRIDO: a body on the ground).
 * While it lives it is SANO (6) or TOCADO (5), which the world keeps as `Unit.hurt`.
 */
export type DeathPhase = 'dying' | 'falling' | 'dead' | 'body'

export interface DeathState {
  phase: DeathPhase
  /** Ticks counted in `falling` (`+0x30`). */
  ticks: number
  /** MUERTE1 or MUERTE2, chosen when it starts to fall; '' before. */
  sequence: string
  /** Where the impact caught it (`bicho+0x184`). */
  at: readonly [number, number, number]
}

/** A pool of blood under a body (FUN_005129d0): SANGRE.ANM, CHARCOSANGRE once. */
export interface BloodPool {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly sequence: string
  /** The world's tick it appeared in: its animation plays from there. */
  readonly tick: number
}

/** SANGRE.ANM: CHARCOSANGRE, once, 3 frames in 10 ticks. */
export const BLOOD = { anim: 'SANGRE', sequence: 'CHARCOSANGRE' } as const

/**
 * MSGA_IMPACTO (FUN_00587990): its type (1 an explosion, 7 the knife, `0xe` the trap…), its power
 * and who sent it.
 */
export interface Impact {
  type: number
  power: number
  from: string | null
}

/** The impact types ClassAcMuerte takes as a death on the spot (FUN_005135c0 → FUN_00512790). */
const INSTANT_DEATH = new Set([1, 9, 0xa, 0xd, 0xe])
/** The knife's impact (ClassAUAcuchillar, FUN_0041edc0): type 7, power 120. */
export const KNIFE_IMPACT = { type: 7, power: 120 } as const
/** The trap's (FUN_004f35d0 → FUN_00587990(trap, other, 0xe, 1)): type `0xe`, power 1. */
const TRAP_IMPACT = { type: 0xe, power: 1 } as const
/**
 * What acCasa gives each one inside when its house falls (MSGA_ARGG, FUN_004eec60 →
 * FUN_00587990): `BOMBA` (1), power 100, from themselves.
 */
const HOUSE_FALL_IMPACT = { type: IMPACT.bomb, power: 100 } as const
/** The tick of ClassAUAcuchillar's animation that strikes (FUN_0041f570: the counter at 6). */
const KNIFE_STRIKE_TICK = 6

/**
 * Whether the character is drawn half see-through: the parameter FUN_0055c370 gives its graphic
 * every tick (`bicho+0x21c` while camouflaged, 1), which the blitter turns into a 50 % blend with
 * what is behind from that row of the figure down (FUN_00636990 → FUN_0064a220), so the whole
 * figure. The water's value (the part of a figure under the surface) is not modelled.
 */
export const seeThrough = (u: Unit): boolean => u.camouflaged

export interface UnitInit {
  id: string
  /** ANM name: the graphic it is drawn with. */
  anim: string
  x: number
  y: number
  /** Degrees, 0 east, clockwise (`.ANGULO`). */
  angle: number
  sequences: Readonly<Record<string, SequenceInfo>>
  /** Collision cylinder (`.VOLCOLISION`); UNIT_RADIUS and UNIT_HEIGHT if not given. */
  radius?: number
  height?: number
  /** What drives it when nobody gives it orders (the game's actions). None: it stands. */
  behaviour?: Behaviour
  /**
   * Its simulator's priority (`sim+0xc`, the interface `sim+8` the route follower reads). A
   * pedestrian's is 1: SimPeaton's constructor passes 1 to the base one (FUN_00436310 →
   * FUN_00436130). Only a character above 1 is gone round (FUN_0048f250). Default 1.
   */
  priority?: number
  /**
   * The game's name (`bicho+0x14`): it seeds AcPisar's random numbers, and a commando's picks its
   * energy and running speed (COMMANDOS). The id if not given.
   */
  name?: string
  /** It carries AcPisar and leaves marks in the snow. Default true. */
  leavesFootprints?: boolean
  /** Its `.VISTA` organ (Vista01). None: it sees nothing (the allies, the objects). */
  vision?: VisionParams | null
  /** Its `AcVigilar`: sweeps the head of its vision. None: the head stays where it is. */
  watch?: WatchParams | null
  /** It has `acLVigilar` (the patrol boat): the head of its vision goes round. */
  lookout?: boolean
  /** A commando's verbs (the mission's interface and its loadout). None: it takes no verbs. */
  kit?: KitInput | null
  /**
   * A vehicle's motor (`.MOTOR`, `vehicleKind`): it drives with it instead of walking, on any
   * sector (the boat on deep water), and is drawn with its own sequence. None: it walks.
   */
  vehicle?: VehicleParams | null
  /** Its `AcPSTail`: the wake it leaves on deep water. None: no wake. */
  wake?: WakeParams | null
  /**
   * Its acMuerte, with its `.CARISMA`: it can die, and has energy (100 if it is not a commando).
   * None: it cannot die.
   */
  death?: { charisma: number } | null
  /** Its side (`.BANDO`): 0 neutral, 1 German, 2 allied. Default: 2 with a kit, 1 without. */
  side?: Side
  /** Its AcBap2 or AcBanpe2: it reacts to what it sees (brain.ts). None: it does not. */
  brain?: BrainParams | null
  /** Its AcDisparar: the brain fires with it. None: it does not fire. */
  gun?: GunParams | null
  /**
   * Its acMetrallero (gunner.ts): the nest it sits at (`inside`), its `.RANGOVISION` and its
   * `.CARISMA`. None: it is no gunner.
   */
  gunner?: { nest: string; range: number; charisma: number } | null
  /** It carries AcDejarRastro: it leaves logical footprints the soldiers see. Default false. */
  leavesTrail?: boolean
  /**
   * Its acUsaHab (`.HABILIDAD`, the kinds of vehicle it drives) and the bits its auUsarVehiculo
   * adds to its use mask (`.VEHICULOS`). None: it gets into no vehicle.
   */
  rider?: { skills: number; use: number } | null
  /**
   * The vehicle it starts in, by id (the truck's `.PILOTO`, whom the MIS gives the truck as
   * parent): it is put in at the start, as `board` does. Null: on foot.
   */
  inside?: string | null
  /** Its acTorreta (turret.ts): a gun drawn over it that turns and fires bursts. None: none. */
  turret?: TurretParams | null
  /** Its acclancha (patrolBoat.ts, the patrol boat): it attacks what its acLVigilar sees. */
  crew?: { charisma: number } | null
}

/**
 * The kinds of acCasa's habitáculo (`+0x8c`, set by its reader FUN_004eed40): with `.CARCEL`, the
 * prison (tooltip `0CAR`); without it, the barracks if it has `.NUMREGENSOLDIERS` (`0GUA`) and the
 * house if not (`0CAS`). Its tick (FUN_004f07e0) lets the commandos use only the house, and the
 * prison with a prisoner in it.
 */
export const HOUSE_TYPE = { prison: 0x80, barracks: 0x100, house: 0x200 } as const

/** acCasa's habitáculo: FUN_00537b60(0x14), twenty seats. */
export const HOUSE_SEATS = 20

/**
 * The ticks a commando waits for the door, going in (acUsaHab's state 3, FUN_00538c00) and coming
 * out (state 4, FUN_00538c30): its count (`+0x64`) starts at 5 and goes in or out when it is
 * spent.
 */
export const HOUSE_DOOR = 5

/**
 * A house (`acCasa`): where one goes in and comes out (`.XYZENTRADA`, `.XYZSALIDA`). The patrols
 * go into any; the commandos, into the houses (`HOUSE_TYPE.house`).
 */
export interface HouseInit {
  id: string
  entry: readonly [number, number, number]
  exit: readonly [number, number, number]
  /** Its habitáculo's kind (`HOUSE_TYPE`); a house if absent. */
  type?: number
  /**
   * Its acCasaLogica's `.TOKENCASA`: the house or tree that, giving way, takes this one with it
   * (`World.houseFalls`). Null or absent: none.
   */
  falls?: string | null
}

/**
 * The actions that drive a character on their own (patrols, watching…). Called once per tick,
 * after the queued orders and before anyone moves; it gives its orders with `World.order`, which
 * take effect at once.
 */
export interface Behaviour {
  tick(unit: Unit, world: World): void
  /**
   * MSGA_PATRULLA_GETNEXTPOINT: the point it walks to (acPatrulla's `+0x6c`, FUN_00517cd0); left
   * out by the ones that do not answer it.
   */
  nextPoint?(): [number, number, number]
}

/** A character's energy (`bicho+0x1f0`) and its most (`bicho+0x1f4`), whole numbers. */
export interface Energy {
  current: number
  readonly max: number
}

export interface Unit {
  readonly id: string
  readonly anim: string
  /** The game's name (`bicho+0x14`). */
  readonly name: string
  readonly runSpeed: number
  /**
   * Its energy: a commando's from the game's table, full at the start (FUN_005ab7e0); 100 for
   * anyone else with acMuerte (the bicho's constructor, FUN_0055ca10). Null for those that cannot
   * die. Impacts take it away (`World.impact`).
   */
  readonly energy: Energy | null
  /** Its acMuerte's `.CARISMA`; null without one: it cannot die. */
  readonly deathCharisma: number | null
  /** ClassAcMuerte once it has been hit to death; null while it lives. */
  death: DeathState | null
  /** TOCADO: hurt and alive, playing HERIDO1 for this many ticks more; 0 while SANO. */
  hurt: number
  /**
   * The commando whose container it is in (`bicho+0x134`): a body carried with AuGarfio. Not
   * drawn, nobody bumps into it. Null: on the map.
   */
  holder: string | null
  /**
   * Speed of the current order (u/tick) when it gives one (a patrol leg, a soldier catching up
   * with its place in the formation); null: WALK_SPEED, or the running speed on a run order.
   */
  orderSpeed: number | null
  /**
   * The motor is stopped for this tick by an action (MSGO_MOTOR_PARAR from AcpSargento while its
   * soldiers catch up): the order stays, the unit does not move. Cleared after the tick.
   */
  held: boolean
  readonly sequences: Readonly<Record<string, SequenceInfo>>
  readonly radius: number
  readonly height: number
  readonly behaviour: Behaviour | null
  /** Simulator priority: 1 for a pedestrian (UnitInit.priority). */
  readonly priority: number
  x: number
  y: number
  z: number
  /** Facing, degrees in [0, 360). */
  angle: number
  /**
   * The facing the motor turns to (`+0x5c`): the direction to the route point, kept while the
   * unit is within √1.5 of its radius from it.
   */
  heading: number
  /** Position and angle at the start of the last tick, for the render to interpolate. */
  prevX: number
  prevY: number
  prevZ: number
  /** Sector under the unit (index in the nav mesh), -1 if none. */
  sector: number
  crouched: boolean
  /** The current order is a run (ignored while crouched, as in the game). */
  running: boolean
  /** Route of the last order: A* sectors and route points (one per crossed edge, then the goal). */
  route: Route | null
  /**
   * Where the current order goes, fixed when it is given: the point asked for, or where it had
   * to be moved to (`correctDestination`). Null without an order. Unlike the end of
   * `path`, it stays the same while the follower takes a local search.
   */
  destination: Point | null
  /** Points still to walk: the route's, or the cell centres of a local search. */
  path: Point[]
  /**
   * Index in `route.sectors` of the sector being crossed (the route follower's progress, the
   * game's `[0x19]` less one): its point is `route.points[routeIndex]`, the crossing into the next
   * sector, or the destination from the last sector.
   */
  routeIndex: number
  /** The route leg the motor has taken (method 22, FUN_00443d70), -1 for none. */
  leg: number
  /** Walking the cells of a local search started by bumping into this obstacle (its `id`). */
  grid: { obstacle: string | null } | null
  /** The route follower's memory between obstacle contacts (FUN_0048e1b0). */
  follower: FollowerMemory
  /** No attempt of the last step was valid: it stayed where it was (SimPeaton +0xa8). */
  blocked: boolean
  /**
   * Ticks it was stuck and ticks it was not, since the last reset (SimPeaton +0xac, +0xb0,
   * FUN_00435d80): more than STALL_TICKS stuck make the motor give up; more than FREE_TICKS free
   * start the count again.
   */
  stall: { stuck: number; free: number }
  /**
   * Its pedestrian's simulator (SimPeaton): the velocity it keeps between ticks (walker.ts). Only
   * the walking physics (`walkerStep`) and the contacts' pass (`touchOthers`) touch it.
   */
  sim: WalkerSim
  /** World units moved in the last tick. */
  stepDistance: number
  sequence: string
  frame: number
  /** Animation clocks: distance walked and ticks, within the current sequence. */
  distancePos: number
  timePos: number
  /** Where a `face` order turns the unit to while it stands (MotorAndante state 2); null: none. */
  turnTo: number | null
  /**
   * The soldiers' motor (MotorAndante) on an MSGO_MOTOR_GOTO, the direct orders (`gotoOrder`):
   * where it goes, and its go-round (goRound.ts).
   */
  goto: GotoMotor
  /** Getting down (AGACHARSE forwards) or up (backwards, ASSUMPTION): the unit does not move. */
  transition: { reverse: boolean } | null
  /**
   * A sequence an action asks the graphic to play while the unit stands (FUMAR…), instead of
   * REPOSO: the game's animation requests, a list on the bicho (`+0x190`) sorted by priority
   * (FUN_004da0a0). Null: REPOSO.
   */
  ambient: string | null
  /** AcPisar: where it last left a mark in the snow. Null without AcPisar. */
  footprints: FootprintWalker | null
  /** Its vision organ, null without one. Its cone: `visionCone(unit, unit.vision)`. */
  vision: VisionState | null
  /** AcVigilar, null without one. */
  watch: WatchState | null
  /** acLVigilar, null without one. */
  lookout: LookoutState | null
  /** A vehicle's motor and simulator (`stepVehicle`); null for the walkers. */
  vehicle: VehicleState | null
  /** A commando's verbs, ammunition and objects; null for the others. */
  kit: Kit | null
  /** Which of its actions drives the motor (a commando's); null for the others. */
  arbiter: MotorArbiter | null
  /** Its actions' claims on the motor, by action name: the same object every time. */
  claims: Map<string, MotorClaim>
  /** The verb under way, or the last one (`phase` 'end'); null before the first. */
  verb: VerbAction | null
  /**
   * Seen by a German in the last tick (`bicho+0x230`, the FL_VISTOAUX flag of the tick before,
   * FUN_0055c0a0): the soldiers' vision sets it (`World.step`).
   */
  seen: boolean
  /** Camouflaged (`bicho+0x21c`): buried in snow or sand, the end of ClassAUCamuflarse. */
  camouflaged: boolean
  /**
   * Out of the world's list the soldiers' eyes look in (`[0x7b72f0]+0x260`, bit `0x10` of
   * `entidad+0x38` clear, FUN_006199d0): the vision's box, rebuilt from that list every tick
   * (FUN_005fdff0), does not find it. Camouflage and diving take the commando out of it.
   */
  unlisted: boolean
  /**
   * Diving (the motor's `+0x98`, MSGO_MOTOR_SETBUCEAR): it walks the water's sectors only
   * (`World.meshOf`), and the water does not slow it down.
   */
  diving: boolean
  /**
   * An animation an action asks for (the bicho's request at `+0x3ac`, FUN_0055fde0): it is played
   * instead of the moving and standing ones, at `speed` ticks per tick (0 holds the frame).
   */
  pose: { name: string; speed: number } | null
  /**
   * A sound on it, played in a loop at the unit's place: the one an action keeps on it while it
   * lasts (the diver's), or a vehicle's motor's. Null: none.
   */
  sound: AttachedSound | null
  /** Its AuManejaSegnuelo, if it has one: the decoys it handles. */
  decoys: DecoyHandler | null
  /** Its ClassAUManejaItem (`auManejaBalsa`), if it has one: the object it deploys and folds. */
  items: ItemHandler | null
  /**
   * What it takes with the hand and uses with a tap (`comando+0x308`, `+0x304`): its actions'
   * masks (`commandoMasks`). 0 for the others.
   */
  masks: Masks
  /** Its AuCogeBarril, if its MIS gives it one: only the green beret's does. */
  barrel: BarrelCarry | null
  /** Its AuGarfio, if its MIS gives it one: only the green beret's does. */
  grapple: GrappleCarry | null
  /** auUsar on its way to an element (a plain tap on it), or null. */
  use: UseAction | null
  /** Its AuEscalar, if its MIS lets it climb walls (`.ESCALAMUROS SI`): only the green beret's. */
  climb: ClimbAction | null
  /** Its AuManejaBomba, if it has one: the bombs it drops and picks up. */
  bombs: BombHandler | null
  /** Its AuManejaCepo, if it has one: the start of its trap's name. */
  trap: TrapHandler | null
  /** AcPSTail's particles, null without one. */
  wake: WakeState | null
  /** Its side (FUN_00559320): 0 neutral, 1 German, 2 allied. */
  readonly side: Side
  /**
   * `bicho+0x11c`: the alert. The brain raises it at what it sees, an impact on it puts it at
   * NERVIOSISMO·20, and it goes down 1 a tick (FUN_0055c0a0).
   */
  alert: number
  /** Its AcBap2 / AcBanpe2, null without one. */
  brain: BrainState | null
  /** Its AcDisparar, null without one. */
  gun: GunState | null
  /** Its acMetrallero, null without one. */
  gunner: GunnerState | null
  /** What its vision saw in its last pass (a soldier's); null before the first, or without one. */
  sight: Sight | null
  /**
   * MSGA_PATRULLA_SETVEL from its brain: the speed its acPatrulla walks at instead of its leg's;
   * null: the leg's (MSGA_PATRULLA_VELNORMAL).
   */
  patrolSpeed: number | null
  /** Its AcDejarRastro, null without one. */
  trail: TrailWalker | null
  /** The vehicle it sits in, null: on foot. It goes with it, and is drawn on its seat. */
  aboard: Aboard | null
  /** Its acUsaHab: the kinds of vehicle it drives (CRAFT_TYPE bits); null: it gets into none. */
  rider: { skills: number } | null
  /**
   * The house it is in (`HouseInit`), null: none. Inside it is not drawn, not seen, not solid and
   * does nothing but its patrol.
   */
  house: string | null
  /** Its acTorreta, null without one. */
  turret: TurretState | null
  /** Its acclancha, null without one. */
  crew: CrewState | null
  /**
   * The sound of its turret's burst (`.SONIDOMETRALLETA`, the boat's METL), at its place in a loop
   * while the burst lasts; null: none. Apart from `sound`, which its motor keeps.
   */
  gunSound: AttachedSound | null
}

/** What ClassAUManejaItem reads from the MIS (FUN_0042d710). */
export interface ItemHandler {
  /** `.OTOK` (`+0x28`): the start of its objects' names (BALSA). */
  readonly object: string
  /** `.ITTOK` (`+0x48`): its verb, which it shows and hides (IT_BALSA). */
  readonly verb: VerbId
  /** `.BICHOSOLTAR` (`+0x68`): the commando's animation to put it down (LANZABARCA). */
  readonly release: string
}

/** What AuManejaSegnuelo keeps between its orders (ClassAUManejaSegnuelo). */
export interface DecoyHandler {
  /** Its `.OBJETOS`: the decoys it handles, by token (its entries, `+0x2c`). */
  readonly tokens: readonly string[]
  /**
   * The switch's state (`+0x44`): ACTIVA and DESACTIVA flip it, dropping a decoy clears it. It
   * says which of the two switch verbs to hide when the decoy is picked up again.
   */
  lit: boolean
  /** How many times it has dropped one (`+0x34`): each dropped decoy takes the next number. */
  drops: number
}

/** One entry of AuManejaBomba (`+0x28`, records of `0x40` bytes, read by FUN_0042f750). */
export interface BombEntry {
  /** The bomb's token (`+0`, the object bound to it). */
  readonly token: string
  /**
   * `.ACTIVABLE SI` (`+0x30`): a charge, which waits for the detonator. Without it (`+0x34` = 1)
   * the bomb is armed when it is put down: MSG_MANIPULA_BOMBA.
   */
  readonly activable: boolean
  /**
   * Carried (`+0x2c`): set when it goes into the container, cleared once it has been put down and
   * shown, not when it leaves the container.
   */
  carried: boolean
}

/** What ClassAUManejaBomba keeps between its orders. */
export interface BombHandler {
  /** Its `.OBJETOS`, in order. Each bomb's drop number (`+0x3c`) is its `WorldObject.dropped`. */
  readonly entries: BombEntry[]
  /** How many it has dropped (`+0x34`): each dropped bomb takes the next number. */
  drops: number
}

/** What ClassAUManejaCepo reads from the MIS. */
export interface TrapHandler {
  /** `.TOKENCEPO` (`+0x30`): the start of its trap's name (CEPO). */
  readonly token: string
}

/** A hole an explosion left in the ground (FUN_004e4c10): BOQUETET.ANM, one frame. */
export interface Crater {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly z: number
  /** GRANDE, or NADA on water or when the bomb leaves none. */
  readonly sequence: string
}

/**
 * ClassAUDisparar's states (`+0x28`): 0 without the weapon, 1 with it out, 2 aiming, 3 cooling
 * down, 5 the submachine gun's burst. (4, the delayed shot of the grenade, is not used yet.)
 */
export const GUN_STATE = { none: 0, out: 1, aiming: 2, cooling: 3, burst: 5 } as const

/**
 * The pistol of ClassAUDisparar (docs/motor/disparo.md): it reaches 300 (`0x6dceb4`); its impact
 * is of type 0 and 40 of power (FUN_005d2c70); 1 tick of cooling down (`+0x2c` of the table); it
 * shoots facing its aim within 5° (`0x6dcc38`), or after waiting 4 ticks for the turn.
 */
export const PISTOL = {
  RANGE: PISTOL_RANGE,
  POWER: PISTOL_SHOT.impact.power,
  IMPACT_TYPE: PISTOL_SHOT.impact.type,
  COOLDOWN: 1,
  AIM_TOLERANCE: 5,
  AIM_WAIT: 4,
} as const

/** The commandos' weapons the port fires: their verbs. */
export type GunVerb = 'PISTOLA' | 'METRALLETA'

export const isGunVerb = (verb: VerbId): verb is GunVerb =>
  verb === 'PISTOLA' || verb === 'METRALLETA'

/**
 * What changes from one weapon to another in ClassAUDisparar (the table of weapons at
 * `0x7501e0`, `+0x30` its index): how far it reaches (the test of FUN_00426cf0), the ticks of
 * cooling down (`+0x2c`), its sequences to draw, aim and fire, and its muzzle flash.
 */
export interface GunDef {
  range: number
  cooldown: number
  draw: string
  aim: string
  fire: string
  flash: ShotEffect
}

export const GUNS: Readonly<Record<GunVerb, GunDef>> = {
  PISTOLA: {
    range: PISTOL.RANGE,
    cooldown: PISTOL.COOLDOWN,
    draw: SEQ.drawPistol,
    aim: SEQ.aimPistol,
    fire: SEQ.firePistol,
    flash: PISTOL_FLASH,
  },
  METRALLETA: {
    range: SMG.RANGE,
    cooldown: SMG.COOLDOWN,
    draw: SEQ.drawSmg,
    aim: SEQ.aimSmg,
    fire: SEQ.fireSmg,
    flash: SMG_FLASH,
  },
}

/**
 * The dust a shot leaves where it misses, as an element of the world (FUN_005d1380: a bicho with
 * ClassAcPuff and ClassAcPSChispas). Made in the tick `born`, its actions run from the next one
 * (`FUN_006195e0` puts it in the list of those to come, FUN_00619630 moves them in after the
 * tick); its tick counts DISPFALL's ANDAR down (8) and, past it, takes it away (MSG_DESTRUIR):
 * it is there on ticks `born + 1` to `until` = `born + 9`. Meanwhile the physics finds what
 * touches it (`touchDusts`), and its sparks fly.
 */
export interface Dust {
  readonly id: string
  readonly at: Vec3
  readonly sector: number
  readonly born: number
  readonly until: number
  /** What it hits with, while it has power; null: nothing (or spent). */
  puff: Puff | null
  /** Its sparks (ClassAcPSChispas), null without a projection or once they are done. */
  sparks: Sparks | null
}

/**
 * An effect played once where a shot leaves or ends (OURS: a list of the world's, emptied as each
 * one's sequence ends): the muzzle flash, at the shooter's place with its facing (the engine puts
 * it on the hot spot of its DISPARAPISTOLA), and the dust where it misses.
 */
export interface Flash {
  readonly id: string
  readonly anim: string
  readonly sequence: string
  readonly x: number
  readonly y: number
  readonly z: number
  /** Degrees: its direction. */
  readonly angle: number
  /** The world's tick it appeared in: its sequence plays from there. */
  readonly tick: number
  /** Ticks it plays: then it goes. */
  readonly ticks: number
  /**
   * An element of the world (a vehicle's flame, `<name>_LL`): drawn sorted with the map and the
   * characters, as a point. The shots' effects are drawn over them.
   */
  readonly element?: boolean
  /** Whose muzzle it comes out of; none for the dust. */
  readonly shooter?: string
  /** The shooter's sequence whose hot spot is the muzzle: DISPARAPISTOLA if not given. */
  readonly muzzle?: string
  /** The ANM that sequence is in: the shooter's if not given (a turret's, its own graphic's). */
  readonly muzzleAnim?: string
  /** Which of its hot spots: the first if not given. */
  readonly hotspot?: number
}

/** The last shot fired or refused, for the debug panel. */
export interface ShotReport {
  tick: number
  shooter: string
  /** The element aimed at; null for a point. */
  target: string | null
  /**
   * It reached the element, it missed, it started a burst (the submachine gun's bullets only
   * raise dust), or it was not fired: out of range, or no free line.
   */
  outcome: 'hit' | 'miss' | 'burst' | 'range' | 'line'
}

/** The subcommand each decoy verb starts AuManejaSegnuelo with (`+0x50` of its record). */
const DECOY_SUBCOMMAND = {
  SEGNUELO: 'SUELTA',
  // The switch shows the decoy's state: OFF while it is off, and touching it switches it on.
  ACTSENUELOOFF: 'ACTIVA',
  ACTSENUELOON: 'DESACTIVA',
} as const

/**
 * What the game's route follower keeps to avoid repeating a failed local search: a count of the
 * messages it has received, when and where it last failed, and against which obstacle.
 */
export interface FollowerMemory {
  messages: number
  failAt: number
  /** `Obstacle.id` of the last failed search, null for none. */
  failObstacle: string | null
  failX: number
  failY: number
  /** Ticks the unit has stood on the point it was given (follower `[5]`, FUN_0048e790). */
  onTarget: number
}

/** More stuck ticks than this make the motor give up on its point (FUN_00435d80). */
const STALL_TICKS = 16
/** More free ticks than this reset the stuck count (FUN_00435d80). */
const FREE_TICKS = 4
/** The seed of the physics' generator at every step: "FISICA_SEED" (0x6ddecc, FUN_004367d0). */
const PHYSICS_SEED = footprintSeed('FISICA_SEED')

/** The turret's burst sound (FUN_005cf7d0(3, code, 0.75), from its reader FUN_005343b0). */
const TURRET_VOLUME = 0.75

/** A turret's muzzle flash (DISPARO.ANM): what its hot spots default to (FUN_005ec970). */
export const TURRET_FLASH = 'DISPAROVEHICULOS'
/**
 * The priority a route follower reads for a bicho without a simulator (FUN_0048f250): 5, above a
 * pedestrian's 1, so it goes round it.
 */
const NO_SIMULATOR_PRIORITY = 5

const degrees = (rad: number) => ((((rad * 180) / Math.PI) % 360) + 360) % 360
const radians = (deg: number) => (deg * Math.PI) / 180
/** Into [−180, 180) (FUN_00441070). */
const wrap180 = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180

/** AuEscalar with nothing to do (its method 13, FUN_004285a0). */
const idleClimb = (walls: boolean): ClimbAction => ({
  walls,
  state: 0,
  ladder: null,
  edge: null,
  foot: null,
  angle: 0,
  ticks: 0,
  animating: false,
  motor: null,
})

/**
 * AuEscalar's walk is over (its "ir a"'s bit 1, OURS: as the route follower ends) if it ended
 * within this of the point it walked to: the body's radius and CLIMB_FOOT, since the walker stops
 * against the wall before it reaches the point. Farther, the walk failed (bit 2).
 */
const CLIMB_REACHED = UNIT_RADIUS + 6

const freshFollower = (): FollowerMemory => ({
  messages: 0,
  failAt: -100,
  failObstacle: null,
  failX: 0,
  failY: 0,
  onTarget: 0,
})

export type Command =
  | {
      type: 'moveTo'
      unit: string
      x: number
      y: number
      run: boolean
      /** Walking speed for this order (u/tick), instead of WALK_SPEED: a patrol's leg speed. */
      speed?: number
      /**
       * Straight to the point, with no A* and no route follower (MSGO_MOTOR_GOTO, as AcpAndar
       * and acPatrulla send it): only the soldiers' motor and the physics.
       */
      direct?: boolean
      /**
       * The point's sector, as the interface found it under the tap (the game sends it with the
       * click, MSGA_ACTUASOBREPUNTO's `[9]`): the top of a wall, not the ground under it. Without
       * it, the sector there nearest the walker's height.
       */
      sector?: number
    }
  | { type: 'crouch'; unit: string; crouched: boolean }
  | { type: 'stop'; unit: string }
  /** Stand and turn to `angle` (MSGO_MOTOR_SETANG): at most MAX_TURN_PER_TICK a tick. */
  | { type: 'face'; unit: string; angle: number }
  /** A commando's verb: an immediate one, or one armed and aimed at `target`. */
  | { type: 'verb'; unit: string; verb: VerbId; target?: VerbTarget | null }
  /**
   * A plain tap on an element the commando can use (`World.canUse`): auUsar goes to it and acts
   * on it (FUN_005de4d0). The barrel, for the green beret: he picks it up; a vehicle or a house
   * (`object` is then the house's id): he gets in.
   */
  | { type: 'use'; unit: string; object: string }
  /**
   * A tap on a wall's face (`World.wallAt`): AuEscalar goes to climb it (MSGA_ESCALAMURO,
   * FUN_005de580). `face` is the index of the face; (x, y, z), the point the tap found on it.
   */
  | { type: 'climb'; unit: string; face: number; x: number; y: number; z: number }
  /**
   * A tap on the map while the commando climbs (`World.climbing`): AuEscalar's
   * (MSGA_ACTUASOBREPUNTO in its state 4, FUN_00429260), which sends him up or down from where he
   * is by whether he is above `my`, the tap's map pixel, on the screen.
   */
  | { type: 'climbTurn'; unit: string; my: number }

export interface WorldOptions {
  /** Snow marks: where they go. Without it nobody leaves any. */
  footprints?: FootprintGround
  /** Solid obstacles off the SEC (CHOQxxxx.VOL): steps bounce off them, the follower gets round. */
  obstacles?: readonly Obstacle[]
  /** The mission's animated sea (`.WATER`). Without it there is none. */
  water?: WaterParams | null
  /** The objects the commandos carry, drop and pick up (the decoys). */
  objects?: readonly ObjectInit[]
  /**
   * World → map pixels (FUN_0051f4e0), for the wakes' emitters. Without it no wake comes out.
   */
  project?: (x: number, y: number, z: number) => readonly [number, number]
  /** What the soldiers' brains share (the smoking clock's waits and smokers). A new one if not. */
  brains?: SoldierBrains
  /** The houses a patrol may go into. */
  houses?: readonly HouseInit[]
  /** The houses and the trees an explosion destroys. */
  destructibles?: readonly DestructibleInit[]
  /** The sequences of each ANM a house's debris may use, in the ANM's order (FUN_00483bd0). */
  debrisSequences?: Readonly<Record<string, readonly string[]>>
  /**
   * The map's `.SNOW` (`.GESTORMAPDRAW`, `[mundo+0x1448]+0x20`): its dust's sparks on snow are
   * white, on sand sand-coloured. Default true, as the game's (FUN_0057c6a0) with no
   * `.GESTORMAPDRAW`: neither MAPA0000 nor MAPA0001 gives one.
   */
  snow?: boolean
}

/**
 * What a pedestrian's motor asks its simulator for this tick (FUN_00461220): a step, u/tick, and a
 * turn, degrees, the whole of it (the simulator clamps it). `facing`: the turn is one in place to
 * the angle it was told (`turnTo`). `route`: the motor ends the tick driving along a route (state
 * 3, sub-state 2 or 3), which turns phase 4 off (`setPhaseMask`).
 */
interface MotorStep {
  dx: number
  dy: number
  turn: number
  facing: boolean
  route: boolean
}

/**
 * What a body brings to the physics' phases (FUN_00440270): its shape, its simulator's answers
 * (the longest step, method 16; crossing sectors, method 17) and its bumper's (at the walls,
 * method 3), and whether the CHOQ elements are run for it.
 */
interface BodyPhysics {
  shape: BodyShape
  /** The longest step; null, none. */
  maxStep: number | null
  /** Phase 1: where the centre's step from `a` to `b` runs into a wall, if it does. */
  cross(a: Point, b: Point): WallHit | null | undefined
  /** Phase 4: the first wall the body touches and stops at, at (x, y) turned by `angle`. */
  wall(x: number, y: number, angle: number): WallTouch | null
  /** Phase 8. */
  obstacles: boolean
  /**
   * A hull's phase 8 (OURS, `ObstacleField.hullOverlaps`): whether the body at (x, y) turned by
   * `angle` runs into a CHOQ volume. A step that does is not taken.
   */
  hullBlocked?(x: number, y: number, angle: number): boolean
}

/**
 * A commando's masks (`commandoMasks`), with what its auUsarVehiculo's `.VEHICULOS` adds to the
 * use mask (FUN_00433280).
 */
function riderMasks(init: UnitInit): Masks {
  const masks = commandoMasks((init.kit?.actions ?? []).map((a) => a.name))
  masks.use |= init.rider?.use ?? 0
  return masks
}

export class World {
  readonly units: Unit[]
  /** The objects: carried by a commando or on the map. */
  readonly objects: WorldObject[]
  readonly footprints: FootprintGround | null
  /** The CHOQ obstacles and the vehicles' hulls (`placeHulls`). */
  obstacles: ObstacleField | null
  /** The CHOQ obstacles alone. */
  private readonly choq: readonly Obstacle[]
  /** Where the hulls were when `obstacles` was last built. */
  private hullKey = ''
  /** The houses a patrol may go into. */
  private readonly houses: readonly HouseInit[]
  /** The houses that have fallen (`houseFalls`): their acCasa is gone, nobody goes in or out. */
  private readonly fallenHouses = new Set<string>()
  /** The sea's ripple clock, or null if the mission has no `.WATER`. */
  readonly water: WaterState | null
  /** Ticks run so far. */
  tick = 0
  private queue: Command[] = []
  /** What the diving commandos walk on: the same map with a diver's rules (built when needed). */
  private diveMesh: NavMesh | null = null
  /** Lines to say since the engine last took them. */
  private said: Said[] = []
  /** The sounds played once in this tick (FUN_005d7290): the engine takes them. */
  private sounds: PlayedSound[] = []
  /** The holes the explosions have left, in order. */
  readonly craters: Crater[] = []
  /** The pools of blood under the bodies, in order. */
  readonly bloodPools: BloodPool[] = []
  /**
   * The houses and trees an explosion destroys (ClassAcExplotaCasa, ClassAcExplotaEstatico), and
   * the other parts of the houses that pass their impacts on (AcTransmiteImpacto).
   */
  readonly destructibles: Destructible[]
  /** The tiles the ruins have swapped (`.CAMBIATILES`), in order: the engine redraws them. */
  readonly tileSwaps: TileSwap[] = []
  /** The effects of the shots still playing (`Flash`), in order. */
  readonly flashes: Flash[] = []
  /** The pieces the explosions have thrown (`Debris`), in order: the gone ones leave. */
  readonly debris: Debris[] = []
  /** The dust of the shots that missed (`Dust`), in order: the gone ones leave. */
  readonly dusts: Dust[] = []
  /**
   * What each character or object moved in the last whole tick (OURS: the game moves everyone in
   * its physics before the actions; here each one moves in its own turn, so the burst takes the
   * move of the tick before, the same for all).
   */
  private readonly lastMoves = new Map<string, readonly [number, number]>()
  /** The dust's random numbers, for its sparks (the game's `rand`; OURS: seeded with a name). */
  private dustSeed = footprintSeed('DISPFALL')
  /** Dust made so far: their ids. */
  private dustMade = 0
  /** The map's `.SNOW` (`WorldOptions.snow`). */
  private readonly snow: boolean
  /** The screen's shake (the world's `+0x144`), or null before a bomb sets it off. */
  shake: Shake | null = null
  /** The debris' random numbers (the game's `rand`; OURS: seeded with a name). */
  private debrisSeed = footprintSeed('PSTExpl')
  /**
   * The physics' random numbers (`0x7772c8`): seeded again with `"FISICA_SEED"` at the start of
   * every physics step (FUN_004367d0 → FUN_005c08f0). Only the orbit's tie-break on a centre draws
   * from it here (FUN_0043cd70); its other users, the impacts' push (FUN_00438c80 from the
   * simulator's method 21), FUN_0059a1d0 and FUN_0056c960, are not modelled.
   */
  private physicsSeed = PHYSICS_SEED
  /** Pieces thrown so far: their ids. */
  private debrisThrown = 0
  /** Sparks made so far (`0x77c8e4`): their colour phases (OURS: from 0). */
  private sparksMade = 0
  private readonly debrisSequences: Readonly<Record<string, readonly string[]>>
  /** The last shot, fired or refused; null before the first. */
  lastShot: ShotReport | null = null
  /** The logical footprints the commandos have left (AcDejarRastro), oldest first. */
  readonly trail: TrailPrint[] = []
  /** What the soldiers' brains share. */
  readonly brains: SoldierBrains
  /** For a local search on a map without CHOQ obstacles. */
  private readonly noObstacles = new ObstacleField([])
  /** Particles made so far: the game's counter that seeds their colour (`0x77c8e4`). */
  private particlesMade = 0
  private readonly project: WorldOptions['project'] | null
  /** The edges of the SEC that can be climbed (`climbableEdges`), `sector:edge`. */
  private readonly climbable: ReadonlySet<string>
  /** The walls' faces a tap finds (`wallFaces`): built on the first look, with `project`. */
  private faces: WallFace[] | null = null

  constructor(
    readonly mesh: NavMesh,
    inits: readonly UnitInit[],
    options: WorldOptions = {},
  ) {
    // The follower remembers obstacles by id: `choq:<index>`, also for ones built without it.
    const obstacles = options.obstacles?.map((o, i) => ({ ...o, id: o.id ?? `choq:${i}` }))
    this.project = options.project ?? null
    this.snow = options.snow ?? true
    this.climbable = climbableEdges(mesh)
    this.brains = options.brains ?? new SoldierBrains()
    this.choq = obstacles ?? []
    this.obstacles = obstacles?.length ? new ObstacleField(obstacles) : null
    this.units = inits.map((init) => this.createUnit(init))
    this.objects = (options.objects ?? []).map(createObject)
    for (const o of this.objects) this.placeObject(o)
    // `.AUTOMATICO`: nobody gets into it (FUN_005155d0 leaves its use mask without 0x10).
    for (const o of this.objects) if (o.nest && o.craft) o.craft.blocked = o.nest.automatic
    this.placeHulls()
    ;(options.objects ?? []).forEach((init, i) => {
      if (init.wake) this.objects[i]!.wake = this.makeWake(init.wake)
    })
    this.houses = options.houses ?? []
    this.destructibles = (options.destructibles ?? []).map((d) =>
      createDestructible(d, locate(mesh, d.x, d.y, d.z)),
    )
    this.debrisSequences = options.debrisSequences ?? {}
    // The pilots start in their vehicles.
    inits.forEach((init, i) => {
      const o = init.inside ? this.object(init.inside) : undefined
      if (o?.craft) this.board(this.units[i]!, o, o.craft)
    })
    inits.forEach((init, i) => this.bindActions(this.units[i]!, init))
    for (const u of this.units) this.askActions(u)
    this.footprints = options.footprints ?? null
    this.water = options.water ? createWater(options.water) : null
  }

  unit(id: string): Unit | undefined {
    return this.units.find((u) => u.id === id)
  }

  object(id: string): WorldObject | undefined {
    return this.objects.find((o) => o.id === id)
  }

  /** The lines the commandos have to say since the last call, in order; it empties them. */
  takeSaid(): Said[] {
    const said = this.said
    this.said = []
    return said
  }

  /**
   * The sounds played once since the last call (the barrel's, the explosions', the traps'), in
   * order, and forgets them.
   */
  takeSounds(): PlayedSound[] {
    const sounds = this.sounds
    this.sounds = []
    return sounds
  }

  /**
   * A plain tap on this object is an action of this commando, not a point to walk to: the
   * interface's check (FUN_005de3f0), `elemento+0x23c & comando+0x304`, on the bits the world
   * models (the barrel's). The object has to be on the map and shown, and no verb may be running:
   * then the tap is the running action's (FUN_005e0570).
   */
  canUse(unitId: string, objectId: string): boolean {
    const u = this.unit(unitId)
    if (!u?.kit || u.death) return false
    if (u.kit.running !== null && u.verb && u.verb.phase !== 'end') {
      const o = this.object(objectId)
      return !!o && this.canDiveTo(u, o)
    }
    const h = this.standingHouse(objectId)
    if (h) return this.canEnter(u, h)
    const o = this.object(objectId)
    if (!o || !lying(o)) return false
    if (o.craft) return this.canBoard(u, o, o.craft)
    if (o.ladder) return this.canUseLadder(u, o)
    return (o.masks.use & u.masks.use & HANDLED_USE) !== 0
  }

  /**
   * A ladder on its wall (not in state 5), for a commando on foot whose use mask meets the
   * ladder's (acEscala's 0x101, auUsar's 0x1: FUN_005de3f0). Rolled up too: auUsar goes to it
   * and touches it, and the ladder answers (`ladderTouch`), unrolling or not.
   */
  private canUseLadder(u: Unit, o: WorldObject): boolean {
    if (!o.ladder?.wall || o.state === LADDER.none) return false
    if (u.aboard || u.house || u.holder !== null || u.diving) return false
    return (o.masks.use & u.masks.use) !== 0
  }

  /**
   * A commando can go into the house (MSG_SOY_UNA_CASA → MSGA_ENTRAR_HABITACULO): it has acUsaHab
   * and is on foot, with auUsarVehiculo's bit 8, which acCasa's use mask has while it is a house
   * (FUN_004eed40, FUN_004f07e0: not the barracks, nor a prison without a prisoner, which the
   * world does not model); and a seat is free (FUN_00538b20, FUN_00536df0).
   */
  private canEnter(u: Unit, h: HouseInit): boolean {
    if (!u.rider || u.aboard || u.house || u.holder !== null || u.diving) return false
    if ((h.type ?? HOUSE_TYPE.house) !== HOUSE_TYPE.house) return false
    if ((u.masks.use & CRAFT_USE.seat) === 0) return false
    return !this.houseFull(h)
  }

  /** Whether all of the house's seats are taken (FUN_00538b20: `+0xc` against `+0x8`). */
  private houseFull(h: HouseInit): boolean {
    return this.units.filter((x) => x.house === h.id).length >= HOUSE_SEATS
  }

  /**
   * The wall a tap at map pixel (mx, my) finds for this commando to climb (FUN_005de580, with the
   * list of faces FUN_00570500 builds and FUN_005703d0's hit test), or null: it has to climb walls
   * (`.ESCALAMUROS SI`), be alive and on foot, and not be climbing already (AuEscalar's method 10
   * refuses in its state 4: there the tap is a point, which turns it back or not). The first face
   * that holds the tap, and the point on it.
   */
  wallAt(
    unitId: string,
    mx: number,
    my: number,
  ): { face: number; x: number; y: number; z: number } | null {
    const u = this.unit(unitId)
    const climb = u?.climb
    if (!u || !climb?.walls || u.death || u.aboard || u.house || u.holder !== null) return null
    if (climb.state === 4) return null
    const faces = this.wallFaceList()
    for (let i = 0; i < faces.length; i++) {
      const hit = faceHit(this.mesh, faces[i]!, mx, my)
      if (hit) return { face: i, x: hit[0], y: hit[1], z: hit[2] }
    }
    return null
  }

  /**
   * Whether this commando is on a wall (AuEscalar in its state 4): a tap on the map is the
   * climb's (`climbTurn`), not a point to walk to, nor a wall, nor an element (FUN_005e0570 gives
   * it to the action that runs).
   */
  climbing(unitId: string): boolean {
    const u = this.unit(unitId)
    return !!u && !u.death && u.climb?.state === 4
  }

  /** The walls' faces (`wallFaces`), none without a projection. */
  private wallFaceList(): WallFace[] {
    if (!this.faces) {
      const project = this.project
      this.faces = project ? wallFaces(this.mesh, this.climbable, project) : []
    }
    return this.faces
  }

  /**
   * A commando can get into the vehicle (MSG_SOY_UN_VEHICULO → MSGA_PUEDO_SUBIR): it has
   * acUsaHab and is on foot, the vehicle can be driven (`drivable`), and its use mask, as its acPilotaje
   * leaves it (`craftUse`), shares a bit with the commando's (FUN_005de3f0).
   */
  private canBoard(u: Unit, o: WorldObject, c: CraftState): boolean {
    if (!u.rider || u.aboard || !this.drivable(o)) return false
    return (craftUse(c) & u.masks.use & BOARD_USE) !== 0
  }

  /**
   * Diving, a tap on an element is AuBucear's (FUN_005e0570 gives MSGA_ACTUASOBREELEMENTO to the
   * running verb's action; its method 4, FUN_004222a0): on one with ACZODIAC's bit in its use mask
   * (`elemento+0x23c & 0x2000`, the raft) it is not a point but the way into it (`startDiveTo`),
   * and the cursor over it is the hand on the lever (IT_TRAJEBUZO's `+0x78`, CUR_USAR, by its
   * method 14, FUN_00422010, on what method 15, FUN_00422030, saw under the mouse). OURS: only if
   * the commando could get into it now (`canBoard`); the game goes to it anyway, and touching it
   * comes out of the water whether it gets in or not.
   */
  private canDiveTo(u: Unit, o: WorldObject): boolean {
    if (!u.diving || u.aboard || u.kit?.running !== 'TRAJEBUZO') return false
    if (!o.craft || !lying(o) || (o.masks.use & DIVE_OUT_USE) === 0) return false
    return this.canBoard(u, o, o.craft)
  }

  /**
   * The element a commando is on its way to use, or null: auUsar's (`use`), or the one AuBucear
   * goes to (`+0x19c`, while `+0x16c`).
   */
  usingElement(unitId: string): string | null {
    const u = this.unit(unitId)
    if (!u) return null
    if (u.use) return u.use.object
    const dive = u.verb
    return u.diving && dive?.verb === 'TRAJEBUZO' && dive.phase === 'hold' ? dive.object : null
  }

  /** The graph the unit walks on: a diver's while it dives, the walkers' otherwise. */
  meshOf(u: Unit): NavMesh {
    return u.diving ? this.waterMesh() : this.mesh
  }

  /**
   * The height of the unit's destination, to draw it where it is: on its route's last sector, or
   * on its own without a route (the order is then in its sector); its own height without either.
   */
  destinationZ(u: Unit): number {
    const end = u.destination
    if (!end) return u.z
    const sector = u.route ? u.route.sectors[u.route.sectors.length - 1]! : u.sector
    const s = sector >= 0 ? this.meshOf(u).sectors[sector] : undefined
    return s ? sectorZ(s, end[0], end[1]) : u.z
  }

  /** Queues an order for the next tick. */
  command(command: Command): void {
    this.queue.push(command)
  }

  /** An order from a behaviour, during the tick: it takes effect at once. */
  order(command: Command): void {
    this.apply(command)
  }

  /**
   * Advances one tick. The order of these calls is part of the behaviour: what each one leaves,
   * the next ones find.
   */
  step(): void {
    this.startTick()
    this.expireFlashes()
    const queue = this.queue
    this.queue = []
    for (const command of queue) this.apply(command)
    // ClassAcMuerte's tick: whoever was hit to death falls, the hurt get over it.
    for (const u of this.units) this.stepDeath(u)
    // The bicho's tick (FUN_0055c0a0) lowers its alert by 1.
    for (const u of this.units) if (u.alert > 0) u.alert--
    // The dead do nothing of their own; a brain out of its calm has paused its patrol
    // (MSGA_PATRULLA_PAUSE).
    // The boat's acclancha pauses its patrol while it attacks (MSGA_PATRULLA_PAUSE).
    for (const u of this.units)
      if (!u.death && (!u.brain || isCalm(u.brain)) && !u.crew?.paused) u.behaviour?.tick(u, this)
    this.turnHeads()
    // The physics moves each character without looking at the others (FUN_00440430 with every
    // phase but 0x10), then checks the characters against each other where they ended up.
    this.reseedPhysics()
    const walkers: Unit[] = []
    for (const u of this.units) {
      if (this.update(u)) walkers.push(u)
      this.settle(u)
    }
    // The vehicles the commandos get into move with the characters (OURS: after them, so that
    // their pilots' orders of this tick reach them), and their passengers go with them.
    this.driveCrafts()
    this.placeHulls()
    for (const u of this.units) if (u.aboard) this.followCraft(u, u.aboard)
    this.touchOthers(walkers)
    this.touchDusts()
    this.closePhysics(walkers)
    this.burnOnContact()
    this.stepObjects()
    this.stepDusts()
    this.leaveFootprints()
    // The shake counts its ticks (FUN_0059bad0 → FUN_0062e520).
    if (this.shake?.on) stepShake(this.shake)
    this.leaveTrails()
    this.stepWakes()
    // Then the water (FUN_0059bad0 calls it right after the marks' manager).
    if (this.water) stepWater(this.water)
    this.see()
    this.tick++
  }

  /** Keeps what each one moved in the last tick (the burst follows it) and where it is now. */
  private startTick(): void {
    this.lastMoves.clear()
    for (const b of [...this.units, ...this.objects])
      if (b.x !== b.prevX || b.y !== b.prevY)
        this.lastMoves.set(b.id, [b.x - b.prevX, b.y - b.prevY])
    for (const b of [...this.units, ...this.objects, ...this.debris]) {
      b.prevX = b.x
      b.prevY = b.y
      b.prevZ = b.z
    }
  }

  /** The shots' effects whose sequence is over go (OURS: as the game's one-shot elements end). */
  private expireFlashes(): void {
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]!
      if (this.tick - f.tick >= f.ticks) this.flashes.splice(i, 1)
    }
  }

  /**
   * AcVigilar sweeps the head with the other actions; then the vision turns it (ASSUMPTION: the
   * organs' tick comes after the actions').
   */
  private turnHeads(): void {
    for (const u of this.units) {
      if (!u.vision) continue
      if (u.watch) stepWatch(u.watch, u.vision, u)
      if (u.lookout) stepLookout(u.lookout, u.vision, this.lookoutHost(u))
      turnHead(u.vision)
    }
  }

  /** The vehicles the commandos get into, each one its tick (`driveCraft`): not the nests. */
  private driveCrafts(): void {
    for (const o of this.objects)
      if (o.craft && !o.nest && this.drivable(o)) this.driveCraft(o, o.craft)
  }

  /**
   * The objects' tick, and what explodes and burns. The bombs and barrels that explode hit what is
   * around them once every object has had its tick, and the houses and trees being destroyed have
   * had theirs: what they reach explodes, or starts being destroyed, on the next one.
   */
  private stepObjects(): void {
    const exploded: WorldObject[] = []
    for (const o of this.objects) {
      const holder = o.holder === null ? null : (this.unit(o.holder) ?? null)
      const deep = this.mesh.sectors[o.sector]?.typeId === DEEP_WATER
      const event = stepObject(o, holder, deep)
      if (event === 'exploded') exploded.push(o)
    }
    // The pieces thrown in this tick fly from the next one (ASSUMED: their action is added to the
    // list after the ones that run now).
    const flying = this.debris.length
    const burning = this.destructibles.filter((d) => d.state === RUIN.burning)
    const wrecking = this.objects.filter((o) => o.wreck?.state === RUIN.burning)
    for (const o of exploded) this.blowUp(o)
    for (const d of burning) this.stepRuin(d)
    for (const o of wrecking) this.stepWreckOf(o)
    this.flyDebris(flying)
  }

  /**
   * The first `flying` pieces thrown (ClassAcBoundAround), with the other actions; the gone ones
   * leave. Each one's sparks (ClassAcPSChispas) after it: on while it flies (MSGA_CHISPAS_OFF when
   * it stops), gone with it.
   */
  private flyDebris(flying: number): void {
    const ground = this.debrisGround()
    for (let i = 0; i < flying; i++) {
      const d = this.debris[i]!
      stepDebris(d, ground)
      const sparks = d.sparks
      if (!sparks) continue
      if (d.gone || !this.project) {
        d.sparks = null
        continue
      }
      sparks.on = sparks.on && d.moving
      stepSparks(sparks, sparks.on ? this.project(d.x, d.y, d.z) : null)
      if (sparks.done) d.sparks = null
    }
    for (let i = this.debris.length - 1; i >= 0; i--)
      if (this.debris[i]!.gone) this.debris.splice(i, 1)
  }

  /**
   * The ones that carry AcPisar leave their marks in the snow; the manager ages them after the
   * characters' actions, once per tick (FUN_0059bad0).
   */
  private leaveFootprints(): void {
    const marks = this.footprints
    if (!marks) return
    for (const u of this.units)
      if (u.footprints && !u.aboard && !u.house && !u.climb?.motor)
        leaveFootprint(u.footprints, u, this.mesh.sectors[u.sector], marks)
    for (const pool of marks.pools) pool.tick()
  }

  /** The logical footprints: the old ones age, the commandos leave new ones. */
  private leaveTrails(): void {
    ageTrail(this.trail)
    for (const u of this.units) {
      if (!u.trail || u.death || u.holder !== null || u.aboard || u.house || u.climb?.motor)
        continue
      const print = leaveTrail(u.trail, u, this.mesh.sectors[u.sector]?.typeId)
      if (print) this.trail.push(print)
    }
  }

  /** The wakes, with the other actions (ASSUMPTION: like AcPisar, after the move). */
  private stepWakes(): void {
    for (const u of this.units) if (u.wake) stepWake(u.wake, this.wakeEmitter(u), u.angle)
    for (const o of this.objects) if (o.wake) stepWake(o.wake, this.objectWakeEmitter(o), o.angle)
  }

  /**
   * Who sees what in this tick, and what the soldiers do about it (OURS: after everyone has
   * moved, in the order of the units, with no messages in between):
   * 1. the vision of every live soldier with AcVigilar (`sightPass`): what it sees, in
   *    `Unit.sight`; a commando seen is flagged (FL_VISTOAUX), and its `seen` is that flag from
   *    the next tick on (FUN_0055c0a0);
   * 2. its brain takes what it saw (`perceive`) and has its tick (`stepBrain`);
   * 3. its weapon has its tick (soldierGun.ts).
   */
  private see(): void {
    const targets = this.sightTargets()
    const byId = new Map(targets.map((t) => [t.id, t]))
    const seenByGermans = this.look(targets)
    this.stepBrains(byId)
    // MSGO_MOTOR_SETANG to the nests in this tick: the motor turns to the one with the most
    // charisma (the gunner's acMetrallero over the nest's own AcNidoMetralleta).
    const turns = new Map<string, { angle: number; charisma: number }>()
    const turn = (id: string, angle: number, charisma: number) => {
      const was = turns.get(id)
      if (!was || charisma >= was.charisma) turns.set(id, { angle, charisma })
    }
    this.stepGunners(byId, turn)
    for (const u of this.units) if (u.gun && !u.death) stepSoldierGun(u.gun, this.gunHost(u))
    for (const o of this.objects) if (o.nest && !o.removed) this.stepNestOf(o, o.nest, turn)
    for (const u of this.units) if (u.crew && u.lookout && !u.death) this.stepCrewOf(u, byId)
    for (const u of this.units) if (u.turret && !u.death) this.stepTurretOf(u, u.turret)
    for (const [id, { angle }] of turns) {
      const o = this.object(id)
      if (o) o.angle = normalizeAngle(angle)
    }
    for (const u of this.units) if (u.side === 2) u.seen = seenByGermans.has(u.id)
  }

  /**
   * The vision of every live soldier with AcVigilar in this tick (`Unit.sight`). Returns the
   * commandos the Germans have seen.
   */
  private look(targets: readonly SightTarget[]): Set<string> {
    const seenByGermans = new Set<string>()
    for (const u of this.units) {
      if (!this.looks(u)) continue
      const seen = sightPass(visionCone(u, u.vision!), u, targets, this.mesh, this.obstacles, {
        height: u.vision!.height,
      })
      u.sight = { tick: this.tick, seen: seen.map((t) => t.id) }
      // AcVigilar's watcher (FUN_0053c350): where the element it is fixed on is.
      if (u.watch) for (const t of seen) watchSaw(u.watch, t.id, [t.x, t.y, t.z])
      if (u.side === 1) for (const t of seen) if (t.flags & FL.ALLY) seenByGermans.add(t.id)
    }
    return seenByGermans
  }

  /** The soldiers' brains take what they have seen (`perceive`) and have their tick. */
  private stepBrains(byId: ReadonlyMap<string, SightTarget>): void {
    const host = this.brainHost()
    for (const u of this.units) {
      if (u.death || !u.brain) continue
      const seen: Seen[] = (u.sight?.seen ?? []).flatMap((id) => {
        const target = byId.get(id)
        if (!target) return []
        const print = target.flags & FL.FOOTPRINT ? this.trail.find((p) => p.id === id) : undefined
        // AcVigilar hands the brain only the footprints its table lets through (FUN_0050e230).
        if (print && u.watch && !footprintNews(u.watch, print)) return []
        return [{ target, kind: classify(target), unit: this.unit(id), print }]
      })
      perceive(u.brain, u, seen, host)
      stepBrain(u.brain, u, host)
    }
  }

  /** The nests' gunners take what they have seen and have their tick (acMetrallero). */
  private stepGunners(
    byId: ReadonlyMap<string, SightTarget>,
    turn: (id: string, angle: number, charisma: number) => void,
  ): void {
    for (const u of this.units) {
      if (!u.gunner || u.death) continue
      const gunner = this.gunnerHost(u, u.gunner, turn)
      gunnerSees(u.gunner, this.gunnerSeen(u, byId), gunner)
      stepGunner(u.gunner, gunner)
    }
  }

  /** What acLVigilar tells the boat's other actions: losing its target (`stepLookout`). */
  private lookoutHost(u: Unit) {
    return {
      x: u.x,
      y: u.y,
      angle: u.angle,
      lost: () => {
        if (u.crew) crewLost(u.crew)
      },
    }
  }

  /**
   * The patrol boat's acLVigilar and acclancha in this tick: what its vision saw
   * (MSGA_VISTA_ELEMENTOVISIBLE, FUN_0050e4c0), in the order seen: an element of side 2 (the
   * commandos, alive or dead, FUN_0040893b) is MSGA_ENEMIGO_VISTO to acclancha (`crewSees`), and
   * then, if it is the one the vision follows, seen there (`lookoutSaw`). Then acclancha's tick
   * (`stepCrew`): the turret's aim, and the motor stopped and the patrol paused, or unpaused.
   */
  private stepCrewOf(u: Unit, byId: ReadonlyMap<string, SightTarget>): void {
    const crew = u.crew!
    const lookout = u.lookout!
    const host: CrewHost = {
      x: u.x,
      y: u.y,
      fixVision: (id, at) => fixLookout(lookout, id, [at[0], at[1], at[2]]),
      turretAim: (at) => {
        if (u.turret) turretAim(u.turret, at)
      },
      moving: this.lastMoves.has(u.id),
      stopMotor: () => this.order({ type: 'stop', unit: u.id }),
      watchOn: () => lookoutOn(lookout),
    }
    for (const id of u.sight?.seen ?? []) {
      const t = byId.get(id)
      if (!t || t.side !== 2) continue
      const seen = this.unit(id)
      crewSees(
        crew,
        {
          id,
          x: t.x,
          y: t.y,
          z: t.z,
          height: t.height,
          dead: (t.flags & FL.DEAD) !== 0,
          aboard: seen?.aboard != null,
        },
        host,
      )
      lookoutSaw(lookout, id, [t.x, t.y, t.z])
    }
    stepCrew(crew, host)
  }

  /**
   * ClassAcTorreta's tick (`stepTurret`): its burst (`armBurst` at the point, `.ARCO` and
   * `.RAFAGA`; its sound, `.SONIDOMETRALLETA`, on the vehicle while it lasts) lets out a bullet a
   * tick from the vehicle's point. A German vehicle's are a soldier's (type 0, FUN_005d2850 with a
   * height of 0: `bulletShot`; the burst's constructor, FUN_005cfbe0, by the side of the shooter):
   * their dust hits the commandos with 30. Its muzzle flashes (DISPAROVEHICULOS, the default of the
   * turret's hot spots, FUN_005ec970) on the two hot spots of its graphic's METRALLETA (OURS: one
   * for each bullet, as the nest's RAFAGANIDO).
   */
  private stepTurretOf(u: Unit, t: TurretState): void {
    const host: TurretHost = {
      x: u.x,
      y: u.y,
      z: u.z,
      angle: u.angle,
      fire: (point, arc, rounds) => {
        t.burst = armBurst(u, point, arc, rounds, [0, 0], footprintSeed(`${u.id}:${this.tick}`))
        u.gunSound = { effect: t.sound, volume: TURRET_VOLUME }
      },
      burstTick: () => {
        const b = t.burst
        if (!b) return false
        const { end, more } = burstBullet(b, u)
        const from = shotPoint(u)
        resolveShot(
          this.shotSink(),
          bulletShot(
            this.mesh,
            this.obstacles,
            { id: u.id, sector: u.sector },
            from,
            (Math.atan2(end[1] - from[1], end[0] - from[0]) * 180) / Math.PI,
            Math.hypot(end[0] - from[0], end[1] - from[1]),
            [0, 0],
            end[2],
          ),
        )
        this.turretFlashes(u, t)
        if (!more) {
          t.burst = null
          u.gunSound = null
        }
        return more
      },
    }
    stepTurret(t, host)
  }

  /** The turret's muzzle flashes, one on each hot spot of its METRALLETA. */
  private turretFlashes(u: Unit, t: TurretState): void {
    const [px, py, pz] = t.position
    const a = (u.angle * Math.PI) / 180
    for (const hotspot of [0, 1])
      this.flashes.push({
        id: `${u.id}:turret:${hotspot}:${this.tick}`,
        anim: 'DISPARO',
        sequence: TURRET_FLASH,
        x: u.x + px * Math.cos(a) - py * Math.sin(a),
        y: u.y + px * Math.sin(a) + py * Math.cos(a),
        z: u.z + pz,
        angle: turretFacing(t),
        tick: this.tick,
        ticks: 2,
        shooter: u.id,
        muzzleAnim: t.anim,
        muzzle: TURRET_SEQ.fire,
        hotspot,
      })
  }

  /**
   * What the gunner's vision hands its acMetrallero in this tick (MSGA_VISTA_ELEMENTOVISIBLE): the
   * live commandos and the bodies, with what each moved in its last tick.
   */
  private gunnerSeen(u: Unit, byId: ReadonlyMap<string, SightTarget>): GunnerSeen[] {
    return (u.sight?.seen ?? []).flatMap((id): GunnerSeen[] => {
      const t = byId.get(id)
      if (!t) return []
      const body = (t.flags & (FL.DEAD_GERMAN | FL.DEAD_ALLY)) !== 0
      if (!body && (t.flags & FL.ALLY) === 0) return []
      const [dx, dy] = this.lastMoves.get(id) ?? [0, 0]
      return [
        {
          id,
          x: t.x,
          y: t.y,
          z: t.z,
          kind: body ? 'body' : 'enemy',
          dying: false,
          step: [dx, dy, 0],
        },
      ]
    })
  }

  /** What a gunner's acMetrallero asks of the world. */
  private gunnerHost(
    u: Unit,
    g: GunnerState,
    turn: (id: string, angle: number, charisma: number) => void,
  ): GunnerHost {
    const o = this.object(g.nest)
    return {
      x: u.x,
      y: u.y,
      z: u.z,
      angle: u.angle,
      inNest: u.aboard?.craft === g.nest,
      nest: o ? [o.x, o.y, o.z] : [u.x, u.y, u.z],
      targetState: (id) => {
        const t = this.unit(id)
        return {
          gone: !t || t.death !== null || t.holder !== null,
          moved: this.lastMoves.has(id),
        }
      },
      aim: (point, step) => {
        if (o?.nest) nestAim(o.nest, point, step)
      },
      fire: () => {
        if (o?.nest) nestFire(o.nest)
      },
      turnNest: (angle) => turn(g.nest, angle, g.charisma),
      getOut: () => {
        const aboard = u.aboard
        const craft = aboard && this.craftOf(aboard)
        if (!aboard || !craft) return
        const place = this.exitPoint(u, aboard, craft, false)
        if (place) this.leaveCraft(u, aboard, false, place)
      },
      getIn: () => {
        const c = o?.craft
        if (!o || !c || u.aboard || c.occupants[0] !== null || !this.drivable(o)) return
        this.board(u, o, c)
      },
      face: (angle) => this.order({ type: 'face', unit: u.id, angle: normalizeAngle(angle) }),
      rifle: (point) => {
        if (!u.gun) return
        if (point) fireAt(u.gun, point)
        else fireOff(u.gun)
      },
      head: (angle) => {
        if (u.vision) setHead(u.vision, angle, g.charisma)
      },
      fixWatch: (id, at) => {
        if (u.watch) fixWatch(u.watch, id, [at[0], at[1], at[2]])
      },
      watchOn: () => {
        if (u.watch) watchOn(u.watch)
      },
      sound: (effect) => this.sounds.push({ effect, volume: 0.75, at: [u.x, u.y] }),
    }
  }

  /**
   * ClassAcNidoMetralleta's tick (`stepNest`): whoever sits at it is allied or not
   * (MSGA_PREGUNTA_BANDO); its motor (MotorObjeto `.FIJO`) turns it at once, at the end of the
   * tick, to the angle asked with the most charisma (INFERRED: MSGO_MOTOR_SETANG on a fixed motor
   * is not read); its flashes come out of the hot spot of its
   * DISPARA; its bullets are a soldier's (`bulletShot`, FUN_005d2850, with no jitter) or, with a
   * commando at it, its own (`nestBullet`, FUN_005d3c70). OURS: RAFAGANIDO, one frame, is shown
   * again on every bullet of the burst, as the burst's light.
   */
  private stepNestOf(
    o: WorldObject,
    n: NestState,
    turn: (id: string, angle: number, charisma: number) => void,
  ): void {
    const id = o.craft?.occupants[0]
    const gunner = id ? this.unit(id) : undefined
    const allied = gunner?.side === 2
    const flash = (sequence: string, ticks: number) =>
      this.flashes.push({
        id: `${o.id}:${sequence}:${this.tick}`,
        anim: 'DISPARO',
        sequence,
        x: o.x,
        y: o.y,
        z: o.z,
        angle: o.angle,
        tick: this.tick,
        ticks,
        shooter: o.id,
        muzzle: NEST_SEQ.fire,
      })
    if (n.state === NEST_STATE.firing && n.burstCount < n.burst) flash(NEST_FLASH.burst, 1)
    const host: NestHost = {
      x: o.x,
      y: o.y,
      z: o.z,
      angle: o.angle,
      allied,
      turn: (angle) => turn(o.id, angle, n.charisma),
      sequence: (name) => {
        if (o.sequence !== name) playObject(o, name, 1)
      },
      flash: (name) => flash(name, name === NEST_FLASH.tail ? 2 : 1),
      sound: (on) => {
        o.sound = on ? NEST_SOUND : null
      },
      bullet: (to) => {
        const from = shotPoint(o)
        const shooter = { id: o.id, sector: o.sector }
        const record = allied
          ? nestBullet(this.mesh, this.obstacles, shooter, from, to, this.lineBodies(o))
          : bulletShot(
              this.mesh,
              this.obstacles,
              shooter,
              from,
              o.angle,
              Math.hypot(to[0] - o.x, to[1] - o.y),
              [0, 0],
              to[2],
            )
        resolveShot(this.shotSink(), record)
      },
    }
    stepNest(n, host)
  }

  /**
   * What a commando's bullet from a nest may run into (FUN_005cf8b0): the physics' list but the
   * commandos (side 2), the nest itself and what sits at it: the characters (`inPhysics`), the
   * barrels and bombs, the vehicles and the other nests, each as its cylinder.
   */
  private lineBodies(nest: WorldObject): LineBody[] {
    const bodies: LineBody[] = []
    for (const u of this.units) if (u.side !== 2 && this.inPhysics(u)) bodies.push(u)
    for (const o of this.objects) {
      if (o === nest || !lying(o) || o.removed) continue
      if (o.kind === 'barrel' || o.kind === 'bomb' || o.kind === 'nest' || o.wreck)
        bodies.push({ id: o.id, x: o.x, y: o.y, z: o.z, radius: o.radius, height: o.height })
    }
    return bodies
  }

  /** A live soldier with a vision and AcVigilar looks every tick. */
  private looks(u: Unit): boolean {
    return (
      !u.death && u.vision !== null && (u.watch !== null || u.lookout !== null) && u.holder === null
    )
  }

  /**
   * The elements the vision can see, as it sees them (the world's list the game's box search
   * walks, `[0x7b72f0]+0x260`, FUN_005fe0d0 → FUN_005fdff0):
   * - the characters on the map (not the ones in a container, nor a commando out of that list,
   *   camouflaged or diving unseen, `unlisted`): a live commando is an ally (FL_VIS_ALIADO),
   *   crouched or diving (still seen when it dived); a
   *   live German is seen only attacking (FL_VIS_ALEMAN_ATACANDO, its brain in 7 or 0xf); the
   *   dying and the dead are FL_MUERTO, with FL_VIS_ALEMANMUERTO or FL_VIS_ALIADOMUERTO;
   * - the decoys that are on (FL_VIS_SENUELO), neutral;
   * - the logical footprints (FL_VIS_PISADA), neutral.
   */
  sightTargets(): SightTarget[] {
    const targets: SightTarget[] = []
    for (const u of this.units) {
      if (u.holder !== null || u.unlisted) continue
      let flags = 0
      if (u.death) flags = FL.DEAD | (u.side === 2 ? FL.DEAD_ALLY : FL.DEAD_GERMAN)
      else if (u.side === 2) {
        flags = FL.ALLY
        if (u.crouched) flags |= FL.CROUCHED
        if (u.diving) flags |= FL.DIVING
      } else if (u.brain?.attacking) flags = FL.GERMAN_ATTACKING
      targets.push({
        id: u.id,
        x: u.x,
        y: u.y,
        z: u.z,
        radius: u.radius,
        height: u.height,
        side: u.side,
        flags,
      })
    }
    for (const o of this.objects) {
      if (o.kind !== 'decoy' || !o.on || !lying(o)) continue
      targets.push({
        id: o.id,
        x: o.x,
        y: o.y,
        z: o.z,
        radius: o.radius,
        height: o.height,
        side: 0,
        flags: FL.DECOY,
      })
    }
    for (const p of this.trail)
      targets.push({
        id: p.id,
        x: p.x,
        y: p.y,
        z: p.z,
        radius: TRAIL_SIZE,
        height: TRAIL_SIZE,
        side: 0,
        flags: FL.FOOTPRINT,
      })
    return targets
  }

  /**
   * For the debug panel: whether the soldier sees each commando now, and if not why (`canSee`).
   * Empty for one that does not look.
   */
  sightReport(id: string): { unit: string; result: SightResult | 'hidden' }[] {
    const u = this.unit(id)
    if (!u || !this.looks(u)) return []
    const cone = visionCone(u, u.vision!)
    const targets = new Map(this.sightTargets().map((t) => [t.id, t]))
    return this.units
      .filter((c) => c.side === 2 && c.kit && !c.death)
      .map((c) => {
        const t = targets.get(c.id)
        if (!t) return { unit: c.id, result: 'hidden' as const }
        const result = canSee(cone, u, t, this.mesh, this.obstacles, { height: u.vision!.height })
        return { unit: c.id, result }
      })
  }

  /** What the brains ask of the world. */
  private brainHost(): BrainHost {
    return {
      face: (u, angle) => this.order({ type: 'face', unit: u.id, angle }),
      stop: (u) => this.order({ type: 'stop', unit: u.id }),
      walkTo: (u, x, y) => {
        if (Math.hypot(x - u.x, y - u.y) < ARRIVED_DISTANCE) return 'there'
        u.turnTo = null
        this.walkTo(u, x, y, false)
        return u.path.length > 0 ? 'walking' : 'none'
      },
      goTo: (u, x, y) => this.order({ type: 'moveTo', unit: u.id, x, y, run: false, direct: true }),
      patrolPoint: (u) => u.behaviour?.nextPoint?.() ?? null,
      onSnow: (u) => ((this.mesh.sectors[u.sector]?.typeId ?? 0) & 2) !== 0,
      sound: (u, effect) => this.sounds.push({ effect, volume: 0.75, at: [u.x, u.y] }),
    }
  }

  /** What a soldier's weapon asks of the world. */
  private gunHost(u: Unit): GunHost {
    const gun = u.gun!
    return {
      from: shotPoint(u),
      pose: (name) => {
        if (name === null) {
          if (u.pose?.name === GUN_SEQ.draw || u.pose?.name === GUN_SEQ.fire) u.pose = null
          return
        }
        if (!u.sequences[name] || u.hurt > 0) return
        u.pose = { name, speed: 1 }
        this.setSequence(u, name)
      },
      aimPoint: (target) => {
        const t = this.unit(target)
        return t && t.holder === null ? shotPoint(t) : null
      },
      shoot: (to, target) => this.soldierShot(u, gun, to, target),
      burstSound: () => this.sounds.push({ ...SMG_SOUND, at: [u.x, u.y] }),
      bullet: (angle, distance, jitter, to, target) => {
        // At an element, its feet (`+0x10`) and its height; at a point, its height and 0.
        const t = target === null ? undefined : this.unit(target)
        const [z, height] = t ? [t.z, t.height] : [to[2], 0]
        const record = bulletShot(
          this.mesh,
          this.obstacles,
          u,
          shotPoint(u),
          angle,
          distance,
          jitter,
          z,
          height,
        )
        this.muzzleFlash(u, SMG_FLASH)
        resolveShot(this.shotSink(), record)
      },
      hold: (angle) => {
        this.endOrder(u)
        u.held = true
        u.turnTo = ((angle % 360) + 360) % 360
      },
    }
  }

  /**
   * One shot of a soldier's rifle or pistol at the element (FUN_005d24b0, FUN_005d2110) or at the
   * point (FUN_005d2670, FUN_005d22d0): it reaches the element only if its vision sees it in this
   * tick (`aimShot` with `sees`). Its muzzle flash (OURS: the pistol's, DISPAROPISTOLA, for both)
   * on the hot spot of its DISPARAR.
   */
  private soldierShot(u: Unit, gun: GunState, to: Vec3, target: string | null): void {
    const weapon = gun.weapon === WEAPON.pistol ? SOLDIER_PISTOL_SHOT : RIFLE_SHOT
    const sees = target !== null && (u.sight?.seen.includes(target) ?? false)
    const record = aimShot(this.mesh, this.obstacles, weapon, u, shotPoint(u), to, target, sees)
    this.muzzleFlash(u, PISTOL_FLASH)
    resolveShot(this.shotSink(), record)
    this.lastShot = {
      tick: this.tick,
      shooter: u.id,
      target,
      outcome: record.hit === null ? 'miss' : 'hit',
    }
  }

  /** A soldier's muzzle flash, on the hot spot of its DISPARAR. */
  private muzzleFlash(u: Unit, flash: { anim: string; sequence: string; ticks: number }): void {
    this.flashes.push({
      id: `${u.id}:${flash.sequence}:${this.tick}`,
      anim: flash.anim,
      sequence: flash.sequence,
      x: u.x,
      y: u.y,
      z: u.z,
      angle: u.angle,
      tick: this.tick,
      ticks: flash.ticks,
      shooter: u.id,
      muzzle: GUN_SEQ.fire,
    })
  }

  /** How the unit moves now. */
  static mode(u: Unit): MoveMode {
    return moveMode(u)
  }

  /** World units per tick for the unit's posture and order, before the water factor. */
  static baseSpeed(u: Unit): number {
    return baseSpeed(u)
  }

  private createUnit(init: UnitInit): Unit {
    let { x, y } = init
    let sector = locate(this.mesh, x, y)
    // A vehicle stays where the data puts it: the boat floats on deep water, which nobody walks.
    if (!init.vehicle && (sector < 0 || !this.mesh.sectors[sector]!.walkable)) {
      const near = nearestWalkablePoint(this.mesh, x, y)
      if (near) {
        ;[x, y] = near.point
        sector = near.sector
      }
    }
    const z = sector >= 0 ? sectorZ(this.mesh.sectors[sector]!, x, y) : 0
    const name = init.name ?? init.id
    const stats = COMMANDOS[name]
    return {
      id: init.id,
      anim: init.anim,
      name,
      runSpeed: stats?.runSpeed ?? DEFAULT_RUN_SPEED,
      energy: stats
        ? { current: stats.energy, max: stats.energy }
        : init.death
          ? { current: 100, max: 100 }
          : null,
      deathCharisma: init.death?.charisma ?? null,
      death: null,
      hurt: 0,
      holder: null,
      orderSpeed: null,
      held: false,
      sequences: init.sequences,
      radius: init.radius ?? UNIT_RADIUS,
      height: init.height ?? UNIT_HEIGHT,
      behaviour: init.behaviour ?? null,
      priority: init.priority ?? 1,
      x,
      y,
      z,
      angle: init.angle,
      heading: init.angle,
      prevX: x,
      prevY: y,
      prevZ: z,
      sector,
      crouched: false,
      running: false,
      route: null,
      destination: null,
      path: [],
      routeIndex: 0,
      leg: -1,
      grid: null,
      follower: freshFollower(),
      blocked: false,
      stall: { stuck: 0, free: 0 },
      sim: freshWalkerSim(),
      stepDistance: 0,
      sequence: init.vehicle?.sequence ?? SEQ.idle,
      frame: 0,
      distancePos: 0,
      timePos: 0,
      transition: null,
      ambient: null,
      turnTo: null,
      goto: freshGotoMotor(x, y),
      // The game seeds it with the character's name (FUN_00520230 → FUN_005c08f0).
      footprints: (init.leavesFootprints ?? true) ? createFootprintWalker(name) : null,
      vision: init.vision ? createVision(init.vision) : null,
      watch: init.watch ? createWatch(init.watch, name) : null,
      lookout: init.lookout ? createLookout() : null,
      vehicle: init.vehicle ? createVehicle(init.vehicle) : null,
      kit: init.kit ? createKit(init.kit) : null,
      arbiter: init.kit ? new MotorArbiter() : null,
      claims: new Map(),
      verb: null,
      seen: false,
      camouflaged: false,
      unlisted: false,
      diving: false,
      pose: null,
      sound: null,
      decoys: null,
      items: null,
      masks: init.kit ? riderMasks(init) : { pick: 0, use: 0 },
      barrel: null,
      grapple: null,
      use: null,
      climb: null,
      bombs: null,
      trap: null,
      wake: init.wake ? this.makeWake(init.wake) : null,
      side: init.side ?? (init.kit ? 2 : 1),
      alert: 0,
      brain: init.brain ? createBrain(init.brain, new SmokeClock(this.brains)) : null,
      gun: init.gun
        ? createGun(init.gun, footprintSeed(name), {
            draw: Math.trunc(Math.abs(init.sequences[GUN_SEQ.draw]?.duration ?? 0)),
            fire: Math.trunc(Math.abs(init.sequences[GUN_SEQ.fire]?.duration ?? 0)),
          })
        : null,
      gunner: init.gunner
        ? createGunner(init.gunner.nest, init.gunner.range, init.gunner.charisma)
        : null,
      sight: null,
      patrolSpeed: null,
      trail: init.leavesTrail ? createTrailWalker({ x, y, z, angle: init.angle }) : null,
      aboard: null,
      rider: init.rider ? { skills: init.rider.skills } : null,
      house: null,
      turret: init.turret ? createTurret(init.turret, init.angle) : null,
      crew: init.crew ? createCrew(init.crew.charisma) : null,
      gunSound: null,
    }
  }

  /** What the MIS gives each of the commando's actions to handle, once the objects are there. */
  private bindActions(u: Unit, init: UnitInit): void {
    if (!u.kit) return
    this.bindDecoys(u, init)
    this.bindItem(u, init)
    this.bindBarrel(u)
    this.bindGrapple(u)
    this.bindBombs(u, init)
    this.bindTrap(u, init)
    this.bindClimb(u, init)
  }

  private makeWake(params: WakeParams): WakeState {
    const wake = createWake(params, this.particlesMade)
    this.particlesMade += wake.count
    return wake
  }

  /**
   * Where the wake comes out (FUN_005225a0): the unit's place in whole map pixels, only on deep
   * water (`*bicho+0xe4` = 3). The game also asks that it is in no habitáculo (`bicho+0x138`):
   * nobody boards one here. Null: the emitter stays where it was.
   */
  private wakeEmitter(u: Unit): readonly [number, number] | null {
    if (!this.project || this.mesh.sectors[u.sector]?.typeId !== DEEP_WATER) return null
    const [x, y] = this.project(u.x, u.y, u.z)
    return [Math.trunc(x), Math.trunc(y)]
  }

  /** The unit's claim on the motor for its action `name` (always the same object). */
  private claimOf(u: Unit, name: string, priority: number): MotorClaim {
    let claim = u.claims.get(name)
    if (!claim) {
      claim = { name, priority }
      u.claims.set(name, claim)
    }
    return claim
  }

  /** The commando's `auGoto`: what a player's walking order runs with. */
  private gotoClaim(u: Unit): MotorClaim {
    return this.claimOf(u, 'auGoto', u.kit?.charisma.AUGOTO ?? CHARISMA.player)
  }

  /** The claim a verb's action makes on the motor: its action's `.CARISMA`. */
  private verbClaim(u: Unit, verb: VerbId): MotorClaim {
    return this.claimOf(
      u,
      verbDef(verb).action ?? verb,
      verbPriority(u.kit!, verb, CHARISMA.player),
    )
  }

  /** The commando says a line (FUN_0055f9a0): the engine takes it with `takeSaid`. */
  private say(u: Unit, line: Said['line']): void {
    this.said.push({ unit: u.id, line })
  }

  /**
   * A commando's verb, as the interface runs it: only one the stack shows (`verbShown`: while an
   * exclusive verb runs, only that one), then its action asks for the motor with its `.CARISMA`
   * and starts (FUN_005de2b0), and it is the running verb (`Kit.running`) until it ends. The
   * running verb touched again is cancelled (the game's methods 10 and 13): the commando gets up
   * from its hiding place or out of the water.
   *
   * The posture gets down or up; camouflage and the diving suit run their own state, and stop a
   * walk, as a new action of the game cancels the walking one; the decoy's verbs drop it or
   * switch it (AuManejaSegnuelo); the hand on a decoy goes and picks it up (ClassAUCoger); any
   * other verb is a stub, which ends in this same tick (`settle`). Another verb while one runs
   * cancels that one first (FUN_005de2b0, state 5). ASSUMPTION: an order that cannot have the motor
   * (a higher action has it) is dropped, not kept for later.
   */
  private startVerb(u: Unit, verb: VerbId, target: VerbTarget | null): void {
    const { kit, arbiter } = u
    if (!kit || !arbiter || !verbShown(kit, verb)) return
    // An action the hand started, outside the interface, that cannot be cancelled: the new verb
    // is dropped, as when it runs from the interface.
    if (u.verb && u.verb.phase !== 'end' && !this.cancellable(u, u.verb)) return
    if (kit.running !== null && u.verb && u.verb.phase !== 'end') {
      // The weapon out: a tap on the map is its target (its method 4 takes MSGA_ACTUASOBRE*).
      if (kit.running === verb && isGunVerb(verb) && target) {
        this.aimGun(u, u.verb, target)
        return
      }
      // The running verb touched again is undone; a verb with a target is aimed anew (OURS: on a
      // touch screen it is armed first, so the touch is not on the stack).
      const again = kit.running === verb && verbDef(verb).use !== 'target'
      if (!this.cancelVerb(u) || again) return
    }
    // The verb's action takes the commando's place (FUN_00560100): the barrel carried is put
    // down first, and if it cannot be, the verb is dropped (OURS, decided: the game starts it
    // anyway and leaves the barrel in the container); auUsar on its way stops.
    if (!this.takeOver(u)) return
    const claim = this.verbClaim(u, verb)
    if (!arbiter.claim(claim)) {
      arbiter.release(claim)
      return
    }
    // The hand does something on an object, or on a body.
    const body = verb === 'MANO' && !target?.object && this.lyingBody(target?.unit ?? null, u)
    const action = startVerbAction(verb, target, this.tick, !!body)
    u.verb = action
    if (verbDef(verb).slotGroup === 'posture') this.setCrouched(u, verb === 'AGACHARSE')
    else if (verb === 'CAMUFLARSE') this.startCamouflage(u, action)
    else if (verb === 'TRAJEBUZO' && u.aboard) this.startExit(u, u.aboard)
    else if (verb === 'TRAJEBUZO') this.startDive(u, action)
    else if (isExitVerb(verb) && u.aboard) this.startExit(u, u.aboard)
    else if (verb === 'SEGNUELO' || verb === 'ACTSENUELOOFF' || verb === 'ACTSENUELOON')
      this.startDecoy(u, action, DECOY_SUBCOMMAND[verb])
    else if (verb === 'MANO' && !action.stub) this.startHand(u, action)
    else if (verb === u.items?.verb) this.startItem(u, action)
    else if (verb === 'BOMBATIEMPO') this.startBomb(u, action)
    else if (verb === 'CEPO') this.startTrap(u, action)
    else if (verb === 'CUCHILLO') this.startKnife(u, action)
    else if (isGunVerb(verb)) this.startGun(u, action, target)
    if (action.phase === 'end') arbiter.release(claim)
    else kit.running = verb
    // The knife on no soldier: the tap is a point to walk to (OURS).
    if (verb === 'CUCHILLO' && action.phase === 'end' && target)
      this.walkOrder(u, target.x, target.y)
  }

  /**
   * After the unit's tick: the posture's slot follows the posture once the transition is over
   * (AGACHARSE ↔ LEVANTARSE); the walking order lets go of the motor when it ends; the verb under
   * way takes its step and, once over, lets go too.
   */
  private settle(u: Unit): void {
    if (u.kit && !u.transition) setPosture(u.kit, u.crouched)
    if (!u.arbiter) return
    if (u.path.length === 0) u.arbiter.release(this.gotoClaim(u))
    // The actions started by another one this tick (the hand's or auUsar's MSG_ACTUASOBRE) take
    // their first step on the next: AuCogeBarril and AuGarfio first, then auUsar, then the verb.
    if (u.barrel && u.barrel.state !== BARREL.idle) this.stepBarrel(u, u.barrel)
    if (u.grapple && u.grapple.state !== GRAPPLE.idle) this.stepGrapple(u, u.grapple)
    if (u.use && this.stepUse(u, u.use)) {
      u.use = null
      u.arbiter.release(this.useClaim(u))
    }
    if (u.climb && u.climb.state !== 0) this.stepClimbing(u, u.climb)
    const action = u.verb
    if (action && action.phase !== 'end') {
      let over = false
      if (action.verb === 'CAMUFLARSE') over = this.stepCamouflage(u, action)
      else if (isDecoyVerb(action.verb)) over = this.stepDecoy(u, action)
      else if (action.verb === 'MANO' && !action.stub) over = this.stepHand(u, action)
      else if (action.verb === u.items?.verb) over = this.stepItem(u, action)
      else if (action.verb === 'BOMBATIEMPO') over = this.stepBomb(u, action)
      else if (action.verb === 'CEPO') over = this.stepTrap(u, action)
      else if (action.verb === 'CUCHILLO') over = this.stepKnife(u, action)
      else if (isGunVerb(action.verb)) over = this.stepGun(u, action)
      else if (isExitVerb(action.verb) || (action.verb === 'TRAJEBUZO' && u.aboard))
        over = this.stepExit(u, action)
      else if (action.verb === 'TRAJEBUZO') over = this.stepDive(u, action)
      else over = stepVerbAction(action, u.transition !== null)
      if (over) u.arbiter.release(this.verbClaim(u, action.verb))
    }
    // The interface's tick (FUN_005e14b0): the running verb's action is over, so is its turn.
    if (u.kit && (!u.verb || u.verb.phase === 'end')) u.kit.running = null
    this.askActions(u)
  }

  /**
   * The interface asks each live verb's action whether it can run now (method 17, FUN_005def30):
   * the diving suit's, AuManejaBomba's and AuManejaCepo's. The others' are not modelled and stay
   * allowed.
   */
  private askActions(u: Unit): void {
    if (!u.kit) return
    this.askDive(u, u.kit)
    this.askBombs(u, u.kit)
    this.askTrap(u, u.kit)
  }

  /** The diving suit's method 17 (FUN_00422880): whether it could dive here (`canDive`). */
  private askDive(u: Unit, kit: Kit): void {
    if (slotOf(kit, 'TRAJEBUZO'))
      setAllowed(kit, 'TRAJEBUZO', u.aboard ? this.canDiveOut(u.aboard) : this.canDive(u))
  }

  /**
   * FUN_004226f0: every sector the body stands on (MSGO_MOTOR_GETSECTORESPISADOS) is shallow
   * water. It is the condition to dive and, while diving, to come out.
   */
  private canDive(u: Unit): boolean {
    const under = sectorsUnder(this.mesh, u.x, u.y, u.radius)
    return under.length > 0 && under.every((i) => this.mesh.sectors[i]!.typeId === SHALLOW_WATER)
  }

  /**
   * The running verb's action is cancelled (methods 10 and 13). Camouflage stops, and the commando
   * is back on its feet at once; diving ends; AuManejaSegnuelo only goes back to its state 0
   * (method 13, FUN_00430a90: a decoy placed and not shown yet stays so); the hand stops walking;
   * the knife stops and puts its animation away (FUN_0041f080), before it strikes with no blow.
   * ClassAUManejaItem refuses (its method 10, FUN_0042d860, answers 0): returns false. The posture
   * and the stubs are left alone.
   */
  private cancelVerb(u: Unit): boolean {
    const action = u.verb
    if (!action || action.phase === 'end') return true
    if (!this.cancellable(u, action)) return false
    if (action.verb === 'CAMUFLARSE') {
      // Method 10 (FUN_00423090) says NM; method 13 (FUN_00423010) says it again if it was
      // hidden, but only one line sounds at a time.
      this.say(u, 'NM')
      u.camouflaged = false
      u.unlisted = false
      u.pose = null
      action.state = 0
    } else if (isExitVerb(action.verb) || (action.verb === 'TRAJEBUZO' && u.aboard)) {
      // Getting out, given up: it stays in (the vehicle stays stopped).
    } else if (action.verb === 'TRAJEBUZO') this.surface(u)
    else if (isDecoyVerb(action.verb)) action.state = 0
    else if (action.verb === 'MANO' && !action.stub) this.endOrder(u)
    else if (action.verb === 'CEPO') this.resetTrap(u, action)
    else if (action.verb === 'CUCHILLO') {
      this.endOrder(u)
      this.endKnife(u, action)
    } else if (isGunVerb(action.verb)) this.putGunAway(u, action)
    else return true
    endVerbAction(action)
    u.arbiter?.release(this.verbClaim(u, action.verb))
    return true
  }

  /**
   * Method 10 of the action under way: whether it lets itself be cancelled. ClassAUManejaItem's
   * (FUN_0042d860) and AuManejaBomba's (FUN_0042e660) answer 0, never; AuManejaCepo's
   * (FUN_0042ffb0), not in its state 5 (the trap put down, the commando turning to it). The
   * others do.
   */
  private cancellable(u: Unit, action: VerbAction): boolean {
    if (action.verb === u.items?.verb || action.verb === 'BOMBATIEMPO') return false
    return !(action.verb === 'CEPO' && action.state === 5)
  }

  /**
   * ClassAUCamuflarse's start (method 12, FUN_004231d0): only on snow or sand (the sector under
   * it, `bicho+0xe4`, of type 2) and while nobody sees it (`seen`); otherwise it says IM and does
   * nothing. It says NM and goes to state 1. The walk it was on stops (the new action of the game
   * cancels the walking one).
   */
  private startCamouflage(u: Unit, action: VerbAction): void {
    const sector = this.mesh.sectors[u.sector]
    if (sector?.typeId !== SNOW_OR_SAND || u.seen) {
      this.say(u, 'IM')
      endVerbAction(action, 'IM')
      return
    }
    this.say(u, 'NM')
    this.endOrder(u)
    u.arbiter?.release(this.gotoClaim(u))
    action.state = 1
  }

  /**
   * One tick of ClassAUCamuflarse (method 3, FUN_004234c0), by its state:
   * - 1: asks for the CAMUFLARSE animation at speed 1 (FUN_0055fde0), which lasts
   *   `trunc(b / speed)` ticks, 60 in COMANDO.ANM (FUN_0055a700); then 7.
   * - 7: one tick more; once they are as many as the animation's, 4. Seen meanwhile, it says IM
   *   and gives up (states 6 and 0; here in the same tick).
   * - 4: hidden: the animation stops on its frame (speed 0, `+0x3dc`), the bicho leaves two of
   *   the world's lists (FUN_006199d0, FUN_00619940) and `bicho+0x21c` = 1; then 5.
   * - 5: it stays so until another action cancels it (`cancelVerb`).
   *
   * Returns whether it gave up.
   */
  private stepCamouflage(u: Unit, action: VerbAction): boolean {
    const seq = u.sequences[SEQ.camouflage]
    switch (action.state) {
      case 1:
        u.pose = seq ? { name: SEQ.camouflage, speed: 1 } : null
        action.ticks = 0
        action.state = 7
        break
      case 7:
        if (u.seen) {
          this.say(u, 'IM')
          u.pose = null
          action.state = 0
          endVerbAction(action, 'IM')
          return true
        }
        action.ticks++
        if (action.ticks >= Math.trunc(Math.abs(seq?.duration ?? 0))) action.state = 4
        break
      case 4:
        if (u.pose) u.pose.speed = 0
        u.camouflaged = true
        u.unlisted = true
        action.state = 5
        action.phase = 'hold'
        break
    }
    return false
  }

  /**
   * ClassAuBucear's start (method 12, FUN_00422b10): only where every sector the body stands on is
   * shallow water (FUN_004226f0, MSGO_MOTOR_GETSECTORESPISADOS); otherwise nothing happens, and it
   * says nothing. Then MSGO_MOTOR_SETBUCEAR: the motor and its simulator dive (`motor+0x98`,
   * `sim+0xd8`). It asks for BUCEAR (looping, speed 1), says NM and stays diving. It is an "ir a"
   * action of its own: the taps on the map while it dives walk with it (its method 4 takes
   * MSGA_ACTUASOBREPUNTO), so they do not end it.
   */
  private startDive(u: Unit, action: VerbAction): void {
    if (!this.canDive(u)) {
      endVerbAction(action, 'IM')
      return
    }
    this.endOrder(u)
    u.arbiter?.release(this.gotoClaim(u))
    u.diving = true
    u.running = false
    this.stepDive(u, action)
    u.pose = u.sequences[SEQ.dive] ? { name: SEQ.dive, speed: 1 } : null
    // Its sound at +0x17c starts on the diver (FUN_005d7300, FUN_005d8570(1)).
    u.sound = DIVE_SOUND
    this.say(u, 'NM')
    action.phase = 'hold'
  }

  /**
   * ClassAuBucear, on starting (FUN_00422b10) and in every tick while it dives (method 3,
   * FUN_00422e30 → FUN_00422840, while it has not done it yet, `+0x168`): if nobody saw the
   * commando in the last tick (`bicho+0x230`, `seen`) and it is in the world's list, it leaves it
   * (`unlisted`): no soldier sees it any more, however near, until it comes out of the water.
   */
  private stepDive(u: Unit, action: VerbAction): boolean {
    if (u.diving && !u.seen && !u.unlisted) u.unlisted = true
    return action.object !== null && this.diveContact(u, action, action.object)
  }

  /**
   * AuBucear's MSGA_ACTUASOBREELEMENTO (FUN_004222a0) on an element with ACZODIAC's bit: it keeps
   * it (`+0x19c`, with `+0x16c` = 1; `action.object`) and goes to where it is, diving (method 23,
   * FUN_0041e960, which says MV, not on a double tap; a tap is never one here). A tap on the map
   * forgets it (`apply`).
   */
  private startDiveTo(u: Unit, action: VerbAction, o: WorldObject): void {
    action.object = o.id
    this.say(u, 'MV')
    this.walkTo(u, o.x, o.y, false)
  }

  /**
   * The diver going to its raft (`+0x16c`), each tick (method 3, FUN_00422e30): once it touches
   * one with ACZODIAC's bit (MSGA_COLISION_DINAMICA sets `+0x170` bit 1), it forgets it, comes out
   * of the water by force (FUN_004221a0(1): MSGO_MOTOR_SETBUCEAR with 0x80), cancels itself
   * (method 13: NM) and sends MSG_ACTUASOBRE to it: acZodiac only marks it (`+0x38`), acPilotaje
   * answers MSG_SOY_UN_VEHICULO, which the commando (FUN_00560bf0) turns into
   * MSGA_ENTRAR_HABITACULO, and its acUsaHab (FUN_0053a4c0) gets it into a seat at once
   * (FUN_005393c0, FUN_00538530: `board`), from where it is, not from the shore. OURS: the
   * contact is the cylinders' (`touching`, the raft's body that of its SimBalsa, `+0xc0`); and, if
   * the raft cannot be got into any more (full, punctured), it stays diving where it is instead of
   * coming out (on deep water too) with nowhere to go. Returns whether the dive is over.
   */
  private diveContact(u: Unit, action: VerbAction, id: string): boolean {
    const o = this.object(id)
    if (!o?.craft || !lying(o) || (o.masks.use & DIVE_OUT_USE) === 0) {
      action.object = null
      return false
    }
    const c = o.craft
    if (!this.touching(u, { x: o.x, y: o.y, z: o.z, radius: c.vehicle.radius, height: o.height }))
      return false
    action.object = null
    if (!this.canBoard(u, o, c)) {
      this.endOrder(u)
      return false
    }
    this.surface(u)
    endVerbAction(action)
    this.board(u, o, c)
    return true
  }

  /**
   * Out of the water (ClassAuBucear method 10, MSGO_MOTOR_SETBUCEAR 0, and method 13,
   * FUN_00422d50, which puts it back in the world's list if it is not in it): the walk under way
   * stops, the animation and the sound go and it says NM. Only
   * reached where the suit shows, in shallow water (`canDive`). The game's simulator would refuse
   * while the body overlaps an obstacle (FUN_00461440): not modelled.
   */
  private surface(u: Unit): void {
    this.endOrder(u)
    u.diving = false
    u.unlisted = false
    u.pose = null
    u.sound = null
    this.say(u, 'NM')
  }

  /** AuManejaSegnuelo's entries: the decoys of its `.OBJETOS` (FUN_00431630 binds them). */
  private bindDecoys(u: Unit, init: UnitInit): void {
    if (u.kit?.charisma.AUMANEJASEGNUELO === undefined) return
    const tokens = (init.kit?.handles ?? []).filter((t) => this.object(t)?.kind === 'decoy')
    if (tokens.length > 0) u.decoys = { tokens, lit: false, drops: 0 }
  }

  /** The decoys of its AuManejaSegnuelo, in the order of its `.OBJETOS`. */
  private decoysOf(u: Unit): WorldObject[] {
    return (u.decoys?.tokens ?? []).flatMap((t) => this.object(t) ?? [])
  }

  /**
   * AuManejaSegnuelo's start (method 12, FUN_00431c40) with the verb's subcommand:
   * - ACTIVA or DESACTIVA: the switch (FUN_00430ff0), and the action is over;
   * - otherwise it picks up one of its decoys within reach of the hand (FUN_00431270) or, with
   *   none, drops one it carries (FUN_00431bb0). With nothing to do it is over, and says nothing.
   */
  private startDecoy(
    u: Unit,
    action: VerbAction,
    subcommand: (typeof DECOY_SUBCOMMAND)[keyof typeof DECOY_SUBCOMMAND],
  ): void {
    if (subcommand === 'ACTIVA' || subcommand === 'DESACTIVA') {
      this.switchDecoy(u, subcommand === 'ACTIVA')
      endVerbAction(action)
      return
    }
    if (this.takeDecoy(u, action) || this.dropDecoy(u, action)) return
    endVerbAction(action)
  }

  /**
   * FUN_00430ff0: the decoy dropped first of the ones on the map (the lowest `dropped` above 0).
   * The switch flips (`+0x44`), the decoy gets MSG_SEGNUELO_ONOFF (FUN_005289d0: on, into the
   * world's list and its sound on; or off), the slot shows the other verb (ACTIVA: ON shown, OFF
   * hidden; DESACTIVA: the opposite) and the commando says NM. Without one, nothing.
   */
  private switchDecoy(u: Unit, on: boolean): void {
    const handler = u.decoys
    if (!handler || !u.kit) return
    let first: WorldObject | null = null
    for (const o of this.decoysOf(u))
      if (o.dropped > 0 && (!first || o.dropped < first.dropped)) first = o
    if (!first) return
    handler.lit = !handler.lit
    first.on = !first.on
    setAvailable(u.kit, 'ACTSENUELOON', on)
    setAvailable(u.kit, 'ACTSENUELOOFF', !on)
    this.say(u, 'NM')
  }

  /**
   * FUN_00431270 (also its answer to MSG_SOY_UN_SEGNUELO, from the hand): the first of its decoys
   * on the map within reach (FUN_0055aca0). The commando turns to it (MSGO_MOTOR_SETANG), says NM
   * and goes to state 2, which takes it next tick. Returns whether there was one.
   */
  private takeDecoy(u: Unit, action: VerbAction): boolean {
    const o = this.decoysOf(u).find((d) => d.holder === null && inReach(u, d))
    if (!o) return false
    this.endOrder(u)
    action.object = o.id
    u.turnTo = this.angleTo(u, o.x, o.y)
    this.say(u, 'NM')
    action.state = 2
    return true
  }

  /**
   * FUN_00431bb0: the first decoy it carries that can be put down (FUN_00431430: from straight
   * ahead, every 22.5° clockwise, the first place where it fits). The commando turns to it
   * (MSGO_MOTOR_SETANG; the angle kept in `+0x48`) and its walk stops; the decoy takes the next
   * drop number (`+0x34`); the commando says NM and the action waits in state 4 to face it.
   * Returns whether it dropped one.
   */
  private dropDecoy(u: Unit, action: VerbAction): boolean {
    const handler = u.decoys
    if (!handler) return false
    for (const o of this.decoysOf(u)) {
      if (o.holder !== u.id) continue
      for (const turn of DROP_ANGLES) {
        const angle = this.placeAhead(u, o, turn)
        if (angle === null) continue
        this.endOrder(u)
        u.turnTo = angle
        action.angle = angle
        handler.drops++
        o.dropped = handler.drops
        action.object = o.id
        this.say(u, 'NM')
        action.state = 4
        return true
      }
    }
    return false
  }

  /**
   * FUN_00559ed0: the object, in `u`'s container, put down `turn` degrees from its facing, if it
   * fits there (`fitsAt`). It leaves the container (MSGA_SALIDADECONTENEDOR, `leaveContainer`)
   * hidden (FUN_00559340(0)): the action that put it down shows it when it is done. Returns the
   * angle it went to, or null.
   */
  private placeAhead(u: Unit, o: WorldObject, turn: number): number | null {
    const angle = (((u.angle + turn) % 360) + 360) % 360
    const place = this.fitsAt(u, o, angle, solidWhenPut(o), onWater(o))
    if (!place) return null
    this.putAt(o, place)
    o.shown = false
    return angle
  }

  /** The object out of its container, standing at `place` (MSGA_SALIDADECONTENEDOR). */
  private putAt(o: WorldObject, place: { point: [number, number, number]; sector: number }): void {
    const [x, y, z] = place.point
    o.x = o.prevX = x
    o.y = o.prevY = y
    o.z = o.prevZ = z
    o.sector = place.sector
    leaveContainer(o)
  }

  /**
   * FUN_00559ed0's check: where the object would stand, put down by `u` at `angle` (`dropPoint`),
   * if it fits there: a sector it can be on, less than 20 above or below the commando. The decoy
   * needs ground a walker can stand on and its body clear of the walls; the raft (`onWater`) water
   * under its centre, and its body clear of the CHOQ obstacles and the characters
   * (`solidWhenPut`), but not of the shore: thrown from the bank it overlaps it, as MAPA0000 puts
   * it, 41 from where the marine stands. `solid` is FUN_00559ed0's last argument: the raft's
   * action passes 1, the decoy's 0, and the barrel's tries 1 and then 0; AuGarfio's, 0, for a
   * body. `water`: it goes on water (`onWater`). INFERRED: the game asks its physics
   * (FUN_00440d90) and the sector (FUN_006122c0) in ways not read in full.
   */
  private fitsAt(
    u: Unit,
    o: Body,
    angle: number,
    solid: boolean,
    water: boolean,
  ): { point: [number, number, number]; sector: number } | null {
    const [x, y] = dropPoint(u, o, angle)
    const mesh = water ? this.waterMesh() : this.mesh
    const sector = locate(mesh, x, y, u.z)
    const s = mesh.sectors[sector]
    if (!s?.walkable || (water && !s.water)) return null
    const z = sectorZ(s, x, y)
    if (Math.abs(z - u.z) >= 20) return null
    if (!water && wallContact(mesh, x, y, z, o.radius, sector, sector)) return null
    if (solid) {
      if (this.obstacles?.contact(x, y, z, o)) return null
      for (const other of this.units) {
        if (!this.isSolid(other)) continue
        const reach = other.radius + o.radius
        if ((other.x - x) ** 2 + (other.y - y) ** 2 >= reach * reach) continue
        if (other.z <= z + o.height && z < other.z + other.height) return null
      }
    }
    return { point: [x, y, z], sector }
  }

  /**
   * One tick of AuManejaSegnuelo (method 3, FUN_00430e00), by its state:
   * - 2: the decoy goes into the commando's container (FUN_00559d60): carried, not drawn, its
   *   sound off (MSGA_ENTRADAENCONTENEDOR); then 3.
   * - 3: SEGNUELO shows again and the switch's verb hides (OFF, or ON if it was lit); over.
   * - 4: once the commando faces the decoy (within 5° of `+0x48`), 5.
   * - 5: the decoy is drawn (FUN_00559340(1)) and on the map; SEGNUELO hides, ACTSENUELOOFF shows
   *   and the switch is off (`+0x44` = 0); over.
   *
   * Returns whether it is over.
   */
  private stepDecoy(u: Unit, action: VerbAction): boolean {
    const kit = u.kit!
    const handler = u.decoys
    const o = action.object ? this.object(action.object) : undefined
    switch (action.state) {
      case 2:
        if (!o || o.holder !== null) break
        enterContainer(o, u.id)
        o.dropped = 0
        kit.carried.push({ token: o.id, macro: o.macro })
        action.object = null
        action.state = 3
        return false
      case 3:
        setAvailable(kit, 'SEGNUELO', true)
        setAvailable(kit, handler?.lit ? 'ACTSENUELOON' : 'ACTSENUELOOFF', false)
        break
      case 4:
        // The game compares the angles as they are, without wrapping them.
        if (Math.abs(u.angle - action.angle) < 5) action.state = 5
        return false
      case 5:
        if (o) {
          o.shown = true
          kit.carried = kit.carried.filter((c) => c.token !== o.id)
        }
        action.object = null
        setAvailable(kit, 'SEGNUELO', false)
        setAvailable(kit, 'ACTSENUELOOFF', true)
        if (handler) handler.lit = false
        break
    }
    action.state = 0
    endVerbAction(action)
    return true
  }

  /** ClassAUManejaItem: the object of its `.OTOK`, the verb of its `.ITTOK`. */
  private bindItem(u: Unit, init: UnitInit): void {
    const item = init.kit?.item
    const verb = item?.verb.toUpperCase().replace(/^IT_/, '')
    if (u.kit && item && verb && isVerbId(verb) && slotOf(u.kit, verb))
      u.items = { object: item.object, verb, release: item.release }
  }

  /** The objects of its ClassAUManejaItem: the ones whose name starts with its `.OTOK`. */
  private itemsOf(u: Unit): WorldObject[] {
    const handler = u.items
    return handler ? this.objects.filter((o) => namedLike(o, handler.object)) : []
  }

  /** How long its BICHOSOLTAR lasts (`bicho+0x3d0`, the length of the animation it asked for). */
  private releaseTicks(u: Unit): number {
    return Math.trunc(Math.abs(u.sequences[u.items?.release ?? '']?.duration ?? 0))
  }

  /**
   * ClassAUManejaItem's start (method 12, FUN_0042e5c0), the raft's verb: only while it is idle
   * and not aboard anything (FUN_0042dc20; nobody boards yet). Then:
   * - one of its objects on the map within reach of the hand, with nobody on board (FUN_0042e380):
   *   it turns to it (MSGO_MOTOR_SETANG) and goes to state 4, to pick it up;
   * - otherwise one it carries (FUN_00557c40): state 6, with a first try straight ahead
   *   (FUN_0042dc90). Carrying none, it is over.
   */
  private startItem(u: Unit, action: VerbAction): void {
    const near = this.itemsOf(u).find((o) => o.holder === null && inReach(u, o))
    if (near) {
      this.endOrder(u)
      action.object = near.id
      u.turnTo = this.angleTo(u, near.x, near.y)
      action.state = 4
      return
    }
    if (!this.itemsOf(u).some((o) => o.holder === u.id)) {
      endVerbAction(action)
      return
    }
    action.state = 6
    action.ticks = 0
    action.angle = 0
    this.releaseItem(u, action)
  }

  /**
   * FUN_0042dc90: the object it carries, put down `action.angle` degrees from its facing
   * (FUN_00559ed0 with its last argument 1: obstacles and characters count). The commando says
   * NM, plays its BICHOSOLTAR (LANZABARCA) forwards and goes to state 7, to turn to it; the angle
   * becomes the turn left (above 180, less 360). Its walk stops. Returns whether it fitted.
   */
  private releaseItem(u: Unit, action: VerbAction): boolean {
    const o = this.itemsOf(u).find((d) => d.holder === u.id)
    if (!o || this.placeAhead(u, o, action.angle) === null) return false
    const kit = u.kit!
    kit.carried = kit.carried.filter((c) => c.token !== o.id)
    this.endOrder(u)
    this.say(u, 'NM')
    this.requestPose(u, u.items!.release, 1)
    action.state = 7
    action.ticks = 0
    action.object = o.id
    if (action.angle > 180) action.angle -= 360
    return true
  }

  /**
   * One tick of ClassAUManejaItem (method 3, FUN_0042e120), by its state (`+0x24`):
   * - 6: it looks for another place (`+0x94` counts the tries): `+0x98` = facing + 11.25° · k,
   *   then facing − 11.25° · k, for k = 1… (the code adds the facing, and FUN_00559ed0 adds it
   *   again: the angles tried are not the ones around the commando). After 16 tries it says IM
   *   and is over.
   * - 7: the commando turns by what is left of `+0x98`, 45° a tick at most (FUN_00616ef0, the
   *   facing itself), until less than 1° is left; then 3.
   * - 3: once its BICHOSOLTAR has played (`+0x94` up to `bicho+0x3d0`), the object shows
   *   (FUN_00559340(1)) and the verb hides (FUN_0055ef40); over (FUN_0042d880).
   * - 4: it asks the object to be picked up (MSGA_OBJETO_RECOGER) and stops (MSGO_MOTOR_PARAR),
   *   every tick until it says yes: the raft folds first. Then BICHOSOLTAR backwards, the object
   *   into its container (FUN_00559d60), and 5 (FUN_0042dd90).
   * - 5: once BICHOSOLTAR has played, the verb shows (FUN_0055ef20) and it says NM; over
   *   (FUN_0042d900).
   *
   * Over, it is idle again (state 1, method 11) and lets the animation go. Returns whether it is
   * over.
   */
  private stepItem(u: Unit, action: VerbAction): boolean {
    const kit = u.kit!
    const verb = u.items!.verb
    const o = action.object ? this.object(action.object) : undefined
    switch (action.state) {
      case 6: {
        let plus = u.angle
        let minus = u.angle
        for (;;) {
          if (action.ticks++ === 16) {
            this.say(u, 'IM')
            return this.endItem(u, action)
          }
          plus += 11.25
          minus -= 11.25
          action.angle = plus
          if (this.releaseItem(u, action)) return false
          action.angle = minus
          if (this.releaseItem(u, action)) return false
        }
      }
      case 7: {
        if (Math.abs(action.angle) < 1) {
          action.state = 3
          return false
        }
        const step = Math.max(-MAX_TURN_PER_TICK, Math.min(MAX_TURN_PER_TICK, action.angle))
        u.angle = (((u.angle + step) % 360) + 360) % 360
        u.heading = u.angle
        action.angle -= step
        return false
      }
      case 3:
        if (++action.ticks < this.releaseTicks(u)) return false
        if (o) o.shown = true
        setAvailable(kit, verb, false)
        return this.endItem(u, action)
      case 4:
        if (!o || o.holder !== null) return this.endItem(u, action)
        this.endOrder(u)
        if (!askToPickUp(o)) return false
        this.requestPose(u, u.items!.release, -1)
        enterContainer(o, u.id)
        kit.carried.push({ token: o.id, macro: o.macro })
        action.object = null
        action.state = 5
        action.ticks = 0
        return false
      case 5:
        if (++action.ticks < this.releaseTicks(u)) return false
        setAvailable(kit, verb, true)
        this.say(u, 'NM')
        return this.endItem(u, action)
    }
    return this.endItem(u, action)
  }

  /** ClassAUManejaItem back to idle (state 1): its animation request goes. Over. */
  private endItem(u: Unit, action: VerbAction): boolean {
    u.pose = null
    action.state = 1
    endVerbAction(action)
    return true
  }

  /** How long PONEBOMBA lasts (`bicho+0x3d0`): 14 ticks in ARTIFIC.ANM, 0 without it. */
  private placeTicks(u: Unit): number {
    return Math.trunc(Math.abs(u.sequences[SEQ.placeBomb]?.duration ?? 0))
  }

  /**
   * FUN_0042e820 and FUN_004303b0: `o`, in the commando's container, put down in the first of the
   * 16 directions of the decoy where it fits (FUN_00559ed0 with its last argument 0: only the
   * ground and the walls), hidden. The commando turns to it (MSGO_MOTOR_SETANG) and its walk
   * stops; the object's motor gets MSGO_MOTOR_BORRAFISICA, which has nothing to clear here.
   * Returns the angle it went to, or null.
   */
  private putAhead(u: Unit, o: WorldObject): number | null {
    for (const turn of DROP_ANGLES) {
      const angle = this.placeAhead(u, o, turn)
      if (angle === null) continue
      this.endOrder(u)
      u.turnTo = angle
      return angle
    }
    return null
  }

  /**
   * AuManejaBomba's entries: the bombs of its `.OBJETOS`, carried if they start in its container.
   */
  private bindBombs(u: Unit, init: UnitInit): void {
    if (u.kit?.charisma.AUMANEJABOMBA === undefined) return
    const entries = (init.kit?.handles ?? []).flatMap((token) => {
      const o = this.object(token)
      if (o?.kind !== 'bomb') return []
      const activable = init.kit?.activable?.includes(token) ?? false
      return [{ token, activable, carried: o.holder === u.id }]
    })
    if (entries.length > 0) u.bombs = { entries, drops: 0 }
  }

  /** The bombs of its AuManejaBomba, with their entries, in the order of its `.OBJETOS`. */
  private bombsOf(u: Unit): { entry: BombEntry; o: WorldObject }[] {
    return (u.bombs?.entries ?? []).flatMap((entry) => {
      const o = this.object(entry.token)
      return o ? [{ entry, o }] : []
    })
  }

  /**
   * AuManejaBomba's method 17 (FUN_0042f4b0): BOMBATIEMPO and CARTUCHO while one of its entries is
   * carried, ACTIVADOR while one has a drop number and has not exploded.
   */
  private askBombs(u: Unit, kit: Kit): void {
    if (!u.bombs) return
    const entries = u.bombs.entries
    const carried = entries.some((e) => e.carried)
    setAllowed(kit, 'BOMBATIEMPO', carried)
    setAllowed(kit, 'CARTUCHO', carried)
    const armed = entries.some((e) => {
      const o = this.object(e.token)
      return o !== undefined && o.dropped !== 0 && !o.exploded
    })
    setAllowed(kit, 'ACTIVADOR', armed)
  }

  /**
   * AuManejaBomba's start (method 12, FUN_0042fed0) with BOMBATIEMPO's subcommand, SUELTA
   * (FUN_0042f030): the first bomb it carries that fits ahead (`putAhead`). It says NM, the bomb
   * takes the next drop number (`+0x34`) and the action waits in state 4 to face it. With none
   * that fits, it is over and says nothing.
   */
  private startBomb(u: Unit, action: VerbAction): void {
    const handler = u.bombs
    for (const { entry, o } of this.bombsOf(u)) {
      if (!handler || !entry.carried || o.holder !== u.id) continue
      const angle = this.putAhead(u, o)
      if (angle === null) continue
      action.angle = angle
      action.object = o.id
      handler.drops++
      o.dropped = handler.drops
      this.say(u, 'NM')
      action.state = 4
      return
    }
    endVerbAction(action)
  }

  /**
   * FUN_0042ee40 (also AuManejaBomba's answer to MSG_SOY_UNA_BOMBA, from the hand): the first of
   * its bombs not carried that lies within reach of the hand (FUN_0055aca0). It says NM, turns to
   * it (MSGO_MOTOR_SETANG), plays PONEBOMBA backwards (priority 10, once), counter 0, state 2.
   * Returns whether there was one.
   */
  private takeBomb(u: Unit, action: VerbAction): boolean {
    const found = this.bombsOf(u).find(
      ({ entry, o }) => !entry.carried && lying(o) && inReach(u, o),
    )
    if (!found) return false
    const { o } = found
    this.endOrder(u)
    this.say(u, 'NM')
    u.turnTo = this.angleTo(u, o.x, o.y)
    this.requestPose(u, SEQ.placeBomb, -1)
    action.object = o.id
    action.ticks = 0
    action.state = 2
    return true
  }

  /**
   * One tick of AuManejaBomba (method 3, FUN_0042ebe0), by its state (`+0x38`):
   * - 2: the bomb goes into its container (FUN_00559d60: a counting bomb stops); carried, drop
   *   number 0; then 3.
   * - 3: once PONEBOMBA has played (the counter up to `bicho+0x3d0`), over.
   * - 4: once the commando faces the bomb (within 5° of `+0x44`, with no limit of ticks),
   *   PONEBOMBA forwards (priority 6, once), counter 0; then 5.
   * - 5: once PONEBOMBA has played, the bomb shows (FUN_00559340(1)), it is no longer carried and,
   *   a time bomb (`+0x34`), it gets MSG_MANIPULA_BOMBA: it starts counting. Over.
   *
   * Over, it lets the animation go and is in state 0 (method 11). Returns whether it is over.
   */
  private stepBomb(u: Unit, action: VerbAction): boolean {
    const kit = u.kit!
    const found = this.bombsOf(u).find(({ o }) => o.id === action.object)
    switch (action.state) {
      case 2:
        if (found && found.o.holder === null) {
          enterContainer(found.o, u.id)
          found.entry.carried = true
          found.o.dropped = 0
          kit.carried.push({ token: found.o.id, macro: found.o.macro })
        }
        action.state = 3
        return false
      case 3:
        if (++action.ticks < this.placeTicks(u)) return false
        break
      case 4:
        // The game compares the angles as they are, without wrapping them.
        if (Math.abs(u.angle - action.angle) < 5) {
          this.requestPose(u, SEQ.placeBomb, 1)
          action.ticks = 0
          action.state = 5
        }
        return false
      case 5:
        if (++action.ticks < this.placeTicks(u)) return false
        if (found) {
          found.o.shown = true
          found.entry.carried = false
          kit.carried = kit.carried.filter((c) => c.token !== found.o.id)
          if (!found.entry.activable) handleBomb(found.o)
        }
        break
    }
    u.pose = null
    action.object = null
    action.state = 0
    endVerbAction(action)
    return true
  }

  /** Its AuManejaCepo, with the start of its trap's name. */
  private bindTrap(u: Unit, init: UnitInit): void {
    const trap = init.kit?.trap
    if (u.kit?.charisma.AUMANEJACEPO !== undefined && trap) u.trap = { token: trap }
  }

  /** The objects named like its AuManejaCepo's `.TOKENCEPO`. */
  private trapsOf(u: Unit): WorldObject[] {
    const trap = u.trap
    return trap ? this.objects.filter((o) => namedLike(o, trap.token)) : []
  }

  /**
   * AuManejaCepo's method 17 (FUN_004305e0): CEPO while its container holds an object named like
   * its `.TOKENCEPO`.
   */
  private askTrap(u: Unit, kit: Kit): void {
    if (u.trap)
      setAllowed(
        kit,
        'CEPO',
        this.trapsOf(u).some((o) => o.holder === u.id),
      )
  }

  /** AuManejaCepo's start (method 12, FUN_0042ff50) with CEPO's subcommand, SUELTA: state 2. */
  private startTrap(u: Unit, action: VerbAction): void {
    if (!u.trap) {
      endVerbAction(action)
      return
    }
    action.state = 2
  }

  /**
   * MSG_SOY_UN_CEPO reaches the commando (the trap's answer to the hand): AuManejaCepo's method 4
   * (FUN_004306e0) says NM and picks it up (FUN_00430200), as the commando's action. With a trap
   * already under way (`+0x54`) or out of reach (FUN_0055aca0), nothing (state 0). Otherwise it
   * turns to it (MSGO_MOTOR_SETANG), plays PONEBOMBA backwards (priority 10), counter 0, state 3.
   */
  private takeTrap(u: Unit, o: WorldObject): void {
    if (!u.trap) return
    this.say(u, 'NM')
    const busy = u.verb?.verb === 'CEPO' && u.verb.phase !== 'end' && u.verb.object !== null
    if (busy || !lying(o) || !inReach(u, o)) return
    const action = startVerbAction('CEPO', null, this.tick)
    this.endOrder(u)
    u.turnTo = this.angleTo(u, o.x, o.y)
    this.requestPose(u, SEQ.placeBomb, -1)
    action.object = o.id
    action.ticks = 0
    action.state = 3
    this.becomeAction(u, action)
  }

  /**
   * One tick of AuManejaCepo (method 3, FUN_00430830), by its state (`+0x28`):
   * - 2: the trap in its container (FUN_00557c40, by the start of its name), put down ahead
   *   (`putAhead`): it says NM; 5, counter 4. With none, or nowhere to put it, it cancels itself
   *   (method 13) and says nothing.
   * - 5: once the commando faces it (within 5° of `+0x50`), or once the counter is down to 0 (4
   *   ticks at most), PONEBOMBA forwards (priority 6), counter 0; then 6.
   * - 6: once PONEBOMBA has played, the trap shows (FUN_00559340(1)). Over.
   * - 3: the trap goes into its container (FUN_00559d60); then 4.
   * - 4: once PONEBOMBA has played, over.
   *
   * Returns whether it is over.
   */
  private stepTrap(u: Unit, action: VerbAction): boolean {
    const kit = u.kit!
    const o = action.object ? this.object(action.object) : undefined
    switch (action.state) {
      case 2: {
        const carried = this.trapsOf(u).find((t) => t.holder === u.id)
        const angle = carried ? this.putAhead(u, carried) : null
        if (!carried || angle === null) break
        this.say(u, 'NM')
        action.object = carried.id
        action.angle = angle
        action.ticks = 4
        action.state = 5
        return false
      }
      case 5:
        if (Math.abs(u.angle - action.angle) < 5 || --action.ticks <= 0) {
          this.requestPose(u, SEQ.placeBomb, 1)
          action.ticks = 0
          action.state = 6
        }
        return false
      case 6:
        if (++action.ticks < this.placeTicks(u)) return false
        if (o) {
          o.shown = true
          kit.carried = kit.carried.filter((c) => c.token !== o.id)
        }
        break
      case 3:
        if (o && o.holder === null) {
          enterContainer(o, u.id)
          kit.carried.push({ token: o.id, macro: o.macro })
        }
        action.state = 4
        return false
      case 4:
        if (++action.ticks < this.placeTicks(u)) return false
        break
    }
    this.resetTrap(u, action)
    endVerbAction(action)
    return true
  }

  /** AuManejaCepo's method 13 (FUN_0042ff80): the animation goes, no trap under way, state 0. */
  private resetTrap(u: Unit, action: VerbAction): void {
    u.pose = null
    action.object = null
    action.state = 0
  }

  /**
   * Whether the character is in the physics' list (`[0x7b72f0]+0x218`, `CHOC` in `.LISTAS`, bit 2
   * of `bicho+0x38`; FUN_00619830 puts it in, FUN_00619940 takes it out), the one the contacts'
   * pass goes through: on the map (`isSolid`: not a body, ClassAcMuerte takes it out once it is one;
   * not in a vehicle, FUN_005375c0; INFERRED, not in a house) and not camouflaged
   * (ClassAUCamuflarse takes it out, FUN_004234c0). The dying, still falling, are in it.
   */
  private inPhysics(u: Unit): boolean {
    return this.isSolid(u) && !u.camouflaged
  }

  /**
   * MSGA_COLISION_DINAMICA on what is being destroyed (`burnsOnContact`), from the contacts' pass
   * of the physics, like the trap's (`touchOthers`): every character in the physics' list that
   * touches it (`bodyTouches`) gets its fire, every tick it touches it, the commandos too
   * (FUN_005004c0 does not look at who it is). Only an element in that list can be touched: of the
   * MIS, one with `CHOC` in its `.LISTAS` (missionRuins); the trees and houses of the VOL never
   * are. No element of the game's data gives `.QUEMA`, so in the two missions it does nothing.
   */
  private burnOnContact(): void {
    for (const d of this.destructibles) {
      const power = burnsOnContact(d)
      if (power === 0) continue
      for (const u of this.units) {
        if (!this.inPhysics(u)) continue
        if (bodyTouches(u, d)) this.impact(u, { type: FIRE_IMPACT_TYPE, power, from: d.id })
      }
    }
  }

  /**
   * A bomb (FUN_004e5480) or a barrel (FUN_004e42f0) has exploded: XPLO sounds at its place, it
   * leaves a hole (GRANDE; NADA on water, types 1 and 3, a barrel also on no sector, a bomb with
   * `.SINSOCAVON`), and its explosion goes off (`explode`); the bomb shakes the screen
   * (FUN_0062e540(10, 1.0)). The volume it is drawn with is `explosionSort`'s.
   */
  private blowUp(o: WorldObject): void {
    // Only the bomb shakes the screen (FUN_004e5480; the barrel's FUN_004e42f0 does not).
    if (o.kind === 'bomb') this.shake = startShake(BOMB_SHAKE.ticks, BOMB_SHAKE.amplitude)
    this.sounds.push({ ...EXPLOSION_SOUND, at: [o.x, o.y] })
    const type = this.mesh.sectors[o.sector]?.typeId
    const water = type === SHALLOW_WATER || type === DEEP_WATER
    const none = o.kind === 'barrel' && o.sector < 0
    this.craters.push({
      id: `${o.id}:crater`,
      x: o.x,
      y: o.y,
      z: o.z,
      sequence: o.crater && !water && !none ? CRATER.big : CRATER.none,
    })
    this.explode({ x: o.x, y: o.y, z: o.z, sector: o.sector, ...o.blast, from: o.id })
  }

  /**
   * An explosion (FUN_00575670 → FUN_005754e0), from a bomb, a barrel or a house or tree being
   * destroyed:
   * - with a radius, every element of the physics' grid around it but its maker that it reaches
   *   (`blastReachesBody`, FUN_005750a0: its top less than 1 away, or the line) gets MSGA_IMPACTO
   *   of its type and power: a character with acMuerte (`impact`: it dies or is hurt, commandos
   *   too), a bomb (`impactBomb`: it explodes on its next tick), a barrel (`impactBarrel`, if the
   *   type explodes it), a vehicle that blows up (`hitVehicle`), the raft (`impactRaft`, which
   *   shares it out among those on board). Around it is `blastAround` (FUN_0043f300): by each
   *   one's volume, a cylinder of its radius and height. The grid only holds the physics' list
   *   (`inPhysics`): nobody in a vehicle, camouflaged, in a house, carried or a body.
   * - every house and tree (the explosion detectors, FUN_00598140) whose volume it touches
   *   (`blastTouches`) and reaches (`blastReachesVolume`) gets it too (`hitRuin`).
   * The push after it (FUN_005752c0) and the noise (the world's `+0x147c`) are left out.
   */
  private explode(blast: Blast): void {
    const around = (b: Body) => blastAround(blast, b)
    const hit = { type: blast.type, power: blast.power, from: blast.from }
    if (blast.radius > 0) {
      for (const u of this.units) {
        if (u.id === blast.from || !this.inPhysics(u) || !around(u)) continue
        if (blastReachesBody(this.mesh, blast, u)) this.impact(u, hit)
      }
      for (const other of this.objects) {
        if (other.id === blast.from || other.holder !== null || other.removed) continue
        const raft = other.kind === 'raft'
        const nest = other.kind === 'nest'
        if (other.kind !== 'bomb' && other.kind !== 'barrel' && !other.wreck && !raft && !nest)
          continue
        if (raft && !lying(other)) continue
        if (other.exploded || !blastAround(blast, { ...other, polygon: this.hullOf(other) }))
          continue
        if (!blastReachesBody(this.mesh, blast, other)) continue
        if (raft) this.impactRaft(other, hit)
        else if (nest) this.impactNest(other, hit)
        else if (other.wreck) this.hitVehicle(other, blast.type, blast.from)
        else if (other.kind === 'bomb') impactBomb(other)
        else impactBarrel(other, blast.type)
      }
    }
    for (const d of this.destructibles)
      if (blastTouches(blast, d) && blastReachesVolume(this.mesh, blast, d))
        this.hitRuin(d, blast.type, blast.from)
  }

  /**
   * MSGA_IMPACTO on a house or a tree (`hitDestructible`); the other part of a house passes it on
   * to the one it names (AcTransmiteImpacto `.CEREBRO`).
   */
  private hitRuin(d: Destructible, type: number, from: string | null): void {
    const target = d.forwardTo ? this.destructibles.find((t) => t.id === d.forwardTo) : d
    if (target && hitDestructible(target, type, from)) this.houseFalls(target.id)
  }

  /**
   * One that gives way (FUN_00500750) sends MSGA_EXPLOTA_AHORAEXPLOTO to the ones that asked it
   * to (MSGA_EXPLOTA_AVISAME_AL_EXPLOTAR, up to 5): the acCasaLogica of the houses whose
   * `.TOKENCASA` it is (FUN_004f0c00). Each one (FUN_004f0ce0) sends MSGA_ARGG to its house, whose
   * acCasa kills everyone inside (FUN_004eec60: `HOUSE_FALL_IMPACT`, from themselves) and lets no
   * more soldiers come out of it (`+0x78` = 0); then MSG_DESACTUAR does away with the house's
   * actions (ClassBicho, FUN_0055b380), and it leaves the world's lists. ClassIntendencia's count
   * of it (`mundo+0x1454`, method 3) is not modelled.
   */
  private houseFalls(name: string): void {
    for (const h of this.houses) {
      if (h.falls !== name || this.fallenHouses.has(h.id)) continue
      this.fallenHouses.add(h.id)
      for (const u of this.units)
        if (u.house === h.id) this.impact(u, { ...HOUSE_FALL_IMPACT, from: u.id })
    }
  }

  /** Whether the house is standing: its acCasa is there (`houseFalls`). */
  houseStands(id: string): boolean {
    return this.standingHouse(id) !== null
  }

  /** A house that is standing (`acCasa`), by id; null if there is none or it has fallen. */
  private standingHouse(id: string | null): HouseInit | null {
    if (id === null || this.fallenHouses.has(id)) return null
    return this.houses.find((h) => h.id === id) ?? null
  }

  /**
   * A house or a tree being destroyed, its tick (`stepDestructible`): when it starts, its
   * explosion goes off (ProductorDanoDef `m8`, FUN_00501ad0: with a radius and a type) and its
   * `.SONFIS` sounds (0.75, where its tiles are); its tiles are swapped for its ruins once.
   */
  private stepRuin(d: Destructible): void {
    const events = stepDestructible(d)
    if (events.started) {
      if (d.burst) this.sounds.push({ effect: d.burst, volume: BURST_VOLUME, at: d.soundAt })
      if (d.blast && d.blast.radius > 0)
        this.explode({ x: d.x, y: d.y, z: d.z, sector: d.sector, ...d.blast, from: d.id })
      for (const { at, anim } of d.debris ?? []) {
        const [pieces, seed] = houseDebris(
          this.debrisSeed,
          at,
          anim,
          this.debrisSequences[anim] ?? [],
          HOUSE_DEBRIS.pieces,
          HOUSE_DEBRIS.height,
        )
        this.debrisSeed = seed
        this.throwDebris(d.id, pieces)
      }
    }
    if (events.swapped) this.tileSwaps.push(...d.swaps)
  }

  /** The pieces thrown, each in the sector under it (FUN_00483060). */
  private throwDebris(from: string, pieces: readonly DebrisLaunch[]): void {
    for (const piece of pieces) {
      const [x, y, z] = piece.at
      const id = `${from}:debris:${this.debrisThrown++}`
      let sparks: Sparks | null = null
      if (piece.sparks && this.project) {
        ;[sparks, this.sparksMade] = createSparks(piece.sparks, this.sparksMade)
      }
      this.debris.push(createDebris(id, piece, locate(this.mesh, x, y, z), sparks))
    }
  }

  /** The SEC as the pieces see it: its sectors' outlines, planes, water and edges. */
  private debrisGround(): DebrisGround {
    const sectors = this.mesh.sectors
    return {
      inside: (s, x, y) => {
        const sector = sectors[s]
        if (!sector) return false
        const b = sector.bounds
        return (
          x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && containsPoint(sector.points, x, y)
        )
      },
      locate: (x, y, z) => locate(this.mesh, x, y, z),
      floor: (s, x, y) => sectorZ(sectors[s]!, x, y),
      water: (s) => sectors[s]?.water ?? false,
      edges: (s) => {
        const sector = sectors[s]
        if (!sector) return []
        return sector.points.map((from, i) => ({ from, normal: inwardNormal(sector, i) }))
      },
    }
  }

  /**
   * MSGA_IMPACTO on a vehicle that blows up (`hitWreck`). When it gives way it is out of use
   * (`wrecked`): its motor stops, and its sound. Like a house, it tells the houses that asked
   * (`houseFalls`).
   */
  private hitVehicle(o: WorldObject, type: number, from: string | null): void {
    if (!o.wreck || !hitWreck(o.wreck, type, from)) return
    if (o.craft) parkCraft(o.craft)
    o.sound = null
    this.houseFalls(o.id)
  }

  /**
   * A vehicle blowing up, its tick (`stepWreck`): when it starts, its `.SONFIS` sounds (0.75, at
   * its place) and its explosion goes off; then it shows its wreck once, and its flames come out
   * round its volume, each playing its sequence once (OURS: as an effect, like a muzzle flash; the
   * game makes each one an element, `<name>_LL`, FUN_005020b0). Its fire's loop is its sound.
   */
  private stepWreckOf(o: WorldObject): void {
    const wreck = o.wreck!
    const events = stepWreck(wreck, {
      x: o.x,
      y: o.y,
      z: o.z,
      angle: o.angle,
      height: o.height,
      hull: o.craft?.vehicle.hull ?? [],
      radius: o.radius,
    })
    if (events.started) {
      if (wreck.burst)
        this.sounds.push({ effect: wreck.burst, volume: BURST_VOLUME, at: [o.x, o.y] })
      if (wreck.blast && wreck.blast.radius > 0)
        this.explode({ x: o.x, y: o.y, z: o.z, sector: o.sector, ...wreck.blast, from: o.id })
    }
    if (events.wrecked) {
      if (o.sequences[wreck.wreckSequence]) {
        o.sequence = wreck.wreckSequence
        o.frame = 0
        o.timePos = 0
        o.playback = 1
      }
      const [pieces, seed] = vehicleDebris(
        this.debrisSeed,
        [o.x, o.y, o.z],
        o.anim,
        (sequence) => sequence in o.sequences,
        DEBRIS.pieces,
        DEBRIS.height,
      )
      this.debrisSeed = seed
      this.throwDebris(o.id, pieces)
    }
    const ticks = o.sequences[wreck.flameSequence]?.duration ?? 0
    events.flames.forEach(([x, y, z], i) =>
      this.flashes.push({
        id: `${o.id}:LL:${this.tick}:${i}`,
        anim: wreck.flameAnim,
        sequence: wreck.flameSequence,
        x,
        y,
        z,
        angle: 0,
        tick: this.tick,
        ticks,
        element: true,
      }),
    )
    o.sound = wreck.sound
  }

  /**
   * MSGA_IMPACTO on a character (ClassAcMuerte method 4, FUN_005135c0). Only while it lives (SANO
   * or TOCADO) and if it has acMuerte; a body carried is in a container and gets nothing. By the
   * impact's type:
   * - 1, 9, `0xa`, `0xd`, `0xe` (FUN_00512790): it dies on the spot, whatever the power: energy 0,
   *   `dying`, the point of the impact kept. Nothing sounds, it says nothing.
   * - any other, the knife's 7 among them (FUN_00513210): with the power at least its energy, it
   *   dies the same way; a commando says DI, and a knife's CUCH sounds at its place. Otherwise the
   *   energy goes down by the power, it plays HERIDO1 (not in a vehicle) and is TOCADO until it is
   *   over; a commando says SD, and HERI sounds for anyone else.
   *
   * The invincible and the tutorial's (`+0x34`, `+0x2c`) are not modelled; nor type 8, the death
   * that waits 100 ticks (FUN_005126d0), which nothing sends yet and is taken as the 7.
   */
  impact(u: Unit, hit: Impact): void {
    const energy = u.energy
    if (u.deathCharisma === null || !energy || u.death || u.holder !== null) return
    // AcBap's messages (FUN_004dd910): MSGA_IMPACTO alerts it.
    if (u.brain) brainHit(u.brain, u)
    if (u.gunner) gunnerHit(u.gunner)
    const instant = INSTANT_DEATH.has(hit.type)
    if (instant || hit.power >= energy.current) {
      energy.current = 0
      u.death = { phase: 'dying', ticks: 0, sequence: '', at: [u.x, u.y, u.z] }
      if (instant) return
      if (u.kit) this.say(u, 'DI')
      if (hit.type === KNIFE_IMPACT.type) this.sounds.push({ ...KNIFE_SOUND, at: [u.x, u.y] })
      return
    }
    energy.current -= hit.power
    if (!u.vehicle) {
      this.requestPose(u, SEQ.hurt, 1)
      u.hurt = Math.max(1, Math.trunc(Math.abs(u.sequences[SEQ.hurt]?.duration ?? 0)))
    }
    if (u.kit) this.say(u, 'SD')
    else this.sounds.push({ ...WOUND_SOUND, at: [u.x, u.y] })
  }

  /**
   * ClassAcMuerte's tick (method 3, FUN_005129d0), once a tick for every character, before what
   * drives them. TOCADO, HERIDO1 plays out and it is SANO again. Hit to death, by its state:
   * - `dying` (3): it falls (`die`); `falling`.
   * - `falling` (2): once MUERTE<n> has played (`+0x88`), `dead`.
   * - `dead` (0): the game tells someone (FUN_00465300, INFERRED: the interface or the mission's
   *   record); then a body (`becomeBody`).
   * - `body` (1): it stays on the last frame of MUERTE<n>.
   */
  private stepDeath(u: Unit): void {
    const d = u.death
    if (!d) {
      if (u.hurt > 0 && --u.hurt === 0 && u.pose?.name === SEQ.hurt) u.pose = null
      return
    }
    switch (d.phase) {
      case 'dying':
        this.die(u, d)
        break
      case 'falling':
        if (++d.ticks >= Math.trunc(Math.abs(u.sequences[d.sequence]?.duration ?? 0)))
          d.phase = 'dead'
        break
      case 'dead':
        this.becomeBody(u, d)
        break
    }
  }

  /**
   * ClassAcMuerte's state 3 (FUN_005129d0): `bicho+0x228 |= 0x1000` (dying or dead: the knife
   * leaves it alone), out of one of the world's lists, the motor stopped and the organs off (its
   * vision, its marks in the snow), and MUERTE<n>: MUERTE1, or with a MUERTE2 in its ANM,
   * `((last character of its name + [0x7812b8]+0x60) & 1) + 1` (OURS: the world's tick as that
   * global counter). Its actions stop: what drives it, and a commando's verb, its walk and its
   * auUsar; acMuerte takes its motor (`.CARISMA` 999). OURS: what a commando was carrying is put
   * down as when its action is cancelled, with nothing said, or left where it stands if it does
   * not fit; what it was putting down hidden is shown.
   */
  private die(u: Unit, d: DeathState): void {
    // ClassAcUsaHabitaculo's tick, dying (`bicho+0x228 & 0x1000`, FUN_0053a240): out of the vehicle.
    if (u.aboard) this.leaveCraft(u, u.aboard, true)
    // Climbing, it lets go of the wall (OURS: it drops onto the ground under it).
    if (u.climb && u.climb.state !== 0) this.endClimb(u, u.climb, null)
    if (u.arbiter) this.dropAll(u, u.arbiter)
    this.endOrder(u)
    u.turnTo = null
    u.transition = null
    u.held = false
    u.hurt = 0
    u.vision = null
    u.watch = null
    u.lookout = null
    u.footprints = null
    u.sound = null
    u.ambient = null
    u.camouflaged = false
    u.unlisted = false
    u.diving = false
    u.sight = null
    u.patrolSpeed = null
    // MSGA_ARGG to its brain and its weapon.
    if (u.brain) brainDies(u.brain, u)
    if (u.gunner) gunnerDies(u.gunner)
    const last = u.name.charCodeAt(u.name.length - 1) || 0
    const n = u.sequences[`${SEQ.death}2`] ? ((last + this.tick) & 1) + 1 : 1
    d.sequence = `${SEQ.death}${n}`
    u.pose = null
    this.requestPose(u, d.sequence, 1)
    d.phase = 'falling'
    d.ticks = 0
  }

  /** A dying commando's actions stop, and what it carries goes down (`die`). */
  private dropAll(u: Unit, arbiter: MotorArbiter): void {
    const action = u.verb
    if (action && action.phase !== 'end') {
      const o = action.object ? this.object(action.object) : undefined
      if (o && o.holder === null && !o.shown) o.shown = true
      endVerbAction(action)
    }
    if (u.kit) u.kit.running = null
    u.use = null
    const here = { point: [u.x, u.y, u.z] as [number, number, number], sector: u.sector }
    const carry = u.barrel
    if (carry && carry.state !== BARREL.idle) {
      const o = carry.object ? this.object(carry.object) : undefined
      if (carry.state === BARREL.carrying && o && o.holder === u.id) {
        if (!this.placeBarrel(u, o, true) && !this.placeBarrel(u, o, false)) {
          this.putAt(o, here)
          o.shown = true
        }
      }
      this.endBarrel(u, carry)
    }
    const grapple = u.grapple
    if (grapple && grapple.state !== GRAPPLE.idle) {
      const body = grapple.body ? this.unit(grapple.body) : undefined
      if (
        grapple.state === GRAPPLE.carrying &&
        body &&
        body.holder === u.id &&
        !this.placeBody(u, body)
      )
        this.putBodyAt(body, here)
      this.endGrapple(u, grapple)
    }
    arbiter.claim(this.claimOf(u, 'acMuerte', u.deathCharisma ?? CHARISMA.death))
  }

  /**
   * ClassAcMuerte's state 1 (FUN_005129d0): out of more of the world's lists (nobody bumps into
   * it), its other actions stopped (MSG_DESORGANIZAR, MSG_DESACTUAR), its masks a body's
   * (`bicho+0x23c` = USE_BODY: AuGarfio takes it) and, if it is not in the water (sector types 1
   * and 3) nor in a vehicle, a pool of blood where it lies (SANGRE, CHARCOSANGRE once).
   */
  private becomeBody(u: Unit, d: DeathState): void {
    d.phase = 'body'
    u.masks.use |= USE_BODY
    const type = this.mesh.sectors[u.sector]?.typeId
    if (type === SHALLOW_WATER || type === DEEP_WATER || u.vehicle) return
    this.bloodPools.push({
      id: `${u.id}:blood`,
      x: u.x,
      y: u.y,
      z: u.z,
      sequence: BLOOD.sequence,
      tick: this.tick,
    })
  }

  /**
   * Whether others bump into it: not a body (ClassAcMuerte takes it out of the physics' list,
   * FUN_00619940, once it is one) and not in a container. A camouflaged one is out of that list
   * too (`inPhysics`).
   */
  private isSolid(u: Unit): boolean {
    return u.holder === null && u.aboard === null && u.house === null && u.death?.phase !== 'body'
  }

  /**
   * A soldier the knife can go for (OURS): alive, on foot and on the map, and not a commando nor
   * a vehicle. The game does not look at who it is.
   */
  private knifeTarget(id: string | null | undefined, u: Unit): Unit | null {
    const s = id ? this.unit(id) : undefined
    if (!s || s === u || s.kit || s.vehicle || s.deathCharisma === null) return null
    return s.death || s.holder !== null ? null : s
  }

  /**
   * ClassAUAcuchillar's start on a soldier (its method 4 with MSGA_ACTUASOBREELEMENTO,
   * FUN_0041f180): the knife out (MSGA_ARMA_DESENFUNDADA), it goes for him (method 25,
   * FUN_0041eab0), saying MV as it does not run (OURS: the double tap does not reach an armed
   * verb), and state 3. On no soldier, it is over: the world walks it to the point (`startVerb`).
   */
  private startKnife(u: Unit, action: VerbAction): void {
    const s = this.knifeTarget(action.target?.unit, u)
    if (!s) {
      endVerbAction(action)
      return
    }
    action.unit = s.id
    action.state = KNIFE.chase
    this.say(u, 'MV')
    if (!inReach(u, s)) this.chase(u, s)
  }

  /**
   * The "ir a un elemento" of the walking actions, every tick (FUN_0041e4e0 → FUN_0041e240): the
   * destination is where the element is now. In its sector, straight to it (`+0x40` = 0); with a
   * route to its sector, the route's end moves with it; once it has changed sector (`+0xa0`, its
   * sector when the route was asked for), a new route to it, to that sector of its own and not to
   * the one its point is found in (FUN_0048d910): on the edge between two sectors they can differ.
   */
  private chase(u: Unit, s: Unit): void {
    const goal: Point = [s.x, s.y]
    if (u.sector >= 0 && u.sector === s.sector) {
      this.dropGoto(u)
      u.route = null
      u.path = [goal]
      u.destination = goal
      u.leg = -1
      u.grid = null
      u.running = false
      u.orderSpeed = null
      return
    }
    const route = u.route
    if (!route || u.path.length === 0 || route.sectors[route.sectors.length - 1] !== s.sector) {
      this.walkTo(u, s.x, s.y, false, undefined, s.sector >= 0 ? s.sector : undefined)
      return
    }
    u.route = { ...route, points: [...route.points.slice(0, -1), goal], goal }
    u.destination = goal
    if (!u.grid && u.routeIndex >= route.sectors.length - 1) u.path = [goal]
  }

  /**
   * One tick of ClassAUAcuchillar (method 3, FUN_0041f570), by its state:
   * - 3, going for him: dying or dead (`bicho+0x228 & 0x1000`), or gone, it is over. Within reach
   *   of the hand (FUN_0055aca0), it turns to him at once (FUN_00616ef0), stops, plays
   *   SACACUCHILLO forwards (priority 6, once), counter 0, state 5. Otherwise it goes on after him
   *   (`chase`); the walk over without getting there, it says NM and is over (INFERRED: the bit
   *   `0x20` of FUN_0041e4e0).
   * - 5, stabbing: the counter goes up; at 6 it stabs (FUN_0041edc0: MSGA_IMPACTO of type 7 and
   *   power 120, KNIFE_IMPACT); once it has counted as many as SACACUCHILLO lasts (`bicho+0x3d0`, 13
   *   ticks: 14 in all), it stabs if it had not, and is over.
   *
   * Over (FUN_0041ed10), it is idle and lets the animation go. Returns whether it is over.
   */
  private stepKnife(u: Unit, action: VerbAction): boolean {
    const s = action.unit ? this.unit(action.unit) : undefined
    if (action.state === KNIFE.chase) {
      if (!s || s.death || s.holder !== null) return this.overKnife(u, action)
      if (inReach(u, s)) {
        const angle = this.angleTo(u, s.x, s.y)
        u.angle = u.heading = angle
        u.turnTo = angle
        this.endOrder(u)
        this.requestPose(u, SEQ.knife, 1)
        action.ticks = 0
        action.state = KNIFE.stab
        return false
      }
      if (u.path.length === 0) {
        this.say(u, 'NM')
        return this.overKnife(u, action, 'NM')
      }
      this.chase(u, s)
      return false
    }
    if (action.state !== KNIFE.stab) return this.overKnife(u, action)
    const counted = action.ticks++
    const duration = Math.trunc(Math.abs(u.sequences[SEQ.knife]?.duration ?? 0))
    if (counted < duration) {
      if (action.ticks === KNIFE_STRIKE_TICK) this.stab(u, action)
      return false
    }
    this.stab(u, action)
    return this.overKnife(u, action)
  }

  /** FUN_0041edc0: the knife's impact on its soldier, and no soldier any more. */
  private stab(u: Unit, action: VerbAction): void {
    const s = action.unit ? this.unit(action.unit) : undefined
    action.unit = null
    if (s) this.impact(s, { ...KNIFE_IMPACT, from: u.id })
  }

  /**
   * ClassAUAcuchillar is over (FUN_0041ed10): FUN_00403ea4 on the motor (INFERRED: it stops and
   * stands), `endKnife`, and the verb ends.
   */
  private overKnife(u: Unit, action: VerbAction, result: VerbResult = 'done'): boolean {
    this.endOrder(u)
    this.endKnife(u, action)
    endVerbAction(action, result)
    return true
  }

  /** ClassAUAcuchillar idle (state 1): no soldier, its animation let go. */
  private endKnife(u: Unit, action: VerbAction): void {
    u.pose = null
    action.unit = null
    action.ticks = 0
    action.state = KNIFE.idle
  }

  /**
   * ClassAUDisparar's start (method 12, FUN_00426040), when its verb is touched: the walk stops
   * (INFERRED: the action takes the motor with its `.CARISMA`), it asks for the weapon's
   * DESENFUNDA… (speed 1, once) and counts as many ticks as it lasts (`+0x104`), says NM and has
   * the weapon out (state 1). The action lasts until something cancels it (`hold`). A target
   * given with it (OURS: the engine only sends one with the weapon out) is aimed at at once.
   */
  private startGun(u: Unit, action: VerbAction, target: VerbTarget | null): void {
    const gun = GUNS[action.verb as GunVerb]
    this.endOrder(u)
    u.turnTo = null
    action.phase = 'hold'
    action.state = GUN_STATE.out
    action.weapon = {
      drawing: this.sequenceTicks(u, gun.draw),
      cooldown: 0,
      shot: null,
      point: null,
      burst: null,
    }
    this.playOnce(u, gun.draw)
    this.say(u, 'NM')
    if (target) this.aimGun(u, action, target)
  }

  /** How many ticks one of the unit's sequences lasts (`bicho+0x3d0`): its `b`, whole. */
  private sequenceTicks(u: Unit, name: string): number {
    return Math.trunc(Math.abs(u.sequences[name]?.duration ?? 0))
  }

  /** An action's animation from its first frame, even if it was already playing it. */
  private playOnce(u: Unit, name: string): void {
    this.requestPose(u, name, 1)
    if (u.pose) this.setSequence(u, name)
  }

  /**
   * A tap on the map with the weapon out (its method 4, FUN_00427800): on a character (alive or
   * not, a commando too: the game does not look) or an object, it aims at that element
   * (FUN_00427200: the pistol's type 1, the submachine gun's 9); anywhere else, at the point on
   * the ground (FUN_004272f0: 2, 10). OURS: its own body is a point. Aiming (FUN_004262f0): the
   * angle to it (`+0xe8`), the turn asked for (MSGO_MOTOR_SETANG, at most 45° a tick), 4 ticks of
   * waiting for it (`+0xec`) and, unless it is cooling down, the shot pending and state 2. Cooling
   * down, the tap only turns it: that shot is lost. During the burst (state 5) the method is not
   * called: the tap does nothing.
   */
  private aimGun(u: Unit, action: VerbAction, target: VerbTarget): void {
    const hold = action.weapon
    if (!hold || action.state === GUN_STATE.burst) return
    const { object, unit, point } = this.gunAim(u, target)
    const element: Body | null = object ?? unit
    const [x, y] = element ? [element.x, element.y] : [target.x, target.y]
    action.angle = this.angleTo(u, x, y)
    u.turnTo = action.angle
    action.ticks = PISTOL.AIM_WAIT
    if (action.state === GUN_STATE.cooling) return
    action.object = object?.id ?? null
    action.unit = unit?.id ?? null
    hold.shot = element ? 'element' : 'point'
    hold.point = point
    action.state = GUN_STATE.aiming
  }

  /**
   * What a tap with the weapon out aims at (`aimGun`): the object there, lying on the map; or
   * else the character there, not itself nor one carried; or else the point on the ground.
   */
  private gunAim(
    u: Unit,
    target: VerbTarget,
  ): { object: WorldObject | null; unit: Unit | null; point: [number, number, number] | null } {
    const o = target.object ? this.object(target.object) : undefined
    const object = o && lying(o) ? o : null
    const s = !object && target.unit ? this.unit(target.unit) : undefined
    const unit = s && s !== u && s.holder === null ? s : null
    const point = object || unit ? null : this.groundPoint(target.x, target.y, u.z)
    return { object, unit, point }
  }

  /** The commando's weapon out, its verb: PISTOLA or METRALLETA; null without one. */
  private gunOut(u: Unit | undefined): { action: VerbAction; gun: GunDef } | null {
    const action = u?.verb
    if (!action || !action.weapon || action.phase === 'end' || !isGunVerb(action.verb)) return null
    return { action, gun: GUNS[action.verb] }
  }

  /**
   * Whether the commando `id` could not shoot its weapon at `target` from where it is, and why:
   * the test of its shot (`fireGun`: FUN_00426cf0, the range and the line) at what the tap aims
   * at. The game asks it of the point under the mouse for its cursor (ClassAUDisparar's method
   * 14, FUN_004276f0), which is the weapon's cursor of "no" (CUR_NPISTOLA, CUR_NPTOMIRA) when the
   * answer is no; with a finger, the engine asks it of the tap (OURS). Null for one that can, or
   * that has no weapon out.
   */
  weaponBlocked(id: string, target: VerbTarget): 'range' | 'line' | null {
    const u = this.unit(id)
    const out = this.gunOut(u)
    if (!u || !out) return null
    const { object, unit, point } = this.gunAim(u, target)
    const element = object ?? unit
    const to = element ? shotPoint(element) : point!
    return shotBlocked(this.mesh, this.obstacles, shotPoint(u), to, u.sector, out.gun.range)
  }

  /**
   * Whether a tap of the commando `id` on the map now would be a shot: its weapon out, neither
   * cooling down (the tap only turns it) nor in a burst (the tap does nothing). Drawing it or
   * aiming, the tap aims anew.
   */
  weaponReady(id: string): boolean {
    const out = this.gunOut(this.unit(id))
    return (
      out !== null && (out.action.state === GUN_STATE.out || out.action.state === GUN_STATE.aiming)
    )
  }

  /**
   * Whether the commando `id` is still on the shot it aimed: aiming (turning, or waiting to be
   * drawn), in the burst, or with its weapon's DISPARA… not over yet. A shot refused (IM) is
   * over.
   */
  firing(id: string): boolean {
    const u = this.unit(id)
    const out = this.gunOut(u)
    if (!u || !out) return false
    const { action, gun } = out
    if (action.state === GUN_STATE.aiming || action.state === GUN_STATE.burst) return true
    if (u.pose?.name !== gun.fire) return false
    return !(u.sequence === gun.fire && u.timePos >= this.sequenceTicks(u, gun.fire))
  }

  /** The point on the ground at (x, y): the height of the sector there, or `z` off the map. */
  private groundPoint(x: number, y: number, z: number): [number, number, number] {
    const sector = this.mesh.sectors[locate(this.mesh, x, y, z)]
    return [x, y, sector ? sectorZ(sector, x, y) : z]
  }

  /**
   * One tick of ClassAUDisparar (method 3, FUN_00427bd0):
   * - drawing (`+0x104` > 0): it only counts down; a tap meanwhile leaves the shot pending, which
   *   goes off once it is drawn.
   * - 1, the weapon out: without ammunition (the submachine gun's, spent), it stops (method 13,
   *   IM). The pistol never runs out, so it stays out.
   * - 2, aiming: facing its angle within 5°, or once its counter of 4 has run out, it shoots
   *   (`fireGun`).
   * - 3, cooling down: once its ticks (`+0xfc`) are counted, back to 1.
   * - 5, the burst (`stepBurst`).
   * The pose (OURS: the port does not follow the ANMs' chains): once the weapon's DESENFUNDA… or
   * DISPARA… is over, or once it is no longer hurt, its APUNTA…, while the weapon is out. Returns
   * whether the action is over.
   */
  private stepGun(u: Unit, action: VerbAction): boolean {
    const hold = action.weapon!
    const gun = GUNS[action.verb as GunVerb]
    if (hold.drawing > 0) {
      hold.drawing--
      return false
    }
    this.holdAim(u, gun)
    switch (action.state) {
      case GUN_STATE.cooling:
        if (--hold.cooldown <= 0) action.state = GUN_STATE.out
        return false
      case GUN_STATE.burst:
        this.stepBurst(u, action)
        return false
      case GUN_STATE.out:
        if (this.ammoOf(u, action.verb as GunVerb) > 0) return false
        this.putGunAway(u, action)
        endVerbAction(action)
        return true
      case GUN_STATE.aiming:
        if (
          Math.abs(wrap180(u.angle - action.angle)) >= PISTOL.AIM_TOLERANCE &&
          action.ticks-- >= 1
        )
          return false
        this.fireGun(u, action)
        return false
    }
    return false
  }

  /** The ammunition left for the weapon (`+0x48[i]`): the pistol's never runs out. */
  private ammoOf(u: Unit, verb: GunVerb): number {
    return u.kit?.ammo[verb] ?? 1
  }

  /** The weapon's APUNTA… while it is out, once the other animations are over (`stepGun`). */
  private holdAim(u: Unit, gun: GunDef): void {
    if (u.hurt > 0) return
    const pose = u.pose?.name
    if (pose === gun.aim) return
    const over =
      !pose ||
      ((pose === gun.draw || pose === gun.fire) &&
        u.sequence === pose &&
        u.timePos >= this.sequenceTicks(u, pose))
    if (over) this.requestPose(u, gun.aim, 1)
  }

  /**
   * The shot of state 2 (FUN_00427bd0): first the test (FUN_00426cf0: in range, the weapon's
   * + 0.1 in 3D between the two shot points, or to the point aimed at, and a free line,
   * `shotBlocked`); failing it, nothing aimed at (FUN_00426470), it says IM and has the weapon
   * out (state 1). Then the muzzle flash (DISPAROPISTOLA, DISPAROMETRALLETA) on the hot spot of
   * its DISPARA… (speed 1, once), and FUN_004273e0:
   * - the pistol's shot goes off in this same tick (FUN_005d2c70 at the element, FUN_005d2e80 at a
   *   point): its record, resolved (`resolveShot`). Then nothing aimed at and 1 tick of cooling
   *   down (state 3). The pistol spends nothing.
   * - the submachine gun's burst is armed (types 9 and 10, `armBurst`): MET0 starts on the
   *   shooter, state 5; nothing spent, no cooling down yet.
   * An element no longer there to shoot at (carried, picked up) is not shot at (OURS: IM).
   */
  private fireGun(u: Unit, action: VerbAction): void {
    const hold = action.weapon!
    const verb = action.verb as GunVerb
    const gun = GUNS[verb]
    const element = this.shotElement(action)
    const from = shotPoint(u)
    const to: Vec3 | null = hold.shot === 'element' ? element && shotPoint(element) : hold.point
    const target = hold.shot === 'element' ? (action.unit ?? action.object) : null
    const blocked = to
      ? shotBlocked(this.mesh, this.obstacles, from, to, u.sector, gun.range)
      : 'line'
    if (!to || blocked) {
      this.forgetAim(action)
      this.lastShot = { tick: this.tick, shooter: u.id, target, outcome: blocked ?? 'line' }
      action.state = GUN_STATE.out
      this.say(u, 'IM')
      return
    }
    this.flashes.push({
      id: `${u.id}:${gun.flash.sequence}:${this.tick}`,
      anim: gun.flash.anim,
      sequence: gun.flash.sequence,
      x: u.x,
      y: u.y,
      z: u.z,
      angle: u.angle,
      tick: this.tick,
      ticks: gun.flash.ticks,
      shooter: u.id,
      muzzle: gun.fire,
    })
    this.playOnce(u, gun.fire)
    action.ticks = this.sequenceTicks(u, gun.fire)
    if (verb === 'METRALLETA') {
      // At an element, its feet (`+8..+0x10`) and how it moved; at a point, the point aimed at.
      const aim: Vec3 = element ? [element.x, element.y, element.z] : hold.point!
      const moved = (element && this.lastMoves.get(element.id)) ?? ([0, 0] as const)
      this.forgetAim(action)
      hold.burst = this.armSmgBurst(u, aim, moved)
      u.sound = SMG_SOUND
      action.state = GUN_STATE.burst
      this.lastShot = { tick: this.tick, shooter: u.id, target, outcome: 'burst' }
      return
    }
    this.forgetAim(action)
    const record = aimShot(this.mesh, this.obstacles, PISTOL_SHOT, u, from, to, target)
    resolveShot(this.shotSink(), record)
    this.lastShot = {
      tick: this.tick,
      shooter: u.id,
      target,
      outcome: record.hit === null ? 'miss' : 'hit',
    }
    hold.cooldown = gun.cooldown
    action.state = GUN_STATE.cooling
  }

  /**
   * The burst armed (`armBurst`, FUN_005cfdf0; FUN_005d0250 at an element adds its last move):
   * 5 bullets over 20°. Its random numbers are the shooter's (FUN_005c08f0, seeded with
   * `bicho+0x14`; OURS: seeded with its id and the tick).
   */
  private armSmgBurst(u: Unit, aim: Vec3, moved: readonly [number, number]): Burst {
    return armBurst(u, aim, SMG.SPREAD, SMG.ROUNDS, moved, footprintSeed(`${u.id}:${this.tick}`))
  }

  /**
   * One tick of the burst (state 5, `0x427def` → FUN_005d4100, `burstBullet`): the commando's
   * bullet (`commandoBullet`, FUN_005d1a00). With none left, MET0 stops (FUN_005d9840(0)) and it
   * is over: 10 ticks of cooling down, state 3; that last bullet spends nothing. Otherwise one
   * round is spent (`spendRounds`), and below 1 the verb is no longer available.
   */
  private stepBurst(u: Unit, action: VerbAction): void {
    const hold = action.weapon!
    const { end, more } = burstBullet(hold.burst!, u)
    resolveShot(this.shotSink(), commandoBullet(this.mesh, this.obstacles, u, shotPoint(u), end))
    if (more) {
      if (u.kit) spendRounds(u.kit, 'METRALLETA', 1)
      return
    }
    u.sound = null
    hold.burst = null
    hold.cooldown = SMG.COOLDOWN
    action.state = GUN_STATE.cooling
  }

  /** The element the weapon aims at, if it is still there to be shot at: on the map, not carried. */
  private shotElement(action: VerbAction): (Body & { id: string }) | null {
    if (action.object) {
      const o = this.object(action.object)
      return o && lying(o) ? o : null
    }
    const s = action.unit ? this.unit(action.unit) : undefined
    return s && s.holder === null ? s : null
  }

  /** FUN_00426470: nothing aimed at, no shot pending. */
  private forgetAim(action: VerbAction): void {
    action.unit = null
    action.object = null
    action.weapon!.shot = null
    action.weapon!.point = null
  }

  /**
   * What a shot does to the world (FUN_005d18b0): MSGA_IMPACTO to a character (`impact`: a body
   * or one dying takes nothing, nor the boat, which has no acMuerte); to a barrel, which explodes
   * (`impactBarrel`, a shot is type 0); to a vehicle that blows up, one of its shots
   * (`hitVehicle`); to another object, nothing; the dust where it misses, as an element
   * (`makeDust`), and its sound.
   */
  private shotSink(): ShotSink {
    return {
      impact: (target, hit) => {
        const s = this.unit(target)
        if (s) {
          this.impact(s, hit)
          return
        }
        const o = this.object(target)
        if (o?.wreck) this.hitVehicle(o, hit.type, hit.from)
        else if (o?.nest) this.impactNest(o, hit)
        else if (o) impactBarrel(o, hit.type)
      },
      effect: (anim, sequence, at, puff) => {
        this.flashes.push({
          id: `${anim}:${this.tick}:${this.flashes.length}`,
          anim,
          sequence,
          x: at[0],
          y: at[1],
          z: at[2],
          angle: 0,
          tick: this.tick,
          ticks: anim === MISS_DUST.anim ? MISS_DUST.ticks : 0,
        })
        if (anim === MISS_DUST.anim) this.makeDust(at, puff)
      },
      sound: (sound) => this.sounds.push(sound),
    }
  }

  /**
   * The dust where a shot misses (FUN_005d1380): an element in the sector under it, with its
   * ClassAcPuff (`puff`, what it hits with, if anything) and its ClassAcPSChispas (`dustSparks`,
   * with the colour of that sector's ground; none without a projection). It is there from the
   * next tick to `until` (`Dust`).
   */
  private makeDust(at: Vec3, puff: Puff | null): void {
    const sector = locate(this.mesh, at[0], at[1], at[2])
    let sparks: Sparks | null = null
    if (this.project) {
      const [record, seed] = dustSparks(this.mesh.sectors[sector]?.typeId, this.snow, this.dustSeed)
      this.dustSeed = seed
      ;[sparks, this.sparksMade] = createSparks(record, this.sparksMade, record)
    }
    this.dusts.push({
      id: `dust:${this.dustMade++}`,
      at,
      sector,
      born: this.tick,
      until: this.tick + MISS_DUST.ticks + 1,
      puff: puff && { ...puff },
      sparks,
    })
  }

  /**
   * The physics' contacts with the dust (FUN_004406a0's second pass; ClassAcPuff's message,
   * FUN_005cf960), after everyone has moved: the dust is a cylinder PUFF_RADIUS round and high
   * with its foot at its point, touched as an explosion's cylinder touches (FUN_0043e170,
   * `blastAround` with the body first, as FUN_0043f4a0 takes them: the dust's foot no higher than
   * the body's top, the body's foot below the dust's top; a circle or a hull in the plane). While it is there and has
   * power, the first one of the physics' list that touches it, of its side (any if it has none),
   * gets MSGA_IMPACTO (`dustHit`) and, hitting once, the dust has no power left: even if the
   * impact does nothing to it (a trap, a decoy, the boat). The ones of other sides do not spend
   * it. OURS, the order of the list: the characters (`inPhysics`: not the bodies, the camouflaged,
   * those in a vehicle or a house, nor the carried), the barrels and the bombs, the truck, the
   * raft and the traps and decoys, each in the world's order.
   */
  private touchDusts(): void {
    for (const d of this.dusts) {
      const puff = d.puff
      if (!puff || !(d.born < this.tick && this.tick <= d.until)) continue
      const volume: Blast = {
        x: d.at[0],
        y: d.at[1],
        z: d.at[2],
        sector: d.sector,
        type: 0,
        radius: PUFF_RADIUS,
        power: 0,
        from: null,
      }
      for (const target of this.dustCandidates()) {
        const side = 'kit' in target ? target.side : (target.craft?.side ?? target.side)
        if (puff.side !== null && side !== puff.side) continue
        const polygon = 'kit' in target ? null : this.hullOf(target)
        if (!blastAround(volume, { ...target, polygon }, true)) continue
        this.dustHit(target, puff)
        if (puff.once) {
          d.puff = null
          break
        }
      }
    }
  }

  /** The elements of the physics' list the dust can touch, in the order `touchDusts` takes them. */
  private dustCandidates(): (Unit | WorldObject)[] {
    const out: (Unit | WorldObject)[] = this.units.filter((u) => this.inPhysics(u))
    const onMap = this.objects.filter((o) => lying(o) && !o.removed)
    out.push(...onMap.filter((o) => o.kind === 'barrel' || o.kind === 'bomb'))
    out.push(...onMap.filter((o) => o.craft && o.kind !== 'raft' && !o.nest && this.drivable(o)))
    out.push(...onMap.filter((o) => o.kind === 'nest'))
    out.push(...onMap.filter((o) => o.kind === 'raft'))
    out.push(...onMap.filter((o) => o.kind === 'trap' || o.kind === 'decoy'))
    return out
  }

  /**
   * MSGA_IMPACTO from the dust (`touchDusts`): to a character (`impact`, from the shooter); a
   * barrel explodes (`impactBarrel`); a bomb explodes on its next tick (`impactBomb`); a vehicle
   * that blows up counts a shot (`hitVehicle`); the raft (`impactRaft`). The trap and the decoy
   * have nothing to do with it.
   */
  private dustHit(target: Unit | WorldObject, puff: Puff): void {
    const hit = { type: puff.type, power: puff.power, from: puff.from }
    if ('kit' in target) {
      this.impact(target, hit)
      return
    }
    if (target.kind === 'barrel') impactBarrel(target, hit.type)
    else if (target.kind === 'bomb') impactBomb(target)
    else if (target.kind === 'raft') this.impactRaft(target, hit)
    else if (target.kind === 'nest') this.impactNest(target, hit)
    else if (target.wreck) this.hitVehicle(target, hit.type, hit.from)
  }

  /**
   * MSGA_IMPACTO on a machine-gun nest: ClassAcNidoMetralleta passes it on whole to whoever sits
   * at it (FUN_00514320), from the same shooter; empty, nothing happens.
   */
  private impactNest(o: WorldObject, hit: { type: number; power: number; from: string | null }) {
    const id = o.craft?.occupants[0]
    const p = id ? this.unit(id) : undefined
    if (p) this.impact(p, hit)
  }

  /**
   * MSGA_IMPACTO on the raft. Its acZodiac marks it (`+0x2c`, FUN_0053e110): with nobody on board,
   * its tick punctures it (`stepObject`). Its acPilotaje (FUN_0051d9d0) shares it out among those
   * on board (`shareImpact`, `.REPARTEIMPACTO`): each gets its part from the raft, the driver only
   * if alone; and if their energy was above 0 and is now below 1 together, it tells the raft
   * MSGA_ULTIMO_PASAJERO_MUERTO (`+0x30`): it is punctured too. MSGA_VEHICULO_EN_APUROS, which it
   * sends them, nobody takes.
   */
  private impactRaft(
    o: WorldObject,
    hit: { type: number; power: number; from: string | null },
  ): void {
    o.impacted = true
    const c = o.craft
    if (!c) return
    const inside = (): Unit[] =>
      c.occupants.flatMap((id) => {
        const p = id === null ? undefined : this.unit(id)
        return p ? [p] : []
      })
    const energy = () => inside().reduce((sum, p) => sum + (p.energy?.current ?? 0), 0)
    const before = energy()
    for (const share of shareImpact(c, hit.power)) {
      const p = this.unit(share.unit)
      if (p) this.impact(p, { type: hit.type, power: share.power, from: o.id })
    }
    if (before > 0 && energy() < 1) o.lastPassengerDead = true
  }

  /**
   * The dust's tick, after the other actions: ClassAcPuff counts DISPFALL's ANDAR down and sends
   * MSGA_CHISPAS_ON to its sparks, which give birth at its point on the screen (`stepSparks`);
   * at `until` it sends MSGA_CHISPAS_OFF and MSG_DESTRUIR: it goes, its sparks with it (INFERRED:
   * the bicho's graph and systems go when it is destroyed). Not in the tick it was made in.
   */
  private stepDusts(): void {
    for (let i = this.dusts.length - 1; i >= 0; i--) {
      const d = this.dusts[i]!
      if (d.born >= this.tick) continue
      if (this.tick >= d.until) {
        this.dusts.splice(i, 1)
        continue
      }
      if (d.sparks && this.project) {
        stepSparks(d.sparks, this.project(d.at[0], d.at[1], d.at[2]))
        if (d.sparks.done) d.sparks = null
      }
    }
  }

  /**
   * ClassAUDisparar's stop (method 13, FUN_004261e0), when its verb is touched again, another
   * action takes its place or it has no ammunition left: it lets the animation go
   * (MSGA_ARMA_ENFUNDADA), says NM if it has ammunition left and IM if not, the burst's MET0 stops
   * if it was sounding, and it has no weapon (state 0). Dying, `die` lets it go with nothing said.
   */
  private putGunAway(u: Unit, action: VerbAction): void {
    u.pose = null
    this.say(u, this.ammoOf(u, action.verb as GunVerb) > 0 ? 'NM' : 'IM')
    if (action.weapon?.burst) u.sound = null
    action.state = GUN_STATE.none
    action.weapon = null
  }

  /** Its AuGarfio, if the MIS gives it one. */
  private bindGrapple(u: Unit): void {
    if (u.kit?.charisma.AUGARFIO !== undefined) u.grapple = { state: GRAPPLE.idle, body: null }
  }

  /** AuGarfio's claim on the motor: its `.CARISMA`. */
  private grappleClaim(u: Unit): MotorClaim {
    return this.claimOf(u, 'auGarfio', u.kit?.charisma.AUGARFIO ?? CHARISMA.player)
  }

  /**
   * MSG_SOY_UN_MUERTO reaches the commando: FUN_00560100 makes AuGarfio its action (method 12,
   * FUN_00429920) and passes it the message (FUN_00429e40): the body in `+0x170`, state 2. Its
   * first tick is the next one.
   */
  private startGrapple(u: Unit, body: Unit): void {
    const carry = u.grapple
    if (!carry || !u.arbiter) return
    u.arbiter.claim(this.grappleClaim(u))
    carry.state = GRAPPLE.take
    carry.body = body.id
  }

  /**
   * One tick of AuGarfio (method 3, FUN_0042a290), by its state; the walk it is on goes on:
   * - 2: the body within reach (FUN_0055aca0) and nobody carrying it (`cuerpo+0x134`): it asks
   *   for LLEVARMUERTO (looping, by distance), puts the body in its container (FUN_00559d60: not
   *   drawn) and carries it on its back (the sprite the engine draws, `BODY_ON_BACK`); then 3.
   *   Somebody carries it: it cancels itself (method 13). OURS: out of reach too.
   * - 3: carrying it, the body goes with it and takes its facing (`+0x1a8`).
   */
  private stepGrapple(u: Unit, carry: GrappleCarry): void {
    const body = carry.body ? this.unit(carry.body) : undefined
    if (carry.state === GRAPPLE.take) {
      if (!body || body.holder !== null || body.death?.phase !== 'body' || !inReach(u, body)) {
        this.say(u, 'NM')
        this.endGrapple(u, carry)
        return
      }
      this.requestPose(u, SEQ.carryBody, 1)
      body.holder = u.id
      carry.state = GRAPPLE.carrying
    }
    if (!body) return
    body.x = body.prevX = u.x
    body.y = body.prevY = u.y
    body.z = body.prevZ = u.z
    body.angle = u.angle
  }

  /**
   * AuGarfio's cancel (method 13, FUN_0042a950), when another action takes its place: carrying
   * the body, it puts it down (`placeBody`); if it does not fit, the game does nothing more and
   * keeps it (OURS, as the barrel: it says IM and returns false). Put down, or not taken yet, it
   * stops, says NM, lets the animation go and is idle. Returns true when it carries nothing.
   */
  private putDownBody(u: Unit): boolean {
    const carry = u.grapple
    if (!carry || carry.state === GRAPPLE.idle) return true
    const body = carry.body ? this.unit(carry.body) : undefined
    if (
      carry.state === GRAPPLE.carrying &&
      body &&
      body.holder === u.id &&
      !this.placeBody(u, body)
    ) {
      this.say(u, 'IM')
      return false
    }
    this.endOrder(u)
    this.say(u, 'NM')
    this.endGrapple(u, carry)
    return true
  }

  /** AuGarfio idle again (state 0): its animation and its claim go. */
  private endGrapple(u: Unit, carry: GrappleCarry): void {
    carry.state = GRAPPLE.idle
    carry.body = null
    u.pose = null
    u.arbiter?.release(this.grappleClaim(u))
  }

  /**
   * FUN_0042a490: for k = 0…7, at `k · 45°` (absolute angles, not from where the commando faces),
   * the first place where the body fits (FUN_00559ed0 with 0: only the ground and the walls). It
   * leaves the container there, shown, with the facing it had (MSGO_MOTOR_BORRAFISICA has
   * nothing to clear here). Returns whether it fitted.
   */
  private placeBody(u: Unit, body: Unit): boolean {
    for (let k = 0; k < 8; k++) {
      const place = this.fitsAt(u, body, k * 45, false, false)
      if (!place) continue
      this.putBodyAt(body, place)
      return true
    }
    return false
  }

  /** The body out of its container, lying at `place`. */
  private putBodyAt(body: Unit, place: { point: [number, number, number]; sector: number }): void {
    const [x, y, z] = place.point
    body.x = body.prevX = x
    body.y = body.prevY = y
    body.z = body.prevZ = z
    body.sector = place.sector
    body.holder = null
  }

  /**
   * An action asks for one of the commando's animations (FUN_0055fde0), forwards or backwards:
   * played over the moving and standing ones until the action lets it go. Nothing if its ANM has
   * no such sequence.
   */
  private requestPose(u: Unit, name: string, speed: number): void {
    u.pose = u.sequences[name] ? { name, speed } : null
  }

  /**
   * ClassAUCoger's start, on an object of the map or on a body (`+0x178`, `+0x17c`): an "ir a" to
   * it (INFERRED: to its place), and MV as any walk (FUN_0041e7d0, method 24 of the walking
   * actions). Already within reach, it turns to it on its first tick.
   */
  private startHand(u: Unit, action: VerbAction): void {
    const target = action.target
    const o = target?.object ? this.object(target.object) : undefined
    const there: Body | null = o && lying(o) ? o : this.lyingBody(target?.unit ?? null, u)
    if (!there) {
      endVerbAction(action)
      return
    }
    if (there === o) action.object = o.id
    else action.unit = (there as Unit).id
    action.state = 2
    if (inReach(u, there)) return
    this.say(u, 'MV')
    this.walkTo(u, there.x, there.y, false)
  }

  /**
   * The character `id` if it is a body on the map (acMuerte's last state, not carried) that is not
   * `u` itself; null otherwise.
   */
  private lyingBody(id: string | null, u?: Unit): Unit | null {
    const body = id === null ? undefined : this.unit(id)
    if (!body || body === u || body.death?.phase !== 'body' || body.holder !== null) return null
    return body
  }

  /**
   * One tick of ClassAUCoger (FUN_004253e0), by its state (`+0x160`):
   * - 2: walking to the element. Gone or carried by someone, it gives up. Within reach
   *   (FUN_0055aca0), it stops and turns to it (FUN_00424cd0: MSGO_MOTOR_SETANG, the angle in
   *   `+0x170`, 3 in `+0x174`); then 5. The walk over without getting there, it gives up (OURS:
   *   the end of its "ir a", FUN_0041e4e0, has not been read).
   * - 5: facing it within 5°, or once `+0x174` has counted below 0 (4 ticks at most), it hands
   *   the element over by what it is (`handOver`). Over.
   *
   * Returns whether it is over.
   */
  private stepHand(u: Unit, action: VerbAction): boolean {
    const step = this.stepReach(u, action)
    if (step === 'busy') return false
    endVerbAction(action)
    const o = action.object ? this.object(action.object) : undefined
    const body = this.lyingBody(action.unit)
    if (step === 'there' && o) this.handOver(u, o)
    else if (step === 'there' && body) this.handBody(u, body)
    return true
  }

  /**
   * One tick of the way the hand and auUsar get to their element (FUN_004253e0, FUN_00432c60), by
   * the state:
   * - 2: walking to it. Gone or carried by someone, it gives up. Within reach (FUN_0055aca0), it
   *   stops and turns to it (FUN_00424cd0: MSGO_MOTOR_SETANG, the angle kept, a counter of 3);
   *   then 5. The walk over without getting there, it gives up (OURS: the end of its "ir a",
   *   FUN_0041e4e0, has not been read).
   * - 5: facing it within 5°, or once the counter has gone below 0 (4 ticks at most), it is
   *   there.
   *
   * Returns 'busy', 'lost' (it gave up) or 'there'.
   */
  private stepReach(u: Unit, reach: Reach): 'busy' | 'lost' | 'there' {
    const object = reach.object ? this.object(reach.object) : undefined
    const o: Body | null = object ? (lying(object) ? object : null) : this.lyingBody(reach.unit, u)
    if (reach.state === 2) {
      if (!o) {
        this.endOrder(u)
        return 'lost'
      }
      if (inReach(u, o)) {
        this.endOrder(u)
        reach.angle = this.angleTo(u, o.x, o.y)
        u.turnTo = reach.angle
        reach.ticks = 3
        reach.state = 5
      } else if (u.path.length === 0) return 'lost'
      return 'busy'
    }
    if (Math.abs(u.angle - reach.angle) >= 5 && reach.ticks-- >= 1) return 'busy'
    return 'there'
  }

  /**
   * FUN_00424ea0: the hand, there, says NM and gives the element to the commando's action for what
   * it is: `elemento+0x238 & comando+0x308` (`masks.pick`), then FUN_00560bf0 turns each
   * MSG_SOY_* into that action.
   * - 4, a decoy (MSG_SOY_UN_SEGNUELO): AuManejaSegnuelo, which takes it if it is one of its own
   *   and within reach (FUN_00431270);
   * - 2, the raft (MSG_SOY_LA_ZODIAK): ClassAUManejaItem, if its `.OTOK` names it, which starts as
   *   its verb does (FUN_0042e5c0): it picks it up;
   * - 1, a bomb (MSG_SOY_UNA_BOMBA, sent to the commando itself): AuManejaBomba, which picks up the
   *   first of its bombs within reach (FUN_0042ee40), not necessarily the one touched;
   * - 8 to 0x80: MSG_ACTUASOBRE to the element, which answers for itself (`actOn`): the trap, the
   *   barrel.
   *
   * The new action becomes the commando's (FUN_00560100); the hand's, the interface's running
   * verb, is over. Anything else (a commando without the action): nothing.
   */
  private handOver(u: Unit, o: WorldObject): void {
    this.say(u, 'NM')
    const bits = o.masks.pick & u.masks.pick
    if (bits >= 0x8 && bits <= 0x80 && (bits & (bits - 1)) === 0) {
      this.actOn(u, o)
      return
    }
    let action: VerbAction | null = null
    if (bits === PICK.decoy && u.decoys?.tokens.includes(o.id)) {
      action = startVerbAction('SEGNUELO', null, this.tick)
      if (!this.takeDecoy(u, action)) return
    } else if (bits === PICK.raft && u.items && namedLike(o, u.items.object)) {
      action = startVerbAction(u.items.verb, null, this.tick)
      this.startItem(u, action)
      if (action.phase === 'end') return
    } else if (bits === PICK.bomb && u.bombs) {
      action = startVerbAction('BOMBATIEMPO', null, this.tick)
      if (!this.takeBomb(u, action)) return
    }
    if (action) this.becomeAction(u, action)
  }

  /**
   * The hand, there, on a body (FUN_004253e0): it says NM and, if the commando carries bodies
   * (`comando+0x304 & 0x20`, AuGarfio's), MSG_SOY_UN_MUERTO makes AuGarfio its action
   * (FUN_00560bf0): `startGrapple`. Otherwise nothing (searching a body is not modelled).
   */
  private handBody(u: Unit, body: Unit): void {
    this.say(u, 'NM')
    if (u.masks.use & USE_BODY) this.startGrapple(u, body)
  }

  /**
   * An action started outside the interface (by the hand, or by an element's answer) becomes the
   * commando's (FUN_00560100): it takes the motor from the hand's, and no verb of the interface is
   * running.
   */
  private becomeAction(u: Unit, action: VerbAction): void {
    u.arbiter?.release(this.verbClaim(u, 'MANO'))
    u.arbiter?.claim(this.verbClaim(u, action.verb))
    u.verb = action
    if (u.kit) u.kit.running = null
  }

  /**
   * MSG_ACTUASOBRE: a commando touches the element (the hand, auUsar), and the element answers.
   * The barrel (FUN_004e3ed0) sends MSG_SOY_UN_BARRIL back, and the commando (FUN_00560bf0) turns
   * it into its AuCogeBarril, if it has one: `startBarrel`. The trap (FUN_004f35d0) sends
   * MSG_SOY_UN_CEPO back, always, and the commando's AuManejaCepo picks it up (`takeTrap`). The
   * others are not modelled.
   */
  private actOn(u: Unit, o: WorldObject): void {
    if (o.kind === 'barrel') this.startBarrel(u, o)
    else if (o.kind === 'trap') this.takeTrap(u, o)
    else if (o.ladder) {
      const touch = ladderTouch(o.state, o.ladder.wall, o.ladder.params, u.z)
      if (touch === 'unroll') unrollLadder(o)
      else if (touch === 'climb') this.startLadderClimb(u, o)
    }
  }

  /** auUsar's claim on the motor: its `.CARISMA`. */
  private useClaim(u: Unit): MotorClaim {
    return this.claimOf(u, 'auUsar', u.kit?.charisma.AUUSAR ?? CHARISMA.player)
  }

  /** Its AuCogeBarril, if the MIS gives it one. */
  private bindBarrel(u: Unit): void {
    if (u.kit?.charisma.AUCOGEBARRIL !== undefined)
      u.barrel = { state: BARREL.idle, ticks: 0, object: null }
  }

  /** AuCogeBarril's claim on the motor: its `.CARISMA`. */
  private barrelClaim(u: Unit): MotorClaim {
    return this.claimOf(u, 'auCogeBarril', u.kit?.charisma.AUCOGEBARRIL ?? CHARISMA.player)
  }

  /**
   * A new action takes the commando's place (FUN_00560100, FUN_005de4d0: the current one gets
   * methods 10 and 13). auUsar on its way stops; AuCogeBarril puts the barrel down
   * (`putDownBarrel`), AuGarfio the body (`putDownBody`). Returns false if what it carries could
   * not be put down: the commando says IM, keeps it, and the new action does not start (OURS,
   * decided: the game starts it anyway and leaves it in the container, with no action to carry
   * it; AuGarfio's method 13 does nothing more and keeps it).
   */
  private takeOver(u: Unit): boolean {
    // AuEscalar's method 10 (FUN_00428210) refuses while it climbs (state 4); before, method 13
    // calls it off.
    if (u.climb && u.climb.state === 4) return false
    if (u.climb && u.climb.state !== 0) this.endClimb(u, u.climb, null)
    if (u.use) {
      this.endOrder(u)
      u.use = null
      u.arbiter?.release(this.useClaim(u))
    }
    return this.putDownBarrel(u) && this.putDownBody(u)
  }

  /**
   * The commando's current action gives way to a new one (FUN_00560100, FUN_005de4d0: its methods
   * 10 and 13): the verb under way is cancelled, and what it is doing outside the verbs is called
   * off. False: it does not let itself, and the new one does not start.
   */
  private giveWay(u: Unit): boolean {
    return this.cancelVerb(u) && this.takeOver(u)
  }

  /**
   * AuEscalar climbs the ladders, and the walls only with `.ESCALAMUROS SI` (bit 1 of
   * `bicho+0x30c`).
   */
  private bindClimb(u: Unit, init: UnitInit): void {
    if (u.kit?.charisma.AUESCALAR !== undefined) u.climb = idleClimb(!!init.kit?.climbsWalls)
  }

  /** AuEscalar's claim on the motor: its `.CARISMA`. */
  private climbClaim(u: Unit): MotorClaim {
    return this.claimOf(u, 'auEscalar', u.kit?.charisma.AUESCALAR ?? CHARISMA.player)
  }

  /**
   * A tap on a wall's face (FUN_005de580): the commando's current action is cancelled (methods 10
   * and 13) and AuEscalar becomes its action (action 0x29), with MSGA_ESCALAMURO (FUN_00428870):
   * of the face's edge and its twin, it takes the one of the side it climbs from (`climbFoot`),
   * and walks to CLIMB_FOOT from the tapped point into that side, saying MV (method 24); state 2.
   */
  private startClimbing(u: Unit, c: Extract<Command, { type: 'climb' }>): void {
    const climb = u.climb
    const face = this.wallFaceList()[c.face]
    if (!climb || !face || !u.arbiter || u.holder !== null || climb.state === 4) return
    if (!this.giveWay(u)) return
    const foot = climbFoot(this.mesh, face, [c.x, c.y, c.z], u.z)
    const claim = this.climbClaim(u)
    if (!foot || !u.arbiter.claim(claim)) {
      u.arbiter.release(claim)
      return
    }
    Object.assign(climb, idleClimb(climb.walls), { state: 2, edge: foot.edge, foot: foot.point })
    if (u.kit) u.kit.climbing = true
    this.say(u, 'MV')
    this.walkTo(u, foot.point[0], foot.point[1], false, undefined, foot.sector)
  }

  /**
   * AuEscalar is over (method 13, FUN_004285a0): on its way, the walk stops; turning, so does the
   * turn; climbing, the motor lets go (MSGO_MOTOR_SETTREPAR 0) and the animation it asked for goes.
   * It says `line`, if any.
   */
  private endClimb(u: Unit, climb: ClimbAction, line: 'NM' | 'IM' | null): void {
    if (climb.state === 2) this.endOrder(u)
    if (climb.state === 3) u.turnTo = null
    if (climb.state >= 3) u.pose = null
    if (climb.motor) this.updateSector(u)
    Object.assign(climb, idleClimb(climb.walls))
    if (u.kit) u.kit.climbing = false
    u.arbiter?.release(this.climbClaim(u))
    if (line) this.say(u, line)
  }

  /**
   * One tick of AuEscalar (FUN_00429600), by its state:
   * - 2: walking to the wall. Arrived (`CLIMB_REACHED`), it turns its face to the edge
   *   (FUN_00428700: MSGO_MOTOR_SETANG, against the edge's normal), with CLIMB_TURN_TICKS to wait;
   *   then 3. The walk failed: IM, and it is over.
   * - 3: facing the wall, or once the wait has run out, it holds ANDAR's first frame (speed 0) and
   *   sends MSGO_MOTOR_SETTREPAR (FUN_00428ce0): up if the other side, where its point meets the
   *   edge's line, is not lower than it (`climbsUp`), down otherwise. If the motor starts climbing
   *   (`startClimb`): state 4, and going up it asks for ESCALAR_EMPIEZA. If not: IM, and it is over.
   * - 4: once the motor no longer climbs, NM, and it is over (`endClimb`). Meanwhile it asks for
   *   the animation by the motor's phase (FUN_00428260): going up or down the wall (7, 12),
   *   ESCALAR_EMPIEZA if it was not on; getting over the top (8), ESCALAR_FIN; getting down from it
   *   (11), ESCALAR_FIN backwards.
   */
  private stepClimbing(u: Unit, climb: ClimbAction): void {
    const edge = climb.edge!
    if (climb.state === 2) {
      if (u.path.length > 0) return
      const [fx, fy] = climb.foot!
      if (Math.hypot(fx - u.x, fy - u.y) > CLIMB_REACHED) {
        this.endClimb(u, climb, 'IM')
        return
      }
      climb.angle = faceWall(edge)
      u.turnTo = climb.angle
      climb.ticks = CLIMB_TURN_TICKS
      climb.state = 3
      return
    }
    if (climb.state === 3) {
      if (Math.abs(wrap180(u.angle - climb.angle)) >= 0.001 && climb.ticks-- >= 1) return
      u.turnTo = null
      this.requestPose(u, SEQ.walk, 0)
      const up = climbsUp(this.mesh, edge, u.x, u.y, u.z)
      const motor = startClimb(this.mesh, this.climbable, edge, up, u)
      if (!motor) {
        this.endClimb(u, climb, 'IM')
        return
      }
      climb.motor = motor
      climb.state = 4
      if (up) this.requestPose(u, SEQ.climbStart, 1)
      else climb.animating = true
      return
    }
    const m = climb.motor
    if (!m) {
      this.endClimb(u, climb, 'NM')
      return
    }
    if (m.phase === 7 || m.phase === 12) {
      if (!climb.animating) this.requestPose(u, SEQ.climbStart, 1)
      climb.animating = true
    } else if (m.phase === 8 || m.phase === 11) {
      if (climb.animating) this.requestPose(u, SEQ.climbEnd, m.phase === 8 ? 1 : -1)
      climb.animating = false
    } else climb.animating = true
  }

  /**
   * MSGA_ACTUASOBREPUNTO to AuEscalar while it climbs (FUN_00429260 → FUN_00429110): up if the
   * commando is not above the tapped point on the screen, down if it is (`turnClimb`). Called off
   * (down while it still turns to the wall), the motor stops where it is.
   */
  private turnClimbTo(u: Unit, climb: ClimbAction, my: number): void {
    const m = climb.motor
    if (!m || !this.project) return
    const [, uy] = this.project(u.x, u.y, u.z)
    if (turnClimb(m, !(uy < my), u.z) === 'over') climb.motor = null
  }

  /**
   * The motor's tick while it climbs (MotorAliado mode 4, `stepClimb`): the body goes up or down
   * the wall with no physics, and the animation the action asked for plays, from a chain on to the
   * next sequence (ESCALAR_EMPIEZA to ESCALAR_CICLICO). Over, it stands on the sector under it.
   */
  private climbStep(u: Unit, climb: ClimbAction, m: ClimbMotor): void {
    const x0 = u.x
    const y0 = u.y
    const over = stepClimb(m, u)
    u.heading = u.angle
    u.stepDistance = Math.hypot(u.x - x0, u.y - y0)
    if (over) {
      climb.motor = null
      const s = landing(this.mesh, m)
      if (s >= 0) u.sector = s
      this.updateSector(u)
    }
    if (!u.pose) {
      this.idle(u)
      return
    }
    this.playPose(u)
    // A chain plays on into its next sequence (forwards) or back into the one it comes from
    // (backwards, ASSUMPTION), at the same pace.
    const pose = u.pose
    const seq = u.sequences[pose.name]
    if (!seq) return
    if (pose.speed > 0 && seq.to && u.sequences[seq.to] && finished(seq, 0, u.timePos))
      u.pose = { name: seq.to, speed: pose.speed }
    else if (pose.speed < 0 && seq.from && u.sequences[seq.from] && u.timePos <= 0)
      u.pose = { name: seq.from, speed: -pose.speed }
  }

  /**
   * A plain tap on an element the commando can use (FUN_005e0570 → FUN_005de4d0): its current
   * action is replaced by auUsar (action 44), which walks to it, turns to it and touches it
   * (FUN_00432c60: MSG_ACTUASOBRE), as the hand does. It says MV as it starts walking (method 23).
   */
  private startUse(u: Unit, objectId: string): void {
    if (!this.canUse(u.id, objectId) || !u.arbiter) return
    const h = this.standingHouse(objectId)
    const o = h ? null : this.object(objectId)
    if (!h && !o) return
    if (o && u.verb && this.canDiveTo(u, o)) {
      this.startDiveTo(u, u.verb, o)
      return
    }
    if (!this.giveWay(u)) return
    const claim = this.useClaim(u)
    if (!u.arbiter.claim(claim)) {
      u.arbiter.release(claim)
      return
    }
    if (h) {
      // A house's MSGA_POS_SUBIDA is its seat's `.ENTRADA`, its `.XYZENTRADA` (FUN_005392e0).
      const [x, y, z] = h.entry
      const board: [number, number] = [x, y]
      u.use = { state: 2, object: h.id, unit: null, ticks: 0, angle: 0, board, house: true }
      this.say(u, 'MV')
      const sector = locate(this.mesh, x, y, z)
      this.walkTo(u, x, y, false, undefined, sector >= 0 ? sector : undefined)
      return
    }
    if (!o) return
    if (o.ladder?.wall) {
      // MSGA_ESCALA_GET_PUNTOS: the foot of the ladder on its side (FUN_00432720).
      const at = ladderApproach(this.mesh, o.ladder.wall, u.radius, u.z)
      const board: [number, number] = [at.point[0], at.point[1]]
      u.use = { state: 2, object: o.id, unit: null, ticks: 0, angle: 0, board, ladder: true }
      this.say(u, 'MV')
      this.walkTo(u, board[0], board[1], false, undefined, at.sector)
      return
    }
    if (o.craft) {
      const board = this.boardingPoint(u, o)
      if (!board) {
        u.arbiter.release(claim)
        this.say(u, 'IM')
        return
      }
      u.use = { state: 2, object: o.id, unit: null, ticks: 0, angle: 0, board }
      this.say(u, 'MV')
      this.walkTo(u, board[0], board[1], false)
      return
    }
    u.use = { state: 2, object: o.id, unit: null, ticks: 0, angle: 0, board: null }
    if (inReach(u, o)) return
    this.say(u, 'MV')
    this.walkTo(u, o.x, o.y, false)
  }

  /** One tick of auUsar (FUN_00432c60): to the element, and then it touches it. Returns whether it is over. */
  private stepUse(u: Unit, use: UseAction): boolean {
    if (use.house) return this.stepHouse(u, use)
    if (use.ladder) return this.stepLadderUse(u, use)
    if (use.board) return this.stepBoard(u, use, use.board)
    const step = this.stepReach(u, use)
    if (step === 'busy') return false
    const o = this.object(use.object)
    if (step === 'there' && o) this.actOn(u, o)
    return true
  }

  /**
   * auUsar on its way to a ladder (FUN_00432c60), by its state:
   * - 2: walking to the ladder's foot on its side (`ladderApproach`). Once the walk is over (its
   *   "ir a"'s end, `+0x164`): within reach of the ladder (FUN_0055aca0, `inReach`: its body is
   *   the wall's height and more, so from the top too), it stops and turns to it (FUN_00432410:
   *   the angle kept, a counter of 3); then 5. Not within reach, it gives up (method 13).
   * - 5: facing it within 5°, or once the counter has gone below 0, it touches it
   *   (MSG_ACTUASOBRE): the ladder answers (`actOn`).
   * The ladder gone off the map (or off its wall), it gives up. Returns whether it is over.
   */
  private stepLadderUse(u: Unit, use: UseAction): boolean {
    const o = this.object(use.object)
    if (!o?.ladder?.wall || !lying(o)) {
      this.endOrder(u)
      return true
    }
    if (use.state === 2) {
      if (u.path.length > 0) return false
      if (!inReach(u, o)) return true
      this.endOrder(u)
      use.angle = this.angleTo(u, o.x, o.y)
      u.turnTo = use.angle
      use.ticks = 3
      use.state = 5
      return false
    }
    if (Math.abs(u.angle - use.angle) >= 5 && use.ticks-- >= 1) return false
    u.turnTo = null
    this.actOn(u, o)
    return true
  }

  /**
   * MSG_SOY_UNA_ESCALA reaches the commando (FUN_00560bf0): AuEscalar becomes its action
   * (FUN_00560100) and takes the message (FUN_00428f50, state 0): of the ladder's two edges, the
   * one of its side (`ladderStance`), and the commando is put by the ladder on that side, its
   * radius and 0.1 from the wall's line, at its own height; then MSGO_MOTOR_SETTREPAR with the
   * ladder's flag (FUN_00428ce0): up if the other side is not lower, down otherwise. If the motor
   * starts climbing (`startClimb`, which does not ask whether the edge is climbable): state 4, and
   * going up it asks for ESCALAR_EMPIEZA; from then on it is a wall's climb. If not: IM, and it is
   * over. Without AuEscalar, nothing.
   */
  private startLadderClimb(u: Unit, o: WorldObject): void {
    const climb = u.climb
    const wall = o.ladder?.wall
    if (!climb || !wall || !u.arbiter || climb.state === 4) return
    if (!this.giveWay(u)) return
    const claim = this.climbClaim(u)
    if (!u.arbiter.claim(claim)) {
      u.arbiter.release(claim)
      return
    }
    const { edge, point } = ladderStance(wall, u.radius, u.z)
    this.endOrder(u)
    u.turnTo = null
    u.x = point[0]
    u.y = point[1]
    this.updateSector(u)
    Object.assign(climb, idleClimb(climb.walls), { state: 4, ladder: o.id, edge })
    if (u.kit) u.kit.climbing = true
    const up = climbsUp(this.mesh, edge, u.x, u.y, u.z)
    const motor = startClimb(this.mesh, this.climbable, edge, up, u, true)
    if (!motor) {
      this.endClimb(u, climb, 'IM')
      return
    }
    climb.motor = motor
    if (up) this.requestPose(u, SEQ.climbStart, 1)
    else climb.animating = true
  }

  /**
   * MSG_SOY_UN_BARRIL reaches the commando: FUN_00560100 makes AuCogeBarril its action (method 12,
   * FUN_00423740: state 1) and passes it the message (FUN_00423fa0): the barrel in `+0x170`, state
   * 2. Its first tick is the next one. Without AuCogeBarril, nothing.
   */
  private startBarrel(u: Unit, o: WorldObject): void {
    const carry = u.barrel
    if (!carry || !u.arbiter || o.holder !== null) return
    u.arbiter.claim(this.barrelClaim(u))
    carry.state = BARREL.lift
    carry.ticks = 0
    carry.object = o.id
  }

  /**
   * One tick of AuCogeBarril (method 3, FUN_004237a0), by its state; the walk it is on goes on
   * (its "ir a", FUN_0041e4e0):
   * - 2: asks for COGEBARRIL at speed 1 (once, `b` = 3: 3 ticks), counter at 0; then 3.
   * - 3: one more; once they are as many as the animation's (`bicho+0x3d0`), it asks for
   *   LLEVABARRIL, puts the barrel in its container (FUN_00559d60: no longer drawn) and lifts it
   *   with RABC (ESFUERZO.WAV); then 4.
   * - 4: carrying it. A tap on the map walks it there (`apply`); a new action puts it down
   *   (`putDownBarrel`). Going to an element to put it down by it (`+0x174`) is not modelled.
   */
  private stepBarrel(u: Unit, carry: BarrelCarry): void {
    const o = carry.object ? this.object(carry.object) : undefined
    if (carry.state === BARREL.lift) {
      this.requestPose(u, SEQ.liftBarrel, 1)
      carry.ticks = 0
      carry.state = BARREL.lifting
    } else if (carry.state === BARREL.lifting) {
      if (!o || o.holder !== null) {
        this.endBarrel(u, carry)
        return
      }
      carry.ticks++
      if (carry.ticks < Math.trunc(Math.abs(u.sequences[SEQ.liftBarrel]?.duration ?? 0))) return
      this.requestPose(u, SEQ.carryBarrel, 1)
      enterContainer(o, u.id)
      this.sounds.push(BARREL_LIFT_SOUND)
      carry.state = BARREL.carrying
    }
  }

  /**
   * AuCogeBarril's cancel (method 13, FUN_00423ed0), when another action takes its place: it stops
   * walking and, carrying the barrel, puts it down (FUN_00423bd0): first where the obstacles and
   * the characters let it, then where only the ground and the walls do. Nowhere: it says IM and
   * keeps it (returns false). Otherwise (or still lifting it, the barrel not moved from the map)
   * it says NM, lets the animation go and is idle. Returns true when it is not carrying anything.
   */
  private putDownBarrel(u: Unit): boolean {
    const carry = u.barrel
    if (!carry || carry.state === BARREL.idle) return true
    this.endOrder(u)
    const o = carry.object ? this.object(carry.object) : undefined
    if (carry.state === BARREL.carrying && o && o.holder === u.id) {
      if (!this.placeBarrel(u, o, true) && !this.placeBarrel(u, o, false)) {
        this.say(u, 'IM')
        return false
      }
    }
    this.say(u, 'NM')
    this.endBarrel(u, carry)
    return true
  }

  /** AuCogeBarril idle again (state 0): its animation and its claim go. */
  private endBarrel(u: Unit, carry: BarrelCarry): void {
    carry.state = BARREL.idle
    carry.object = null
    carry.ticks = 0
    u.pose = null
    u.arbiter?.release(this.barrelClaim(u))
  }

  /**
   * FUN_00423bd0: for k = 0…31, +11.25°·k and then −11.25°·k from where the commando faces, the
   * first place where the barrel fits (FUN_00559ed0, `solid`: the obstacles and the characters
   * count too). It leaves the container there, shown (FUN_00559ed0 does not hide it); the
   * commando turns by that angle at once (FUN_00616ef0), and RABS (BARRIL.WAV) plays. The motor's
   * MSGO_MOTOR_BORRAFISICA has nothing to clear here. Returns whether it fitted.
   */
  private placeBarrel(u: Unit, o: WorldObject, solid: boolean): boolean {
    for (let k = 0; k < 32; k++) {
      for (const turn of [k * 11.25, -k * 11.25]) {
        const angle = (((u.angle + turn) % 360) + 360) % 360
        const place = this.fitsAt(u, o, angle, solid, false)
        if (!place) continue
        this.putAt(o, place)
        o.shown = true
        u.angle = u.heading = angle
        u.turnTo = null
        this.sounds.push(BARREL_PUT_SOUND)
        return true
      }
    }
    return false
  }

  /** The facing from the unit to a point, degrees. */
  private angleTo(u: Unit, x: number, y: number): number {
    return degrees(Math.atan2(y - u.y, x - u.x))
  }

  /** The graph a floating object is put on: the water's (the divers' map). */
  private waterMesh(): NavMesh {
    this.diveMesh ??= navMeshFor(this.mesh, true)
    return this.diveMesh
  }

  /** Puts an object on the map at the start: on its sector, at its height. */
  private placeObject(o: WorldObject): void {
    if (o.holder !== null) {
      stepObject(o, this.unit(o.holder) ?? null)
      return
    }
    if (o.ladder) {
      const { high, low } = o.ladder.params
      const wall = ladderWall(this.mesh, high, low)
      if (wall) {
        placeLadder(o, wall, locate(this.mesh, wall.x, wall.y, wall.z))
        return
      }
      placeLadder(o, null, -1)
    }
    o.sector = locate(this.mesh, o.x, o.y)
    const s = this.mesh.sectors[o.sector]
    o.z = o.prevZ = s ? sectorZ(s, o.x, o.y) : 0
  }

  /** Gets down or up, with the AGACHARSE transition when its ANM has one. */
  private setCrouched(u: Unit, crouched: boolean): void {
    if (u.crouched === crouched) return
    u.crouched = crouched
    u.running = false
    if (u.sequences[SEQ.crouch]) {
      u.transition = { reverse: !crouched }
      this.setSequence(u, SEQ.crouch)
    }
  }

  private apply(command: Command): void {
    const u = this.unit(command.unit)
    // The dead take no orders (acMuerte has the motor, with nothing to do with it).
    if (!u || u.death) return
    if (u.aboard && command.type !== 'verb') {
      this.aboardOrder(u, u.aboard, command)
      return
    }
    // In a house it does nothing but its patrol (which takes it out), and a commando nothing but
    // its verbs: the one that takes it out (CASA) is all its stack shows.
    if (u.house && command.type !== 'verb') return
    if (command.type === 'verb') {
      this.startVerb(u, command.verb, command.target ?? null)
      return
    }
    if (command.type === 'use') {
      this.startUse(u, command.object)
      return
    }
    if (command.type === 'climb') {
      this.startClimbing(u, command)
      return
    }
    if (command.type === 'climbTurn') {
      if (u.climb?.state === 4) this.turnClimbTo(u, u.climb, command.my)
      return
    }
    const turnTo = u.turnTo
    u.turnTo = null
    if (u.vehicle) {
      this.driveOrder(u, u.vehicle, command)
      return
    }
    if (command.type === 'stop') {
      this.endOrder(u)
    } else if (command.type === 'face') {
      this.endOrder(u)
      u.turnTo = ((command.angle % 360) + 360) % 360
    } else if (command.type === 'crouch') {
      this.setCrouched(u, command.crouched)
    } else if (command.direct) {
      this.gotoOrder(u, command.x, command.y, command.run, command.speed, turnTo)
    } else {
      if (u.sector < 0) return
      // Climbing, a tap is AuEscalar's (`climbTurn`): it does not walk.
      if (u.climb && u.climb.state === 4) return
      // On its way to the wall, the game swallows the tap (and the right button calls the climb
      // off, saying NM). OURS: with no right button, the tap calls it off and the commando walks.
      if (u.climb && u.climb.state !== 0) this.endClimb(u, u.climb, 'NM')
      // Lifting or carrying the barrel, the tap is AuCogeBarril's (its method 4, FUN_00423fa0,
      // takes MSGA_ACTUASOBREPUNTO): it walks there with it, saying MV (method 24), always walking
      // (it passes the point's sector where a run would go: the double tap walks too). Taking or
      // carrying a body, AuGarfio's (FUN_00429e40), which does not run with it either (OURS: nor
      // in the tick before it has it).
      if (
        (u.barrel && u.barrel.state !== BARREL.idle) ||
        (u.grapple && u.grapple.state !== GRAPPLE.idle)
      ) {
        this.say(u, 'MV')
        this.walkTo(u, command.x, command.y, false, undefined, command.sector)
        return
      }
      // auUsar on its way: the tap stops it and the commando walks (INFERRED: the interface
      // cancels its pseudo-verb, FUN_005e0570 state 4).
      if (u.use) this.takeOver(u)
      // While a verb runs, the interface gives the tap to its action (FUN_005e0570: the running
      // verb's action takes MSGA_ACTUASOBREPUNTO). Only the dive walks with it (FUN_004222a0, its
      // "ir a"); the others ignore it: a camouflaged commando stays where it is.
      // The hand walking to its object is cancelled, and the commando walks (OURS: what its
      // method 4 does with the tap has not been read). So is the knife going for its soldier
      // (OURS: ClassAUAcuchillar walks to the point with the knife out, state 2); stabbing (state
      // 5), it ignores the tap.
      if (u.kit?.running === 'MANO') this.cancelVerb(u)
      if (u.kit?.running === 'CUCHILLO' && u.verb?.state !== KNIFE.stab) this.cancelVerb(u)
      // ClassAUManejaItem and AuManejaBomba cannot be cancelled (nor AuManejaCepo turning to its
      // trap): while they run the tap does nothing (OURS: also when the hand started them, outside
      // the interface).
      if (u.verb && u.verb.phase !== 'end' && !this.cancellable(u, u.verb)) return
      const running = u.verb?.phase === 'end' ? null : (u.kit?.running ?? null)
      if (running !== null && running !== 'TRAJEBUZO') return
      // The dive's MSGA_ACTUASOBREPUNTO forgets the raft it was going to (`+0x16c`, `+0x19c`).
      if (running === 'TRAJEBUZO' && u.verb) u.verb.object = null
      // A commando walks with its auGoto (ASSUMPTION: dropped if a higher action has the motor).
      if (u.arbiter && running === null && !u.arbiter.claim(this.gotoClaim(u))) {
        u.arbiter.release(this.gotoClaim(u))
        return
      }
      // FUN_0041e7d0 (method 24 of the walking actions, the dive's too) says MV, not when running.
      if (u.kit && !command.run) this.say(u, 'MV')
      this.walkTo(u, command.x, command.y, command.run, command.speed, command.sector)
    }
  }

  /**
   * A commando walks to the point with its auGoto, saying MV, as a tap on the map sends it
   * (`apply`). Nothing if a higher action has the motor.
   */
  private walkOrder(u: Unit, x: number, y: number): void {
    if (u.arbiter && !u.arbiter.claim(this.gotoClaim(u))) {
      u.arbiter.release(this.gotoClaim(u))
      return
    }
    this.say(u, 'MV')
    this.walkTo(u, x, y, false)
  }

  /**
   * An order to a vehicle's motor: a point is MSGO_MOTOR_GOTO plus MSGO_MOTOR_SETVEL with its
   * speed, if it gives one (straight to it, with no route: a patrol's leg); stopping, or turning
   * on the spot, MSGO_MOTOR_PARAR (OURS: what the vehicles' motor does with MSGO_MOTOR_SETANG has
   * not been read, so it does not turn).
   */
  private driveOrder(u: Unit, v: VehicleState, command: Command): void {
    if (command.type === 'moveTo') {
      vehicleGoTo(v, u, command.x, command.y)
      if (command.speed !== undefined) vehicleSetSpeed(v, command.speed)
      u.destination = [command.x, command.y]
    } else if (command.type === 'stop' || command.type === 'face') {
      vehicleStop(v)
      u.destination = null
    }
  }

  /**
   * One tick of a vehicle: its motor and its simulator (`stepVehicle`) give the step and the
   * turn, the physics moves it (`move`, with its kind's rules), and the motor keeps count of how
   * it went (`settleVehicle`).
   */
  private drive(u: Unit, v: VehicleState): void {
    const step = stepVehicle(v, u)
    u.sound = vehicleSound(v)
    const x0 = u.x
    const y0 = u.y
    const moved = this.move(u, step, this.vehiclePhysics(u, v))
    u.heading = u.angle
    u.stepDistance = Math.hypot(u.x - x0, u.y - y0)
    if (v.drive === 0) u.destination = null
    this.updateSector(u)
    settleVehicle(v, u, moved.step)
  }

  /**
   * How a vehicle goes through the physics' phases (`vehicleRules`): its hull (the `.VOLCOLISION`
   * polygon, turned by its angle), no limit to its step (SimLancha method 16, FUN_0045ec80, does
   * nothing), its centre crossing sectors by its simulator's method 17, and its bumper and
   * method 19 at the walls. OURS: phase 8 (the CHOQ elements) is not run for a hull, as the
   * game's contact of a polygon with a circle or a polygon (FUN_0043db30, FUN_0043ac60) and its
   * correction for a polygonal body (FUN_0043e9d0) have not been read; nor phase 0x10, the others.
   */
  private vehiclePhysics(
    u: { z: number; sector: number; height: number },
    v: VehicleState,
  ): BodyPhysics {
    const rules = vehicleRules(v.kind)
    const mesh = this.mesh
    const shape: BodyShape =
      v.hull.length >= 3
        ? { kind: 'polygon', radius: v.radius, vertices: v.hull }
        : { kind: 'circle', radius: v.radius }
    const behind = (t: WallTouch) => (t.neighbour >= 0 ? mesh.sectors[t.neighbour]! : null)
    // How much higher the ground is behind the edge than in front of it, where the hull touches.
    const rise = (t: WallTouch) => {
      const back = behind(t)
      if (!back) return 0
      const c = t.contact
      const [x, y] =
        'x' in c
          ? [c.x, c.y]
          : c.kind === 'hullSide'
            ? c.a
            : [(t.p[0] + t.q[0]) / 2, (t.p[1] + t.q[1]) / 2]
      return sectorZ(back, x, y) - sectorZ(mesh.sectors[t.sector]!, x, y)
    }
    return {
      shape,
      maxStep: rules.maxStepRadii === null ? null : rules.maxStepRadii * v.radius,
      cross: (a, b) => traceCentre(mesh, a, b, u.sector, rules.enters),
      wall: (x, y, angle) =>
        bodyWallContact(
          mesh,
          x,
          y,
          angle,
          shape,
          locate(mesh, x, y, u.z),
          (t) => rules.stops(behind(t), rise(t), u.height),
          (t, stopped) => {
            if (rules.touchesLand(mesh.sectors[t.sector]!, behind(t))) v.landTouched = true
            if (stopped) v.wallHit = true
          },
        ),
      obstacles: false,
      // The patrol boat's hull meets none on its river (see above); the truck's does on land.
      hullBlocked:
        v.kind === 'car' && v.hull.length >= 3
          ? (x, y, angle) => {
              const a = (angle * Math.PI) / 180
              const cos = Math.cos(a)
              const sin = Math.sin(a)
              const hull = v.hull.map(
                ([hx, hy]) => [x + hx * cos - hy * sin, y + hx * sin + hy * cos] as Point,
              )
              return this.obstacles?.hullOverlaps(hull, u.z, u.height) ?? false
            }
          : undefined,
    }
  }

  /**
   * How a walker goes through the physics' phases: a round body of its radius, a step no longer
   * than that (SimPeaton method 16), its centre crossing only where it can step
   * (`traceSegment`), the walker's bumper at the walls (`walkerWall`) and the CHOQ elements.
   */
  private walkerPhysics(u: Unit): BodyPhysics {
    const mesh = this.meshOf(u)
    return {
      shape: { kind: 'circle', radius: u.radius },
      maxStep: u.radius,
      cross: (a, b) => traceSegment(mesh, a, b, u.z),
      wall: (x, y) => walkerWall(mesh, x, y, u.z, u.radius, locate(mesh, x, y, u.z), u.sector),
      obstacles: true,
    }
  }

  /**
   * The vehicle is where it can be got into and driven: on the map and, the raft, unfolded on
   * the water.
   */
  private drivable(o: WorldObject): boolean {
    if (o.holder !== null || !o.shown || o.removed || this.wrecked(o)) return false
    return o.kind !== 'raft' || o.state === RAFT.afloat
  }

  /**
   * The vehicle is blowing up or blown up (its acExplotaVeh has given way): ClassAcExplotaBase's
   * start (FUN_005018f0, with FUN_00506290) takes it out of the world's lists and sends it
   * MSG_DESACTUAR. OURS: nobody gets into it or drives it any more, and its motor stops.
   */
  private wrecked(o: WorldObject): boolean {
    return o.wreck !== null && o.wreck.state !== RUIN.standing
  }

  /** Its hull (`.VOLCOLISION`), turned by its angle, where it is; null without one. */
  private hullOf(o: WorldObject): Point[] | null {
    const hull = o.craft?.vehicle.hull
    if (!hull || hull.length < 3) return null
    const a = (o.angle * Math.PI) / 180
    const cos = Math.cos(a)
    const sin = Math.sin(a)
    return hull.map(([x, y]) => [o.x + x * cos - y * sin, o.y + x * sin + y * cos] as Point)
  }

  /**
   * The vehicles' hulls (their `.VOLCOLISION` polygons, turned by their angle, where they are),
   * as obstacles the walkers bump into and go round: OURS, for phase 0x10 of the physics (a
   * walker against a polygonal bicho, FUN_0043db30, not read) with what phase 8 does with a CHOQ
   * polygon. They are `dynamic`: lines of sight and of fire go through them, as the game's
   * straight-line test only sees the SEC and the CHOQ. Rebuilt when one moves.
   */
  private placeHulls(): void {
    const hulls: Obstacle[] = []
    for (const o of this.objects) {
      // A wreck stays where it is, solid (OURS).
      if (o.kind === 'raft' || !(this.drivable(o) || (this.wrecked(o) && o.shown))) continue
      const polygon = this.hullOf(o)
      if (!polygon) continue
      hulls.push({
        id: `object:${o.id}`,
        dynamic: true,
        x: o.x,
        y: o.y,
        z: o.z,
        height: o.height,
        polygon,
        radius: o.craft!.vehicle.radius,
      })
    }
    const key = hulls.map((h) => `${h.x},${h.y},${h.polygon![0]}`).join(';')
    if (key === this.hullKey) return
    this.hullKey = key
    const all = [...this.choq, ...hulls]
    this.obstacles = all.length ? new ObstacleField(all) : null
  }

  /**
   * One tick of a vehicle the commandos get into. Its pilot's auUsarVehiculo first (FUN_004349e0):
   * while the vehicle is farther than CRAFT_ARRIVAL from the point, MSGO_MOTOR_GOTO and
   * MSGO_MOTOR_SETVEL again; then MSGO_MOTOR_PARAR, and the order is over. Then the vehicle
   * moves as the boat does (`drive`): its motor and simulator, the physics with its rules, and
   * the reversals.
   */
  private driveCraft(o: WorldObject, c: CraftState): void {
    const v = c.vehicle
    const order = c.order
    if (order) {
      if (Math.hypot(order.x - o.x, order.y - o.y) > CRAFT_ARRIVAL) {
        vehicleGoTo(v, o, order.x, order.y)
        vehicleSetSpeed(v, order.speed)
      } else {
        vehicleStop(v)
        c.order = null
      }
    }
    v.pilot = c.pilot !== null
    const step = stepVehicle(v, o)
    o.sound = vehicleSound(v)
    const body = {
      x: o.x,
      y: o.y,
      z: o.z,
      radius: v.radius,
      height: o.height,
      angle: o.angle,
      blocked: false,
    }
    const moved = this.move(body, step, this.vehiclePhysics(o, v))
    o.x = body.x
    o.y = body.y
    o.angle = body.angle
    const sector = locate(this.mesh, o.x, o.y, o.z)
    if (sector >= 0) {
      o.sector = sector
      o.z = sectorZ(this.mesh.sectors[sector]!, o.x, o.y)
    }
    settleVehicle(v, o, moved.step)
  }

  /**
   * A passenger goes with its vehicle (FUN_00538c60): its point, facing and sector are the
   * vehicle's; it plays its seat's `.ANIMACION` (EMBARCADO: the marine rows as the raft goes, by
   * the distance, as his sequence has an `a`). It is drawn on its seat by the vehicle's
   * acVehDescubierto (FUN_0053b800), which the engine does (`seatPose`).
   */
  private followCraft(u: Unit, aboard: Aboard): void {
    const o = this.object(aboard.craft)
    const seat = o?.craft?.seats[aboard.seat]
    if (!o || !seat) return
    const travelled = Math.hypot(o.x - u.x, o.y - u.y)
    u.x = o.x
    u.y = o.y
    u.z = o.z
    u.angle = o.angle
    u.heading = o.angle
    u.sector = o.sector
    const name = seat.animation && this.seatAnimation(u, o, seat.animation)
    u.pose = name ? { name, speed: 1 } : null
    if (u.pose) this.playPose(u, travelled)
  }

  /**
   * The seat's `.ANIMACION` the passenger plays (null if its ANM has none). At a machine-gun nest
   * that fires, or while its gunner has it fire (acMetrallero's state 5: `+0x7c`, the seat's
   * animation and DISPARAR, CABO's CANONERODISPARAR), the firing one: OURS for a commando at it,
   * whose ANM has `<animation>DISPARA` (MECANIC's CANONERODISPARA).
   */
  private seatAnimation(u: Unit, o: WorldObject, animation: string): string | null {
    const firing = (u.gunner && gunnerFiring(u.gunner)) || (o.nest && nestFiring(o.nest))
    if (firing) {
      const fire = [`${animation}DISPARAR`, `${animation}DISPARA`].find((n) => u.sequences[n])
      if (fire) return fire
    }
    return u.sequences[animation] ? animation : null
  }

  /** The vehicle a passenger is in, with its state. */
  private craftOf(aboard: Aboard): { o: WorldObject; c: CraftState } | null {
    const o = this.object(aboard.craft)
    return o?.craft ? { o, c: o.craft } : null
  }

  /**
   * MSGA_POS_SUBIDA (FUN_00538de0 with the vehicle as it is): where a commando on foot gets into
   * the raft from, the vehicle's radius from its centre, at the first of `shoreCandidates` (round
   * the edges of its sector into land) that lies in a sector the commando can stand on, within
   * 35 in height of it (FUN_00537d70). It does not ask whether the commando fits there. Null:
   * there is none (the raft is not by the shore).
   */
  private boardingPoint(u: Unit, o: WorldObject): [number, number] | null {
    const c = o.craft
    if (c && (c.type & CRAFT_TYPE.raft) === 0) return this.besideHull(u, o, c)
    const sector = this.mesh.sectors[o.sector]
    if (!sector) return null
    const edges = sector.points.flatMap((p, e) => {
      const portal = sector.portals.find((x) => x.edge === e)
      const behind = portal ? this.mesh.sectors[portal.to] : undefined
      if (!behind || !LAND_TYPES.has(behind.typeId)) return []
      return [{ p, q: sector.points[(e + 1) % sector.points.length]! }]
    })
    for (const [x, y] of shoreCandidates(o, edges, o.craft?.vehicle.radius ?? o.radius)) {
      if (this.standsAt(x, y, o.z)) return [x, y]
    }
    return null
  }

  /**
   * The game's MSGA_POS_SUBIDA of a vehicle that is not a raft is its point (FUN_00538de0), and the
   * commando walks to it until it runs into the vehicle. OURS, as a point to walk to: the nearest
   * point of its hull's outline to the commando, its radius + 1 out (the hull is an obstacle);
   * a round vehicle's, its radius out.
   */
  private besideHull(u: Unit, o: WorldObject, c: CraftState): [number, number] {
    const out = u.radius + 1
    const hull = c.vehicle.hull
    if (hull.length < 3) {
      const away = Math.atan2(u.y - o.y, u.x - o.x)
      const d = c.vehicle.radius + out
      return [o.x + Math.cos(away) * d, o.y + Math.sin(away) * d]
    }
    const a = (o.angle * Math.PI) / 180
    const cos = Math.cos(a)
    const sin = Math.sin(a)
    const turned = hull.map(([x, y]) => [o.x + x * cos - y * sin, o.y + x * sin + y * cos] as Point)
    let best: [number, number] = [o.x, o.y]
    let bestD = Infinity
    turned.forEach((p, k) => {
      const [x, y] = closestOnSegment([u.x, u.y], p, turned[(k + 1) % turned.length]!)
      const d = Math.hypot(u.x - x, u.y - y)
      if (d >= bestD) return
      bestD = d
      // Out along the edge's outward normal (the hull's vertices go round either way).
      const q = turned[(k + 1) % turned.length]!
      let nx = q[1] - p[1]
      let ny = p[0] - q[0]
      const len = Math.hypot(nx, ny) || 1
      nx /= len
      ny /= len
      if ((x - o.x) * nx + (y - o.y) * ny < 0) {
        nx = -nx
        ny = -ny
      }
      best = [x + nx * out, y + ny * out]
    })
    return best
  }

  /** (x, y) lies in a sector a walker can stand on, within 35 in height of `z` (FUN_00537d70). */
  private standsAt(x: number, y: number, z: number, mesh: NavMesh = this.mesh): boolean {
    const s = mesh.sectors[locate(mesh, x, y, z)]
    return !!s?.walkable && Math.abs(sectorZ(s, x, y) - z) <= 35
  }

  /**
   * auUsar on its way to a vehicle: once the walk is over near the boarding point, it gets in
   * (`board`); if the walk ended elsewhere it gives up saying NM (OURS: it could not get there, as
   * the game's walks say when they fail); if the vehicle can no longer be got into, silently.
   * Returns whether it is over.
   */
  private stepBoard(u: Unit, use: UseAction, point: [number, number]): boolean {
    const o = this.object(use.object)
    if (!o?.craft || !lying(o) || !this.canBoard(u, o, o.craft)) {
      this.endOrder(u)
      return true
    }
    if (u.path.length > 0) return false
    if (Math.hypot(point[0] - u.x, point[1] - u.y) <= BOARD_REACH + u.radius)
      this.board(u, o, o.craft)
    else this.say(u, 'NM')
    return true
  }

  /**
   * auUsar on its way into a house: once the walk is over near its door (OURS, as `stepBoard`; the
   * game's acUsaHab acts when it touches the house, MSGA_COLISION_DINAMICA), it asks for the door
   * (MSGA_CASA_GET_IN, which opens it) and waits HOUSE_DOOR ticks (its state 3, FUN_00538c00);
   * then it goes in (`enterHouse`). If the walk ended elsewhere it gives up saying NM; if the house
   * can no longer be gone into (it fell, it is full), silently. Returns whether it is over.
   */
  private stepHouse(u: Unit, use: UseAction): boolean {
    const h = this.standingHouse(use.object)
    if (!h || !this.canEnter(u, h)) {
      this.endOrder(u)
      return true
    }
    if (use.state === 2) {
      if (u.path.length > 0) return false
      if (Math.hypot(h.entry[0] - u.x, h.entry[1] - u.y) > BOARD_REACH + u.radius) {
        this.say(u, 'NM')
        return true
      }
      use.state = 3
      use.ticks = HOUSE_DOOR
      return false
    }
    if (use.ticks > 0) {
      use.ticks--
      return false
    }
    this.enterHouse(u, h)
    return true
  }

  /**
   * Into the house (FUN_00538530, as into a vehicle; a patrol's link too, `linkEnter`): it stops,
   * is out of the world (not drawn, not seen, not solid: `bicho+0x138`, out of the lists of
   * collisions and of sight) where it stands, and a commando's stack shows only the verb that
   * takes it out (CASA, ours), standing.
   */
  private enterHouse(u: Unit, h: HouseInit): void {
    this.endOrder(u)
    u.arbiter?.release(this.gotoClaim(u))
    u.house = h.id
    u.unlisted = true
    u.running = false
    u.turnTo = null
    u.path = []
    u.destination = null
    if (u.kit) {
      u.crouched = false
      u.kit.aboard = { element: h.id, exit: 'CASA', allowed: [] }
      setPosture(u.kit, false)
    }
  }

  /**
   * Out of the house at (x, y, z) (FUN_005388a0; a patrol's link, `linkLeave`): back in the world
   * and shown, its stack back.
   */
  private leaveHouse(u: Unit, [x, y, z]: readonly [number, number, number]): void {
    Object.assign(u, { x, y, z, prevX: x, prevY: y, prevZ: z, house: null, unlisted: false })
    u.path = []
    u.destination = null
    this.updateSector(u)
    if (u.kit) u.kit.aboard = null
  }

  /**
   * CASA (ours), the verb that takes a commando out of its house: MSGA_PUEDO_BAJAR, which in a
   * house (FUN_0053a470 → FUN_005377f0) puts it where its seat's `.SALIDA` (the house's
   * `.XYZSALIDA`) lies in a sector, asks for the door (MSGA_CASA_GET_OUT) and waits HOUSE_DOOR
   * ticks, still in (its state 4, FUN_00538c30); then it is out (`leaveHouse`). Without a sector
   * there, the game does nothing: OURS, it says IM and stays in. Returns whether the verb is over.
   */
  private stepHouseExit(u: Unit, action: VerbAction): boolean {
    const h = this.standingHouse(u.house)
    if (!h) {
      endVerbAction(action, 'IM')
      return true
    }
    if (action.state === 0) {
      const [x, y, z] = h.exit
      const sector = locate(this.mesh, x, y, z)
      if (sector < 0) {
        endVerbAction(action, 'IM')
        this.say(u, 'IM')
        return true
      }
      Object.assign(u, { x, y, prevX: x, prevY: y, sector })
      u.z = u.prevZ = sectorZ(this.mesh.sectors[sector]!, x, y)
      action.state = 4
      action.ticks = HOUSE_DOOR
      return false
    }
    if (action.ticks > 0) {
      action.ticks--
      return false
    }
    this.leaveHouse(u, [u.x, u.y, u.z])
    endVerbAction(action)
    return true
  }

  /**
   * The commando gets in (FUN_00537670 picks its seat, `chooseSeat`; FUN_00538530 puts it in): it
   * stops, leaves the world's lists of collisions (MOTOR_BORRAFISICA), is hidden and drawn on its
   * seat; its stack shows the verb to get out. A newcomer that drives takes the driver's seat from
   * a passenger without the skill (MSGA_INTERCAMBIA_POS). The raft's MSGO_ENTRAOSALE_DE_HABITACULO
   * tells its motor whether somebody drives (`VehicleState.pilot`). With acVehDescubierto, an open
   * vehicle, its passengers are left in the soldiers' sight (ASSUMPTION: the game keeps them in
   * its lists 8 and 0x10 when the vehicle's flags have 0x10; which action sets it has not been
   * read). With CHIVABANDO the vehicle takes the passenger's side (MSGA_ENTRA_EN_HABITACULO,
   * `sideOnEntry`).
   */
  private board(u: Unit, o: WorldObject, c: CraftState): void {
    const choice = chooseSeat(c, u.rider?.skills ?? 0)
    if (!choice) return
    this.endOrder(u)
    u.arbiter?.release(this.gotoClaim(u))
    if (choice.swap) {
      const other = this.unit(choice.swap)
      if (other?.aboard) {
        other.aboard.seat = choice.seat
        c.occupants[choice.seat] = other.id
      }
      c.occupants[0] = u.id
      u.aboard = { craft: o.id, seat: 0, pilot: true }
    } else {
      c.occupants[choice.seat] = u.id
      u.aboard = { craft: o.id, seat: choice.seat, pilot: choice.pilot }
    }
    if (u.aboard.pilot) c.pilot = u.id
    sideOnEntry(c, u.side)
    u.running = false
    u.crouched = false
    u.turnTo = null
    // A closed vehicle hides its passengers from the soldiers' sight (FUN_005375c0: out of the
    // lists 8 and 0x10).
    if (!c.open) u.unlisted = true
    if (u.kit) {
      u.kit.aboard = {
        element: o.id,
        exit:
          (c.type & CRAFT_TYPE.raft) !== 0
            ? 'BARCA'
            : (c.type & CRAFT_TYPE.staticGun) !== 0
              ? 'NIDO'
              : 'CAMION',
        allowed: [
          ...((o.masks.use & DIVE_OUT_USE) !== 0 ? (['TRAJEBUZO'] as const) : []),
          ...(c.canShoot ? (['MIRILLA'] as const) : []),
        ],
      }
      setPosture(u.kit, false)
    }
    this.followCraft(u, u.aboard)
    u.prevX = u.x
    u.prevY = u.y
    u.prevZ = u.z
  }

  /**
   * An order to a commando in a vehicle (auUsarVehiculo's method 4): a tap on the map makes its
   * pilot drive there (`+0x58`, at `.NORMALVEL`; a run, at `.FASTVEL`); stopping stops it. A
   * passenger's taps, and anything else, do nothing.
   */
  private aboardOrder(u: Unit, aboard: Aboard, command: Command): void {
    const craft = this.craftOf(aboard)
    if (!craft || !aboard.pilot) return
    const { c, o } = craft
    // At a machine-gun nest, auUsarVehiculo's tap (FUN_004340c0, the habitáculo's flags 5) is
    // MSGA_TORRETA_APUNTA to the nest: it turns there and fires a burst.
    if (o.nest) {
      if (command.type === 'moveTo') {
        const sector = locate(this.mesh, command.x, command.y, o.z)
        const z = sector >= 0 ? sectorZ(this.mesh.sectors[sector]!, command.x, command.y) : o.z
        nestFire(o.nest, [command.x, command.y, z])
      }
      return
    }
    // A patrol's messages go straight to the motor of the vehicle it is in (FUN_005163f0:
    // MSGO_MOTOR_GOTO + MSGO_MOTOR_SETVEL; MSGO_MOTOR_PARAR to turn), not through auUsarVehiculo.
    if (command.type === 'moveTo' && command.direct) {
      c.order = null
      vehicleGoTo(c.vehicle, o, command.x, command.y)
      if (command.speed !== undefined) vehicleSetSpeed(c.vehicle, command.speed)
      return
    }
    if (command.type === 'moveTo')
      c.order = { x: command.x, y: command.y, speed: command.run ? c.fastSpeed : c.normalSpeed }
    else if (command.type === 'stop') {
      c.order = null
      vehicleStop(c.vehicle)
    }
  }

  /**
   * auUsarVehiculo gives way to the verb that gets out (method 10, FUN_004334c0): its pilot stops
   * the vehicle (MSGO_MOTOR_PARAR). The diving suit does the same (FUN_00433800).
   */
  private startExit(u: Unit, aboard: Aboard): void {
    const craft = this.craftOf(aboard)
    if (craft && aboard.pilot) {
      craft.c.order = null
      vehicleStop(craft.c.vehicle)
    }
  }

  /**
   * Getting out (auUsarVehiculo method 11, FUN_00433f60): it waits until the vehicle is still
   * (MSGO_MOTOR_GETVEL under CRAFT_STILL); then MSGA_PUEDO_BAJAR (FUN_0053a0d0) looks for where
   * (`exitPoint`). Found, it gets out there (FUN_005388a0); not found, it stays in and says IM
   * (OURS: MSGA_PUEDO_SALIR, FUN_00538790, only acts on the houses' habitáculos). With the diving
   * suit (FUN_00433800, MSG_PON_A_BUCEAR) it gets out onto the water and dives. Returns whether
   * the verb is over.
   */
  private stepExit(u: Unit, action: VerbAction): boolean {
    if (u.house && action.verb === 'CASA') return this.stepHouseExit(u, action)
    const aboard = u.aboard
    const craft = aboard && this.craftOf(aboard)
    if (!aboard || !craft) {
      endVerbAction(action)
      return true
    }
    const last = craft.c.vehicle.lastStep
    if (Math.hypot(last.dx, last.dy) >= CRAFT_STILL) return false
    const dive = action.verb === 'TRAJEBUZO'
    const point = this.exitPoint(u, aboard, craft, dive)
    if (!point) {
      endVerbAction(action, 'IM')
      this.say(u, 'IM')
      return true
    }
    this.leaveCraft(u, aboard, false, point)
    if (!dive) {
      endVerbAction(action)
      return true
    }
    // MSG_PON_A_BUCEAR: ClassAuBucear starts on the water (`startDive`, without asking for
    // shallow water: it is already in it).
    u.diving = true
    u.unlisted = !u.seen
    u.pose = u.sequences[SEQ.dive] ? { name: SEQ.dive, speed: 1 } : null
    u.sound = DIVE_SOUND
    this.say(u, 'NM')
    action.phase = 'hold'
    return false
  }

  /**
   * FUN_00539400: where a passenger gets out, 2·its radius + the vehicle's from the centre (past a
   * polygonal hull, `pastHull`, two of its radii beyond it): the
   * first of `exitCandidates` (its seat's `.ANGULOSALIDA` first) that lies in a sector within 35
   * in height (FUN_00537d70) where the commando fits among the others (the physics' phase 0x10,
   * FUN_00440d90); with `.SALIDAATIERRA`, the shore first (FUN_00538de0). OURS: the sector has to
   * be one the commando can stand on (deep water is not), or, diving out, one of water.
   */
  private exitPoint(
    u: Unit,
    aboard: Aboard,
    { o, c }: { o: WorldObject; c: CraftState },
    dive: boolean,
  ): { point: [number, number, number]; sector: number } | null {
    const mesh = dive ? this.waterMesh() : this.mesh
    const d = 2 * u.radius + c.vehicle.radius
    const seat = c.seats[aboard.seat]
    const hull = c.vehicle.hull
    const candidates = exitCandidates(o, o.angle, seat?.exitAngle ?? null, d).map(
      ([x, y]): [number, number] => {
        if (hull.length < 3) return [x, y]
        const [dx, dy] = pastHull(hull, o.angle, x - o.x, y - o.y, 2 * u.radius)
        return [o.x + dx, o.y + dy]
      },
    )
    if (c.toLand && !dive) {
      const shore = this.boardingPoint(u, o)
      if (shore) candidates.unshift(shore)
    }
    for (const [x, y] of candidates) {
      if (!this.standsAt(x, y, o.z, mesh)) continue
      const sector = locate(mesh, x, y, o.z)
      if (dive && !mesh.sectors[sector]!.water) continue
      const z = sectorZ(mesh.sectors[sector]!, x, y)
      if (this.unitAt(x, y, z, u)) continue
      return { point: [x, y, z], sector }
    }
    return null
  }

  /**
   * Whether this commando sits at a machine-gun nest's gun: a tap on the map is its
   * MSGA_TORRETA_APUNTA (`aboardOrder`), not a point to walk to.
   */
  atGun(unitId: string): boolean {
    const u = this.unit(unitId)
    const aboard = u?.aboard
    if (!u?.kit || u.death || !aboard?.pilot) return false
    return this.object(aboard.craft)?.nest != null
  }

  /** Another character, on the map and solid, overlaps a commando's body at (x, y, z). */
  private unitAt(x: number, y: number, z: number, u: Unit): boolean {
    return this.units.some((other) => {
      if (other === u || !this.isSolid(other)) return false
      const reach = other.radius + u.radius
      if ((other.x - x) ** 2 + (other.y - y) ** 2 >= reach * reach) return false
      return other.z <= z + u.height && z < other.z + other.height
    })
  }

  /**
   * Out of the vehicle (FUN_005388a0): its seat is free, a pilot leaves it without a driver
   * (stopped), the vehicle's side may go back (`sideOnExit`), it is back in the lists and shown, standing at `place` (or where the vehicle is,
   * when it dies in it and there is nowhere else: OURS), facing as the vehicle does.
   */
  private leaveCraft(
    u: Unit,
    aboard: Aboard,
    dying: boolean,
    place?: { point: [number, number, number]; sector: number },
  ): void {
    const craft = this.craftOf(aboard)
    if (craft) {
      const { c } = craft
      if (c.occupants[aboard.seat] === u.id) c.occupants[aboard.seat] = null
      if (c.pilot === u.id) {
        c.pilot = null
        c.order = null
        vehicleStop(c.vehicle)
      }
      // MSGA_SALIDA_DE_HABITACULO: empty, with NOSIGUECHIVANDO, back to its own side; a nest's
      // burst is over.
      sideOnExit(c)
      if (craft.o.nest) nestEmptied(craft.o.nest)
      place ??= this.exitPoint(u, aboard, craft, false) ?? undefined
    }
    u.aboard = null
    if (u.kit) u.kit.aboard = null
    u.pose = null
    u.unlisted = false
    if (place) {
      ;[u.x, u.y, u.z] = place.point
      u.sector = place.sector
    } else if (!dying) return
    u.prevX = u.x
    u.prevY = u.y
    u.prevZ = u.z
    u.path = []
    u.destination = null
  }

  /** Whether the diving suit can take the passenger out (auUsarVehiculo method 17, FUN_00434c70). */
  private canDiveOut(aboard: Aboard): boolean {
    const o = this.object(aboard.craft)
    return o !== undefined && (o.masks.use & DIVE_OUT_USE) !== 0
  }

  /**
   * Where an object's wake comes out (FUN_005225a0): as a unit's, on deep water, and only on the
   * map.
   */
  private objectWakeEmitter(o: WorldObject): readonly [number, number] | null {
    if (!this.project || o.holder !== null || !o.shown) return null
    if (this.mesh.sectors[o.sector]?.typeId !== DEEP_WATER) return null
    const [x, y] = this.project(o.x, o.y, o.z)
    return [Math.trunc(x), Math.trunc(y)]
  }

  /**
   * Whether the unit's motor has reported the point reached (MSGA_MOTOR_PUNTOALCANZADO, which
   * acPatrulla takes when its point is the leg's, FUN_00517cd0): a vehicle's, when it stopped
   * nearer than its speed (`stepVehicle`); a walker's, when its GOTO to the point was the last
   * one it reported reached (MotorAndante, `gotoOrder`, `seekGoto`).
   */
  arrivedAt(u: Unit, x: number, y: number): boolean {
    // In a vehicle, the patrol hears the vehicle's motor (it sent it the point).
    const v = u.vehicle ?? (u.aboard && this.craftOf(u.aboard)?.c.vehicle)
    if (v) {
      const reached = v.reached
      return reached !== null && reached[0] === x && reached[1] === y
    }
    const reached = u.goto.reached
    return reached !== null && reached[0] === x && reached[1] === y
  }

  /** In a vehicle or a house (`bicho+0x138`), as acPatrulla asks. */
  inside(u: Unit): boolean {
    return u.aboard !== null || u.house !== null
  }

  /**
   * acPatrulla's link to get into an element (FUN_00516230): the element of the point's `.CONT`
   * (a vehicle the unit can get into, or a house) within LINK_REACH of it answers MSGA_PUEDO_SUBIR
   * with where to go to get in: a vehicle's boarding point (`boardingPoint`), a house's
   * `.XYZENTRADA`. Null: none, too far, or no seat for it.
   */
  linkEntry(u: Unit, name: string): { point: [number, number]; house: boolean } | null {
    const o = this.object(name)
    const h = this.standingHouse(name)
    const at = o ?? (h && { x: h.entry[0], y: h.entry[1] })
    if (!at || (u.x - at.x) ** 2 + (u.y - at.y) ** 2 >= LINK_REACH * LINK_REACH) return null
    if (o?.craft) {
      if (!u.rider || !this.drivable(o) || !chooseSeat(o.craft, u.rider.skills)) return null
      const point = this.boardingPoint(u, o)
      return point && { point, house: false }
    }
    return h ? { point: [h.entry[0], h.entry[1]], house: true } : null
  }

  /**
   * Getting into the element of a link once on its way (acUsaHab, as the point the link gave is
   * reached: OURS, within reach of it, as a commando's `stepBoard`): it boards the vehicle or goes
   * into the house. Returns whether it is in.
   */
  linkEnter(u: Unit, name: string, point: readonly [number, number]): boolean {
    if (this.inside(u)) return true
    if (Math.hypot(point[0] - u.x, point[1] - u.y) > BOARD_REACH + u.radius) return false
    const o = this.object(name)
    if (o?.craft) {
      this.board(u, o, o.craft)
      return u.aboard !== null
    }
    const h = this.standingHouse(name)
    if (!h || this.houseFull(h)) return false
    this.enterHouse(u, h)
    return true
  }

  /**
   * acPatrulla's link out (FUN_00516070): MSGO_MOTOR_PARAR to the vehicle it is in, unless the
   * point has `.CASA`.
   */
  linkStop(u: Unit, house: boolean): void {
    const craft = u.aboard && this.craftOf(u.aboard)
    if (craft && !house) {
      craft.c.order = null
      vehicleStop(craft.c.vehicle)
    }
  }

  /**
   * MSGA_PUEDO_BAJAR (FUN_0053a0d0), which acPatrulla asks every tick of its link out: out of the
   * vehicle where `exitPoint` finds room (without waiting for it to stop: only auUsarVehiculo
   * does), or out of the house at its `.XYZSALIDA`. Returns whether it got out.
   */
  linkLeave(u: Unit): boolean {
    if (u.aboard) {
      const craft = this.craftOf(u.aboard)
      const place = craft && this.exitPoint(u, u.aboard, craft, false)
      if (!place) return false
      this.leaveCraft(u, u.aboard, false, place)
      return true
    }
    const h = this.standingHouse(u.house)
    if (!h) return false
    this.leaveHouse(u, h.exit)
    return true
  }

  /**
   * A route to the point for the unit, as a walking order gives it. Without a route, or with the
   * goal already under its feet, the order ends. The goal's sector is the one the point lies in,
   * unless `sector` gives it (FUN_0048d910 takes it as an argument).
   */
  private walkTo(
    u: Unit,
    x: number,
    y: number,
    run: boolean,
    speed?: number,
    sector?: number,
  ): void {
    this.dropGoto(u)
    const route = findPath(this.meshOf(u), [u.x, u.y], u.sector, [x, y], sector)
    // Without a route the game has already emptied the follower (FUN_0048d1c0): the previous
    // order is gone too.
    if (!route || Math.hypot(route.goal[0] - u.x, route.goal[1] - u.y) < ARRIVED_DISTANCE) {
      this.endOrder(u)
      return
    }
    u.route = route
    u.destination = [route.goal[0], route.goal[1]]
    u.path = route.points.map((p) => [p[0], p[1]] as Point)
    u.routeIndex = 0
    u.leg = -1
    u.grid = null
    u.follower = freshFollower()
    // The game only takes the run flag when the character is not crouched (FUN_0041e7d0).
    u.running = run && !u.crouched
    u.orderSpeed = speed ?? null
  }

  /**
   * The unit's tick: its motor says what it wants (the order's step, the turn it was told, or
   * nothing), then its pedestrian simulator goes through the first pass of the physics
   * (`walkerStep`). Returns whether it did: those are the ones the contacts' pass corrects and the
   * simulator's end of tick closes (`closePhysics`).
   */
  private update(u: Unit): boolean {
    u.stepDistance = 0
    // In a vehicle it goes with it (`followCraft`, once the vehicles have moved); in a house it
    // is out of the world.
    if (u.aboard || u.house) {
      u.sim = freshWalkerSim()
      return false
    }
    if (u.vehicle || u.climb?.motor) {
      // A boat has its own simulator; a climber is moved by the climbing motor (OURS: with no
      // physics, `climbStep`). OURS: the pedestrian's simulator is left at rest.
      if (u.vehicle) this.drive(u, u.vehicle)
      else this.climbStep(u, u.climb!, u.climb!.motor!)
      u.sim = freshWalkerSim()
      this.countStall(u, false)
      return false
    }
    const motor: MotorStep = { dx: 0, dy: 0, turn: 0, facing: false, route: false }
    let walking = false
    if (u.held) {
      // Stopped by an action this tick: it stands, with its order kept.
      u.held = false
      this.idle(u, motor)
    } else if (u.transition) this.updateTransition(u)
    else if (u.path.length > 0) {
      walking = true
      this.walk(u, motor)
    } else this.idle(u, motor)
    // The end of MotorAndante's method 16 (FUN_00449ed0), whatever its state: more than 11 ticks
    // after it last drove round something, it no longer remembers it.
    if (this.tick - u.goto.round.tick > 11) u.goto.round.mode = 0
    // Out of the physics' list (camouflaged, a body) the physics does not move it at all
    // (FUN_004406a0 goes through that list, nor does its method 10 count). OURS: its simulator
    // is left at rest.
    if (!this.inPhysics(u)) {
      u.sim = freshWalkerSim()
      return false
    }
    this.walkerStep(u, motor, walking)
    return true
  }

  /**
   * FUN_00435d80, each tick: a tick is stuck when no attempt of the step was valid, or when the
   * motor asked to move and the corrected step is nothing (under 0.01 long and 0.01° of turn).
   * After more than STALL_TICKS stuck ticks (with no more than FREE_TICKS free ones in between)
   * the simulator stops (its velocity to nothing) and the motor gives up (FUN_004441a0): it stops
   * with its point pending, which sends MSGA_MOTOR_DESTINOINALCANZABLE to the route follower
   * (FUN_004421c0).
   */
  private countStall(u: Unit, stuck: boolean): void {
    if (stuck) u.stall.stuck++
    else u.stall.free++
    if (u.stall.stuck > STALL_TICKS) {
      u.stall = { stuck: 0, free: 0 }
      u.sim.vx = 0
      u.sim.vy = 0
      if (u.goto.pending) this.gotoStalled(u)
      else this.unreachable(u)
    }
    if (u.stall.free > FREE_TICKS) u.stall = { stuck: 0, free: 0 }
  }

  /**
   * The third pass of the physics (FUN_004406a0): each simulator's method 10 (FUN_00461c90 →
   * FUN_00435d80) keeps its velocity, contacts' corrections included, as the last one, and
   * counts the stuck ticks.
   */
  private closePhysics(walkers: readonly Unit[]): void {
    for (const u of walkers) this.countStall(u, closeWalkerTick(u.sim, u.blocked))
  }

  /**
   * The route follower on MSGA_MOTOR_DESTINOINALCANZABLE (FUN_0048e890): along the route, a local
   * search with no obstacle, ending the order if it fails; on the cells of a local search, the
   * order ends (FUN_0048d750).
   */
  private unreachable(u: Unit): void {
    if (u.path.length === 0) return
    // The motor is stopped: the follower has to give it the point again.
    u.leg = -1
    u.follower.messages++
    if (u.grid || !u.route || !this.localSearch(u, null)) this.endOrder(u)
  }

  private updateTransition(u: Unit): void {
    const seq = u.sequences[SEQ.crouch]
    u.timePos += 1
    if (!seq || finished(seq, 0, u.timePos)) {
      u.transition = null
      this.setSequence(u, u.crouched ? SEQ.crawl : SEQ.idle)
      return
    }
    const frame = frameAt(u.timePos, seq.duration, seq.frames, false)
    u.frame = u.transition?.reverse ? seq.frames - 1 - frame : frame
  }

  /**
   * One tick of an order: the route follower gives the motor its point (FUN_0048e790), and the
   * motor drives to it. A point of the route between two sectors is driven to in sub-state 3
   * (`seekSector`): it counts as reached as soon as the unit is in the next sector. The
   * destination and the cells of a local search are driven to in sub-state 2 (`seekPoint`): the
   * unit has to come within 1 of them. What the motor asks goes in `motor`; the simulator moves
   * the unit (`walkerStep`).
   */
  private walk(u: Unit, motor: MotorStep): void {
    if (u.goto.pending) {
      this.seekGoto(u, motor)
      return
    }
    if (!u.grid && u.route && !this.follow(u)) return
    if (u.path.length === 0) return
    const [px, py] = u.path[0]!
    // The follower ends an order once the unit has been on the point it was given for more than
    // 8 ticks, counted over the whole route or local search (`[5]`, reset only by a new route or
    // search).
    if ((px - u.x) ** 2 + (py - u.y) ** 2 < 0.0001 && ++u.follower.onTarget > 8) {
      this.endOrder(u)
      return
    }
    const crossing = !u.grid && u.route !== null && u.routeIndex < u.route.sectors.length - 1
    if (crossing) this.seekSector(u, motor)
    else this.seekPoint(u, motor)
  }

  /**
   * The route follower's point for this tick (FUN_0048daa0). From the last sector, the
   * destination (motor method 21). Otherwise the crossing into the next sector of the route
   * (motor method 22, FUN_00443d70): the motor takes it only if the unit's sector has an edge into
   * that next sector, and it then heads for the point as seen from where the unit is. If not,
   * the follower looks for the unit's sector further on in the route and takes the crossing out
   * of it; failing that, on the first leg it searches a new route from where the unit is
   * (FUN_0048d1c0), and otherwise the order ends (FUN_0048d750).
   */
  private follow(u: Unit, recover = true): boolean {
    const route = u.route!
    const n = route.sectors.length
    const r = u.routeIndex
    if (r >= n - 1) {
      u.path = [route.goal]
      return true
    }
    // The motor already has this point: method 22 leaves it as it is.
    if (u.leg === r) return true
    const next = route.sectors[r + 1]!
    if (u.sector >= 0 && this.meshOf(u).sectors[u.sector]!.neighbours.includes(next)) {
      const [px, py] = route.points[r]!
      u.leg = r
      u.path = route.points.slice(r)
      u.heading = degrees(Math.atan2(py - u.y, px - u.x))
      return true
    }
    if (recover) {
      for (let i = r + 1; i < n; i++) {
        if (route.sectors[i] !== u.sector) continue
        u.routeIndex = i
        if (this.follow(u, false)) return true
        break
      }
      if (u.routeIndex === 0 && u.sector >= 0) {
        const again = findPath(this.meshOf(u), [u.x, u.y], u.sector, route.goal)
        if (again) {
          u.route = again
          u.routeIndex = 0
          u.leg = -1
          u.follower.onTarget = 0
          if (this.follow(u, false)) return true
        }
      }
    }
    this.endOrder(u)
    return false
  }

  /**
   * The motor walking to a point it has to reach (FUN_00442a60, sub-state 2): the destination or
   * a cell. A point less than 1 away is reached: the motor reports it and asks for nothing this
   * tick (the simulator still carries the unit on, `walkerStep`); the next point comes on the next
   * tick. Reached, the motor turns phase 4 on again (FUN_00460980(0xff, 0)) and stops (state 0).
   * Without a route (a walking action going straight to an element in its sector, `chase`), the
   * point is reached nearer than GOTO_REACH. The soldiers' direct orders are their own motor's
   * (`seekGoto`). Within four steps of the point
   * it asks for equal steps that end on it; in water (sector types 1 and 3) at half that. The
   * simulator speeds up to them, so the unit does not land on the point.
   *
   * The step always goes straight to the point. The facing is apart: the motor asks for the whole
   * turn to `heading` (half of it in water) and the simulator clamps it to 45° a tick
   * (`walkerStep`, SimPeaton method 16). The follower gives the point again every
   * tick (method 21 → method 20, FUN_00443b30), which sets `heading` to the direction to it; the
   * motor's own rule (keep `heading` once within √1.5 radii, FUN_00442a60) changes nothing then.
   */
  private seekPoint(u: Unit, motor: MotorStep): void {
    const [px, py] = u.path[0]!
    const d2 = (px - u.x) ** 2 + (py - u.y) ** 2
    if (d2 < (u.route ? 1 : GOTO_REACH * GOTO_REACH)) {
      this.pointReached(u)
      if (u.path.length === 0) u.running = false
      return
    }
    motor.route = u.route !== null || u.grid !== null
    const d = Math.sqrt(d2)
    u.heading = degrees(Math.atan2(py - u.y, px - u.x))
    let turn = wrap180(u.heading - u.angle)
    let v = baseSpeed(u)
    if (d2 < ARRIVAL_TICKS * ARRIVAL_TICKS * v * v) v = d / Math.ceil(d / v)
    if (this.slowedByWater(u)) {
      v *= WATER_SPEED_FACTOR
      turn *= WATER_SPEED_FACTOR
    }
    const k = Math.min(v, d) / d
    motor.dx = (px - u.x) * k
    motor.dy = (py - u.y) * k
    motor.turn = turn
  }

  /**
   * MSGO_MOTOR_GOTO to the soldiers' motor (MotorAndante method 20, FUN_00448710), with
   * MSGO_MOTOR_SETVEL when the order gives a speed: the motor's speed is its own again
   * (`+0x58 = +0x8c`) unless one is given. The same point again while it is walking to it or
   * going round on the way (`+0x78`, not along a route: `going`) changes nothing else, so the
   * go-round goes on. Otherwise a point nearer than GOTO_REACH (`+0x88` = 4, squared) is reported
   * reached at once (MSGA_MOTOR_PUNTOALCANZADO) and the motor goes on as it was, a turn in place
   * included. A farther one is the new objective and target (`+0xa0`, `+0x60`, not intermediate),
   * the motor faces it (`+0x5c`) and walks (state 3, sub-state 1); a point other than the last
   * objective forgets the go-round it remembers (`+0xb4`).
   */
  private gotoOrder(
    u: Unit,
    x: number,
    y: number,
    run: boolean,
    speed: number | undefined,
    turnTo: number | null,
  ): void {
    const m = u.goto
    u.running = run && !u.crouched
    u.orderSpeed = speed ?? null
    const same = m.objective[0] === x && m.objective[1] === y
    if (same && this.going(u)) return
    if ((x - u.x) ** 2 + (y - u.y) ** 2 < GOTO_REACH * GOTO_REACH) {
      m.reached = [x, y]
      u.turnTo = turnTo
      return
    }
    m.objective = [x, y]
    m.target = [x, y]
    m.intermediate = false
    m.pending = true
    m.reached = null
    if (!same) m.round.mode = 0
    m.round.active = false
    u.heading = degrees(Math.atan2(y - u.y, x - u.x))
    u.route = null
    u.destination = [x, y]
    u.path = [[x, y]]
    u.leg = -1
    u.grid = null
    u.follower = freshFollower()
  }

  /** A GOTO is under way: walking to its point or going round on the way (`+0x9c`). */
  private going(u: Unit): boolean {
    return u.goto.pending && u.path.length > 0
  }

  /** Another kind of order replaces the GOTO (the motor leaves state 3, sub-state 1). */
  private dropGoto(u: Unit): void {
    u.goto.pending = false
    u.goto.round.active = false
  }

  /**
   * The soldiers' motor on a GOTO, each tick (MotorAndante method 16, FUN_00449ed0, state 3):
   * - nearer than GOTO_REACH to the objective, it reports it reached and stops (`gotoReached`);
   * - going round (sub-state 4), it drives round (`driveRound`, FUN_00448210) and notes the tick
   *   (`+0xf8`);
   * - otherwise (sub-state 1, FUN_00447cf0 with `+0x88` = 4) it walks straight to its target at
   *   its speed: within four steps of it, in equal steps that end on it; in water (sector types 1
   *   and 3) at half that, and half the turn. It turns to the heading, the direction to the target
   *   taken while it is farther than √1.5 of its radius. The simulator speeds up to the step, so
   *   the unit does not land on the point. Nearer than GOTO_REACH to the target: the objective is
   *   reached; an intermediate target (`+0x94`), the order fails. Then the motor faces the
   *   objective, its back, or stays as it is (`+0x98`); a turn of 4° or more is made in place
   *   (state 2) and the order ends with no message; a smaller one (or a negative one: the game
   *   compares the turn, not its size) is not made, and the order ends with
   *   MSGA_MOTOR_DESTINOINALCANZABLE. OURS: both end the order alike (no listener tells them
   *   apart); only the point reached is kept (`GotoMotor.reached`).
   */
  private seekGoto(u: Unit, motor: MotorStep): void {
    const m = u.goto
    const [ox, oy] = m.objective
    const reach2 = GOTO_REACH * GOTO_REACH
    if ((ox - u.x) ** 2 + (oy - u.y) ** 2 < reach2) {
      this.gotoReached(u)
      return
    }
    let v = baseSpeed(u)
    const water = this.slowedByWater(u)
    const g = m.round
    if (g.active) {
      g.tick = this.tick
      const step = driveRound(g, u, water ? v * WATER_SPEED_FACTOR : v)
      if (step) {
        motor.dx = step.dx
        motor.dy = step.dy
        motor.turn = step.turn
      }
      return
    }
    const [tx, ty] = m.target
    const d2 = (tx - u.x) ** 2 + (ty - u.y) ** 2
    if (d2 >= reach2) {
      if (d2 > 1.5 * u.radius * u.radius) u.heading = degrees(Math.atan2(ty - u.y, tx - u.x))
      let turn = wrap180(u.heading - u.angle)
      const d = Math.sqrt(d2)
      if (d2 < ARRIVAL_TICKS * ARRIVAL_TICKS * v * v && v > 0.001) v = d / Math.ceil(d / v)
      if (water) {
        v *= WATER_SPEED_FACTOR
        turn *= WATER_SPEED_FACTOR
      }
      const a = Math.atan2(ty - u.y, tx - u.x)
      motor.dx = Math.cos(a) * v
      motor.dy = Math.sin(a) * v
      motor.turn = turn
      return
    }
    if (!m.intermediate) {
      this.gotoReached(u)
      return
    }
    const toObjective = degrees(Math.atan2(oy - u.y, ox - u.x))
    const heading = m.facing === 1 ? toObjective : m.facing === 2 ? toObjective + 180 : u.angle
    u.heading = heading
    const turn = wrap180(heading - u.angle) >= 4
    this.endOrder(u)
    if (turn) u.turnTo = ((heading % 360) + 360) % 360
  }

  /** MSGA_MOTOR_PUNTOALCANZADO: the objective is reached; the motor stops (state 0). */
  private gotoReached(u: Unit): void {
    u.goto.reached = [u.goto.objective[0], u.goto.objective[1]]
    this.endOrder(u)
  }

  /**
   * The motor told the body is stuck (method 30, FUN_00448cf0): going round, it gives the
   * go-round up and walks to its target again (state 3, sub-state 1); otherwise its target counts
   * as intermediate and it stops, MSGA_MOTOR_DESTINOINALCANZABLE.
   */
  private gotoStalled(u: Unit): void {
    if (u.goto.round.active) {
      u.goto.round.active = false
      return
    }
    u.goto.intermediate = true
    this.endOrder(u)
  }

  /**
   * The motor told of a contact: method 33 (FUN_0044a2c0) from the CHOQ phase of the step
   * (ParachoquesPeaton method 5 → SimPeaton method 20 → FUN_004351e0), method 34 (FUN_0044a370)
   * from the contacts' pass (SimPeaton method 21 → FUN_00435af0), for what is not under way. With
   * a GOTO under way (`+0x9c`, never along a route: `+0x74`), whatever it is doing, it plans the
   * go-round: round a circle or a vertex (`planCircle`), along an edge (`planEdge`, which may stop
   * the GOTO: state 0 and MSGA_MOTOR_CRISIS, which nobody here listens to).
   */
  private gotoContact(
    u: Unit,
    c: Contact | { kind: 'circle'; x: number; y: number; radius: number },
  ): void {
    const m = u.goto
    if (!this.going(u)) return
    if (c.kind === 'edge') {
      if (planEdge(m, u, c.ax, c.ay, c.bx, c.by, c.nx, c.ny) === 'stop') this.endOrder(u)
      return
    }
    const r = c.kind === 'circle' ? c.radius : 0
    planCircle(m, u, c.x, c.y, r, (x, y) => this.roundFits(u, x, y))
  }

  /**
   * Whether the body could stand at (x, y), for the way round a circle (FUN_00440270 with the
   * point, no step and all the simulator's phases, `0xff`). INFERRED (the phases with no step are
   * not read): its centre on a sector a walker can be on, no wall stopping it (phase 4), no CHOQ
   * volume (phase 8) and no barrel or trap lying there (phase 0x10: the pedestrians, which the
   * bumper does not answer while the motor asks to move, are left out).
   */
  private roundFits(u: Unit, x: number, y: number): boolean {
    const mesh = this.meshOf(u)
    const sector = locate(mesh, x, y, u.z)
    if (!mesh.sectors[sector]?.walkable) return false
    if (walkerWall(mesh, x, y, u.z, u.radius, sector, u.sector)) return false
    if (this.obstacles?.contact(x, y, u.z, u)) return false
    for (const o of this.objects) {
      if (!this.inContacts(o)) continue
      const reach = u.radius + o.radius
      if ((o.x - x) ** 2 + (o.y - y) ** 2 >= reach * reach) continue
      if (o.z <= u.z + u.height && u.z < o.z + o.height) return false
    }
    return true
  }

  /**
   * The motor crossing into the next sector of the route (FUN_00442780, sub-state 3). Once the
   * unit is in that sector it reports it (MSGA_MOTOR_BUSCADORSECTORALCANZADO) and asks for
   * nothing this tick. Until then it walks straight to the point at its full speed (half in
   * water), with no equal steps at the end, and the facing turns to the heading taken with the
   * point.
   */
  private seekSector(u: Unit, motor: MotorStep): void {
    const route = u.route!
    const target = route.sectors[u.routeIndex + 1]!
    // Reaching the sector does not change the motor's state (FUN_00442780).
    motor.route = true
    // On the edge it shares with the sector it heads for, the unit is in that one. The motor tells
    // the simulator that sector every tick (`sim+0xe8`, FUN_004609f0); how the simulator's crossing
    // test treats a point exactly on the edge is not read (ours). Without this, a unit standing on
    // the edge, with the funnel's corner on that same edge (navegacion.md), walks along it forever.
    if (u.sector !== target && containsPoint(this.meshOf(u).sectors[target]!.points, u.x, u.y)) {
      u.sector = target
    }
    if (u.sector === target) {
      this.sectorReached(u)
      return
    }
    const [px, py] = u.path[0]!
    let turn = wrap180(u.heading - u.angle)
    let v = baseSpeed(u)
    if (this.slowedByWater(u)) {
      v *= WATER_SPEED_FACTOR
      turn *= WATER_SPEED_FACTOR
    }
    const a = Math.atan2(py - u.y, px - u.x)
    motor.dx = Math.cos(a) * v
    motor.dy = Math.sin(a) * v
    motor.turn = turn
  }

  /**
   * The first pass of the physics for a pedestrian (FUN_004406a0 → SimPeaton methods 9, 13, 15
   * and 14, then FUN_00440430), with what its motor asked this tick (FUN_00461220 → FUN_004354e0):
   * - whether it asked to move (`sim.moving`, `+0xa4`, copied to the bumper by method 9);
   * - the motor's mask of phases (`setPhaseMask`): along a route the bumper does not answer the
   *   walls (phase 4), so the body goes on into them and only its centre is kept out (phase 1);
   *   nor, once the route is over, while it still touches one;
   * - the velocity of the tick (`integrateWalker`, method 15): the step is the simulator's, not the
   *   motor's, so the unit speeds up, slows down and runs on after it stops;
   * - the turn is the motor's (below 0.001°, none) clamped to 45° (method 16);
   * - that step, turn included, through the phases (`move`). A valid attempt moves and turns the
   *   unit and is kept as its velocity; with none, it neither moves nor turns, and the velocity
   *   stays as it was (method 12 only marks it blocked).
   * Then the CHOQ contacts go to the route follower, and the walking animation advances with the
   * displacement along the facing (FUN_00582d50) while there is an order.
   */
  private walkerStep(u: Unit, motor: MotorStep, walking: boolean): void {
    const sim = u.sim
    sim.moving = asksToMove(motor.dx, motor.dy, motor.turn)
    integrateWalker(sim, motor.dx, motor.dy)
    let turn = Math.max(-MAX_TURN_PER_TICK, Math.min(MAX_TURN_PER_TICK, motor.turn))
    if (Math.abs(turn) < 0.001) turn = 0
    sim.turn = turn
    setPhaseMask(sim, motor.route)
    const physics = this.walkerPhysics(u)
    const answers = answersWalls(sim)
    const wall = physics.wall
    // Method 3 marks a wall that would stop the body (`parachoques+0x28 |= 4`) before it looks
    // at the answers turned off (FUN_00460de0).
    physics.wall = (x, y, angle) => {
      const touched = wall(x, y, angle)
      if (touched) sim.wallTouched = true
      return answers ? touched : null
    }
    const x0 = u.x
    const y0 = u.y
    const angle0 = u.angle
    const step = this.move(u, { dx: sim.vx, dy: sim.vy, turn }, physics)
    sim.vx = step.step.dx
    sim.vy = step.step.dy
    const dx = u.x - x0
    const dy = u.y - y0
    if (walking || dx !== 0 || dy !== 0) this.updateSector(u)
    // Each contact goes to the motor (method 33, `gotoContact`; OURS: not a vehicle's hull, whose
    // contact in the game is a bicho's, method 34, with its simulator's priority, not read) and
    // to the route follower.
    for (const contact of step.contacts) {
      if (!this.obstacles?.obstacles[contact.obstacle]?.dynamic) this.gotoContact(u, contact)
      this.bumped(u, `choq:${contact.obstacle}`)
    }
    u.stepDistance = Math.hypot(dx, dy)
    // Turned in place to the angle it was told (`face`, MotorAndante state 2).
    if (motor.facing && u.angle !== angle0) u.heading = u.angle
    if (!walking) return

    // The game advances the clock by the displacement projected on the facing (FUN_00582d50).
    const facing = radians(u.angle)
    const travelled = dx * Math.cos(facing) + dy * Math.sin(facing)
    if (u.pose) this.playPose(u, travelled)
    else {
      const name = u.crouched ? SEQ.crawl : u.running ? SEQ.run : SEQ.walk
      if (u.sequence !== name) this.setSequence(u, name)
      u.distancePos += travelled
      const seq = u.sequences[name]
      u.frame = seq ? frameAt(u.distancePos, seq.distance, seq.frames, seq.loop) : 0
    }
    if (u.path.length === 0) u.running = false
  }

  /** Draws the physics' next number (FUN_005c0930: 0…32767). */
  private physicsRandom(): number {
    const [value, seed] = nextRandom(this.physicsSeed)
    this.physicsSeed = seed
    return value
  }

  /** The physics' generator starts again from its seed every step (FUN_004367d0). */
  private reseedPhysics(): void {
    this.physicsSeed = PHYSICS_SEED
  }

  /**
   * One step of a body's physics (FUN_00440430 with FUN_00440270): the step and the turn, tried
   * up to three times, each attempt checked in the game's order and corrected by the phase that
   * rejects it. The step is at most `maxStep` long (the simulator's method 16). A step whose
   * centre crosses a wall is cut where it meets it, plus 0.01 back in (phase 1, FUN_00439030). One
   * that ends with the body against a wall that stops it is bent (phase 4, FUN_0043d3d0): a round
   * body slides along it at the radius + 0.1 or goes round its corner at the radius + 0.01
   * (FUN_0043c720 / FUN_0043d110); a hull, as `hullWallStep` says. One that ends touching an
   * obstacle is bent round it (phase 8, FUN_0043ec10 → FUN_0043e9d0). The first valid attempt is
   * taken, its turn too; with none, the body stays where it is this tick (the simulator's method
   * 12). Only the obstacles are reported: the route follower never hears of walls
   * (MSGA_COLISION_MURO is dropped by the go-to order). Returns them, and the step the simulator
   * is left with: the corrected one that moved it, or the one asked if none did.
   */
  private move(
    u: Body & { angle: number; blocked: boolean },
    step: BodyStep,
    physics: BodyPhysics,
  ): { contacts: Contact[]; step: BodyStep } {
    const random = () => this.physicsRandom()
    const contacts: Contact[] = []
    let { dx: vx, dy: vy, turn } = step
    for (let attempt = 0; attempt < 3; attempt++) {
      const len = Math.hypot(vx, vy)
      if (physics.maxStep !== null && len > physics.maxStep) {
        vx *= physics.maxStep / len
        vy *= physics.maxStep / len
      }
      const cx = u.x + vx
      const cy = u.y + vy
      const angle = u.angle + turn
      const wall = physics.cross([u.x, u.y], [cx, cy])
      if (wall) {
        vx = vx * wall.t + wall.nx * 0.01
        vy = vy * wall.t + wall.ny * 0.01
        continue
      }
      const touched = physics.wall(cx, cy, angle)
      if (touched) {
        const { contact } = touched
        if (contact.kind === 'edge' || contact.kind === 'vertex') {
          const radius = physics.shape.radius
          const bent =
            contact.kind === 'edge'
              ? slide([u.x, u.y], vx, vy, contact, radius)
              : orbit([u.x, u.y], vx, vy, contact.x, contact.y, radius + 0.01, random)
          vx = bent[0]
          vy = bent[1]
        } else {
          const bent = hullWallStep(contact, [cx, cy], { dx: vx, dy: vy, turn }, touched.p, [
            touched.nx,
            touched.ny,
          ])
          vx = bent.dx
          vy = bent.dy
          turn = bent.turn
        }
        continue
      }
      if (physics.hullBlocked?.(cx, cy, angle)) break
      const contact = physics.obstacles ? this.obstacles?.contact(cx, cy, u.z, u) : null
      if (contact) {
        contacts.push(contact)
        const bent = deflect(contact, [u.x, u.y], vx, vy, u, random)
        vx = bent[0]
        vy = bent[1]
        continue
      }
      u.x = cx
      u.y = cy
      u.angle = ((angle % 360) + 360) % 360
      u.blocked = false
      return { contacts, step: { dx: vx, dy: vy, turn } }
    }
    u.blocked = true
    return { contacts, step }
  }

  /**
   * MSGA_MOTOR_PUNTOALCANZADO (FUN_0048dfb0): the destination is reached, or the next cell of a
   * local search, or back to the route after the last one.
   */
  private pointReached(u: Unit): void {
    u.follower.messages++
    u.path.shift()
    if (u.grid && u.path.length === 0) this.backToRoute(u)
    else if (u.path.length === 0) u.destination = null
  }

  /**
   * MSGA_MOTOR_BUSCADORSECTORALCANZADO (FUN_0048df40): the next leg of the route; past the last
   * one the order ends.
   */
  private sectorReached(u: Unit): void {
    const route = u.route!
    u.follower.messages++
    u.routeIndex++
    if (u.routeIndex >= route.sectors.length) {
      this.endOrder(u)
      return
    }
    u.path = route.points.slice(u.routeIndex)
  }

  /**
   * The end of a local search's cells (FUN_0048dfb0): the route goes on, with the points it
   * already had, from the first sector of the route the unit is in; if it is in none, the order
   * ends (FUN_0048d750).
   */
  private backToRoute(u: Unit): void {
    u.grid = null
    const route = u.route
    const index = route ? route.sectors.indexOf(u.sector) : -1
    if (!route || index < 0) {
      this.endOrder(u)
      return
    }
    u.routeIndex = index
    u.leg = -1
    u.follower.onTarget = 0
    u.path = route.points.slice(index)
  }

  /**
   * The route follower told that the unit bumped into an obstacle (MSGA_COLISION_DINAMICA_COSA,
   * FUN_0048e940). An obstacle on the point it is walking to: the order ends if that is the
   * destination, the point is skipped if it is a cell of a local search. Otherwise, on the
   * route, a local search; if that fails on the last stretch, the order ends.
   */
  private bumped(u: Unit, obstacle: string): void {
    const route = u.route
    if (!route || u.path.length === 0) return
    const field = this.searchField(u)
    const index = field.indexOf(obstacle)
    if (index < 0) return
    u.follower.messages++
    const last = u.routeIndex >= route.sectors.length - 1
    const target = u.grid
      ? u.path[0]!
      : route.points[Math.min(u.routeIndex, route.points.length - 1)]!
    if (field.overlapsCircle(index, target[0], target[1], u.radius)) {
      if (u.grid) {
        this.pointReached(u)
        return
      }
      if (last) {
        this.endOrder(u)
        return
      }
    }
    if (u.grid) return
    if (!this.localSearch(u, obstacle) && last) this.endOrder(u)
  }

  /**
   * What a local search around `u` sees: the bichos of the zone first, then the CHOQ volumes
   * (FUN_0043f410 takes the physics' grid's bichos, FUN_0043f300, before the quadtree's elements).
   * Its filter (FUN_0048a390) leaves out the FL_NOSOLIDO ones and those whose simulator has a
   * priority of 1 or less (its method 6, `+4`): every pedestrian, so the other characters are not
   * obstacles to it. What has no simulator stays: the barrels and the traps (`inContacts`), as
   * cylinders of their volume where they are.
   */
  private searchField(u: Unit): ObstacleField {
    const others: Obstacle[] = []
    for (const o of this.units) {
      if (o === u || !this.inPhysics(o) || o.priority <= 1) continue
      others.push(this.dynamicObstacle(`unit:${o.id}`, o))
    }
    for (const o of this.objects) {
      if (this.inContacts(o)) others.push(this.dynamicObstacle(`obj:${o.id}`, o))
    }
    if (others.length === 0) return this.obstacles ?? this.noObstacles
    return new ObstacleField([...others, ...(this.obstacles?.obstacles ?? [])])
  }

  private dynamicObstacle(id: string, b: Body): Obstacle {
    return {
      id,
      dynamic: true,
      x: b.x,
      y: b.y,
      z: b.z,
      height: b.height,
      polygon: null,
      radius: b.radius,
    }
  }

  /**
   * The objects of the physics' list the characters can touch, as solid bodies without a
   * simulator: the barrels (BARRIL.MAC) and the traps (CEPO.MAC), on the map (`lying`). Both have
   * `CHOC` in their `.LISTAS` and no `.NOSOLIDO`; the bombs (BOMBAACT, BOMBARET), the decoy
   * (SEGNUELO) and the MIS houses (CASA) are FL_NOSOLIDO. NOT DONE: the vehicles, which have a
   * simulator of their own.
   */
  private inContacts(o: WorldObject): boolean {
    return (o.kind === 'barrel' || o.kind === 'trap') && lying(o) && !o.removed
  }

  /**
   * The second pass of the physics (FUN_004406a0 → FUN_00440270 with phase 0x10 alone,
   * FUN_00440010 → FUN_0043f4a0): each character of the physics' list, against the others where
   * they all ended up, in the list's order (OURS: the characters, then the objects; the game's is
   * its grid's, FUN_00583e70). They touch when their cylinders do (`d² < (r + r other)²`, heights
   * overlapping, FUN_0043e170). Each contact is MSGA_COLISION_DINAMICA to both:
   * - to the route follower (FUN_0048f250), only while it has a route (`[0x18]`), if the other is
   *   solid (not FL_NOSOLIDO), its simulator's priority is above 1 (5 without a simulator: a barrel
   *   or a trap) and it is in front: the normal, from the other to this one, within 30° of the way
   *   back from the point being walked to (`d·n < 0` and `(d·n)² > 0.75·|d|²`). It is then bumped
   *   into like a CHOQ (FUN_0048e940). A pedestrian's priority is 1 (SimPeaton), so pedestrians
   *   never go round each other;
   * - to an armed trap (`+0x24` = 3, FUN_004f35d0), which springs if the other is not a commando
   *   (its type, method 2, is not 2, ClassBichoAliado's) and has a side (FUN_0040893b: `+0x108`,
   *   or `+0x10c`): SWCH sounds at its place and the other gets MSGA_IMPACTO of type `0xe`, and
   *   dies. The first one in the list's order springs it.
   * Then, if neither is FL_NOSOLIDO (`+0x228` bit 1: no character is, nor a barrel or a trap), the
   * bumper answers (a pedestrian's only one, `sim+0x24`; ParachoquesPeaton method 6, FUN_00460840):
   * 0 against a pedestrian (its simulator's priority, `+4`, is 1) while its own motor asks to move
   * (`parachoques+0x20`, the simulator's `+0xa4`); 3 otherwise, and against what has no simulator
   * (its answers turned off, `+0x24 = ~sim+0xb8 | sim+0xbc`, never have bit 0x10: the motors'
   * masks are 0xff or 0xfb, `setPhaseMask`, and `+0xbc` only takes bits 0xe). With 3 the velocity of the step already
   * taken is corrected as against a CHOQ circle (FUN_0043e9d0 → FUN_0043d110 → FUN_0043cd70): an
   * orbit, from where it was (`position − velocity`), round the other's centre at both radii +
   * 0.01. The simulator moves it by that on the next ticks (`integrateWalker`), so the ones that
   * stand are pushed apart and out of the way of those that walk. Between pedestrians, whatever
   * the answer, the other is asked to step aside across this one's way if it stands (its method
   * 22, `makeWay`); and after an answer that is not 0, this one, if it stands, is asked to get
   * away from the other (its method 21, `standOff`): both are asked of the next tick's step.
   * Against a barrel or a trap, method 21 tells the motor (its method 34, `gotoContact`): a
   * soldier on a direct order goes round it. The
   * first answer that is not 0 ends this character's contacts (FUN_00440010 returns). Only the
   * walkers of this tick (`walkers`, the pedestrians' simulators) are corrected and take part in
   * methods 21 and 22; the others (a boat, a climber) still send their contacts (OURS: in the
   * game theirs are with their own step and simulator).
   */
  private touchOthers(walkers: readonly Unit[]): void {
    const pedestrians = new Set(walkers)
    const objects = this.objects.filter((o) => this.inContacts(o))
    const springs = new Map<WorldObject, Unit>()
    for (const u of this.units) {
      if (!this.inPhysics(u)) continue
      const corrects = pedestrians.has(u)
      let done = false
      for (const o of this.units) {
        if (o === u || !this.inPhysics(o) || !this.touching(u, o)) continue
        this.followerContact(u, o, o.priority, `unit:${o.id}`)
        // FUN_004365c0 (same group, lower rank: a vehicle and who is in it) never holds between
        // pedestrians: theirs are 0 and 0.
        const pedestrian = corrects && pedestrians.has(o)
        if (pedestrian) {
          makeWay(o.sim, u.sim.vx, u.sim.vy, o.x - u.x, o.y - u.y, o.z - u.z, this.tie(u, o))
        }
        if (o.priority === 1 && u.sim.moving) continue
        if (!corrects) continue
        this.pushOff(u, o)
        if (pedestrian && o.priority === 1) standOff(u.sim, o.x - u.x, o.y - u.y, this.tie(o, u))
        done = true
        break
      }
      if (done) continue
      for (const o of objects) {
        if (!this.touching(u, o)) continue
        this.followerContact(u, o, NO_SIMULATOR_PRIORITY, `obj:${o.id}`)
        if (o.kind === 'trap' && !springs.has(o) && !u.kit && u.side !== 0) springs.set(o, u)
        if (corrects) {
          this.pushOff(u, o)
          // Method 21 → FUN_00435af0 → the motor's method 34: the other's priority (5, it has no
          // simulator) is above 1, and it is not under way (MSGO_MOTOR_GETENMARCHA, asked of it,
          // has nobody to answer it): its contact is its cylinder's, a circle (type 5).
          this.gotoContact(u, { kind: 'circle', x: o.x, y: o.y, radius: o.radius })
          break
        }
      }
    }
    // The armed traps that were touched (FUN_004f35d0), in the objects' order.
    for (const o of objects) {
      const u = springs.get(o)
      if (!u || !springTrap(o)) continue
      this.sounds.push({ ...TRAP_SOUND, at: [o.x, o.y] })
      this.impact(u, { ...TRAP_IMPACT, from: o.id })
    }
  }

  /**
   * What methods 21 and 22 add on both axes when two pedestrians are on the same spot: −0.1 if
   * `a`'s id (`bicho+4`, its place in the game's register of objects, FUN_00616ba0) is below
   * `b`'s, 0.1 otherwise. Method 22 compares the one whose contact it is with the one it moves;
   * method 21, the other with the one it moves. OURS: the ids go in the order the units were made.
   */
  private tie(a: Unit, b: Unit): number {
    return this.units.indexOf(a) < this.units.indexOf(b) ? -0.1 : 0.1
  }

  /** The two cylinders overlap (FUN_0043f4a0 → FUN_0043e170): in the plane, and in height. */
  private touching(u: Unit, o: Body): boolean {
    const reach = u.radius + o.radius
    if ((u.x - o.x) ** 2 + (u.y - o.y) ** 2 >= reach * reach) return false
    return o.z <= u.z + u.height && u.z < o.z + o.height
  }

  /** MSGA_COLISION_DINAMICA to the route follower (FUN_0048f250): see `touchOthers`. */
  private followerContact(u: Unit, o: Body, priority: number, id: string): void {
    if (!u.route || u.path.length === 0 || priority <= 1) return
    const nx = u.x - o.x
    const ny = u.y - o.y
    const dist2 = nx * nx + ny * ny
    if (dist2 < 1e-12) return
    const [px, py] = u.path[0]!
    const dx = px - u.x
    const dy = py - u.y
    const dot = (dx * nx + dy * ny) / Math.sqrt(dist2)
    if (dot < 0 && 0.75 * (dx * dx + dy * dy) < dot * dot) this.bumped(u, id)
  }

  /**
   * Answer 3 to a contact (FUN_0043e9d0 for two cylinders): the velocity becomes the step that
   * would have taken the unit, from where it was before this tick's step, round the other's
   * centre at both radii + 0.01 (FUN_0043cd70, with the physics' generator on the centre).
   */
  private pushOff(u: Unit, o: Body): void {
    const sim = u.sim
    const [vx, vy] = orbit(
      [u.x - sim.vx, u.y - sim.vy],
      sim.vx,
      sim.vy,
      o.x,
      o.y,
      u.radius + o.radius + 0.01,
      () => this.physicsRandom(),
    )
    sim.vx = vx
    sim.vy = vy
  }

  /**
   * FUN_0048e1b0: cells to get round the obstacle (-1 for none: the motor gave up). Not again
   * within 20 messages of a failure, nor against the same obstacle less than 8 from where it
   * failed. In the destination's sector, straight to the destination; otherwise back to the
   * route further on (SeekBackToPath, which does nothing without an obstacle, FUN_00488870), or
   * to one of the next route points (the first one brought within 125 if it is 250 or more away;
   * the others only within 250), or halfway to it.
   */
  private localSearch(u: Unit, obstacleId: string | null): boolean {
    const field = this.searchField(u)
    const obstacle = field.indexOf(obstacleId)
    const route = u.route!
    const mesh = this.meshOf(u)
    const memory = u.follower
    const here: Point = [u.x, u.y]
    const near = Math.hypot(u.x - memory.failX, u.y - memory.failY) < 8
    if (obstacle >= 0 && obstacleId === memory.failObstacle && near) return false
    if (memory.messages < memory.failAt + 20) return false
    memory.onTarget = 0

    const n = route.sectors.length
    let cells: Point[] | null = null
    if (u.sector === route.sectors[n - 1]) {
      cells = seekToPoint(mesh, field, here, route.goal, true)
    } else {
      // The route point being walked to: point k, the crossing between sectors k − 1 and k.
      const k = u.routeIndex + 1
      if (obstacle >= 0) {
        const aims = backToPathSectors(mesh, route.sectors, k + 1, field.obstacles[obstacle]!)
        cells = seekBackToPath(mesh, field, here, obstacle, aims)
      }
      for (let idx = k + 1; !cells && idx <= n; idx++) {
        let aim: Point = route.points[idx - 1]!
        let d2 = (aim[0] - u.x) ** 2 + (aim[1] - u.y) ** 2
        if (idx === k + 1 && d2 >= 62500) {
          const d = Math.sqrt(d2)
          aim = [u.x + ((aim[0] - u.x) * 125) / d, u.y + ((aim[1] - u.y) * 125) / d]
          d2 = 15625
        }
        if (d2 >= 62500) continue
        cells = seekToPoint(mesh, field, here, aim, idx === n)
        if (!cells) {
          cells = seekToPoint(mesh, field, here, [(aim[0] + u.x) / 2, (aim[1] + u.y) / 2])
        }
      }
    }
    if (cells) {
      u.path = cells.map(([x, y]) => [x, y] as Point)
      u.grid = { obstacle: obstacleId }
      u.leg = -1
      u.follower = { ...memory, failAt: -100, failObstacle: null }
      return true
    }
    u.follower = {
      ...memory,
      failAt: memory.messages,
      failObstacle: obstacleId,
      failX: u.x,
      failY: u.y,
    }
    return false
  }

  /** The order is over: done, given up or stopped (FUN_0048d750, FUN_0048d060). */
  private endOrder(u: Unit): void {
    this.dropGoto(u)
    u.destination = null
    u.path = []
    u.leg = -1
    u.grid = null
    u.running = false
  }

  /**
   * Standing: the turn it was told (`turnTo`) and the standing animation. With `motor`, the turn
   * is the motor's request, a step of nothing but the turn, and the simulator makes it
   * (`walkerStep`, clamped to 45° a tick); without it (the climber, OURS) it is made here.
   */
  private idle(u: Unit, motor?: MotorStep): void {
    if (u.turnTo !== null) {
      // Until it is done (< 0.001°).
      const turn = wrap180(u.turnTo - u.angle)
      if (Math.abs(turn) < 0.001) u.turnTo = null
      else if (motor) {
        motor.turn = turn
        motor.facing = true
      } else {
        const step = Math.max(-MAX_TURN_PER_TICK, Math.min(MAX_TURN_PER_TICK, turn))
        u.angle = (((u.angle + step) % 360) + 360) % 360
        u.heading = u.angle
      }
    }
    // An action's animation (camouflaged, diving) wins over the standing ones.
    if (u.pose) {
      this.playPose(u)
      return
    }
    // Crouched and still: keep the crawling pose where it stopped (ASSUMPTION).
    if (u.crouched) {
      if (u.sequence !== SEQ.crawl) this.setSequence(u, SEQ.crawl)
      return
    }
    // An action's request wins; when it is dropped, REPOSO starts again from its first frame.
    const name = u.ambient && u.sequences[u.ambient] ? u.ambient : SEQ.idle
    if (u.sequence !== name) this.setSequence(u, name)
    u.timePos += 1
    const seq = u.sequences[name]
    u.frame = seq ? frameAt(u.timePos, seq.duration, seq.frames, seq.loop) : 0
  }

  private setSequence(u: Unit, name: string): void {
    // A new sequence starts its clocks from zero (FUN_00553ca0).
    u.sequence = name
    u.frame = 0
    u.distancePos = 0
    u.timePos = 0
  }

  private updateSector(u: Unit): void {
    const mesh = this.meshOf(u)
    const current = mesh.sectors[u.sector]
    if (!current || !containsPoint(current.points, u.x, u.y)) {
      // Neighbours first: a step never crosses more than one edge.
      const next = current?.portals.find((p) => containsPoint(mesh.sectors[p.to]!.points, u.x, u.y))
      const found = next ? next.to : locate(mesh, u.x, u.y, u.z)
      if (found >= 0) u.sector = found
    }
    if (u.sector >= 0) u.z = sectorZ(mesh.sectors[u.sector]!, u.x, u.y)
  }

  /**
   * Water halves the step and the turn (sector types 1 and 3), but not while diving: the motor
   * skips it when its `+0x98` is set (FUN_00442a60, FUN_00442780).
   */
  private slowedByWater(u: Unit): boolean {
    return !u.diving && u.sector >= 0 && this.mesh.sectors[u.sector]!.water
  }

  /**
   * One tick of the animation an action asked for (`pose`), moving or not. As every sequence
   * (FUN_005546b0, FUN_00582d50), it advances with the distance `travelled` along the facing if it
   * has an `a` (LLEVABARRIL), and with the ticks otherwise (CAMUFLARSE, BUCEAR, LANZABARCA).
   */
  private playPose(u: Unit, travelled = 0): void {
    const { name, speed } = u.pose!
    if (u.sequence !== name) {
      this.setSequence(u, name)
      // Backwards, it starts from its end (BICHOSOLTAR at −1, to pick the raft up).
      if (speed < 0) u.timePos = Math.abs(u.sequences[name]?.duration ?? 0)
    }
    u.timePos += speed
    u.distancePos += travelled * speed
    const seq = u.sequences[name]
    if (!seq) u.frame = 0
    else if (seq.distance > 0) u.frame = frameAt(u.distancePos, seq.distance, seq.frames, seq.loop)
    else u.frame = frameAt(u.timePos, seq.duration, seq.frames, seq.loop)
  }
}

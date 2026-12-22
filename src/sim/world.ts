// State of the simulated world and its rules, one tick at a time. Deterministic: no clock, no
// shared randomness (each character has its own seeded generator, as in the game), no DOM.
// Orders are queued and applied at the start of the next tick.

import { frameAt } from './animation'
import { CHARISMA, MotorArbiter } from './arbiter'
import {
  brainDies,
  type BrainHost,
  createBrain,
  isCalm,
  perceive,
  type Seen,
  stepBrain,
} from './brain'
import { armBurst, burstBullet } from './burst'
import { climbableEdges, type WallFace } from './climb'
import {
  ARRIVED_DISTANCE,
  COMMANDOS,
  DEFAULT_RUN_SPEED,
  MAX_TURN_PER_TICK,
  UNIT_HEIGHT,
  UNIT_RADIUS,
} from './constants'
import type { Debris } from './debris'
import {
  createDestructible,
  type Destructible,
  type DestructibleInit,
  RUIN,
  type TileSwap,
} from './destructible'
import {
  createFootprintWalker,
  type FootprintGround,
  footprintSeed,
  leaveFootprint,
} from './footprints'
import { freshGotoMotor } from './goRound'
import {
  createGunner,
  gunnerDies,
  type GunnerHost,
  type GunnerSeen,
  gunnerSees,
  type GunnerState,
  stepGunner,
} from './gunner'
import { DEEP_WATER, locate, type NavMesh, nearestWalkablePoint, sectorZ } from './nav/navMesh'
import { type Obstacle, ObstacleField, orbit } from './nav/obstacles'
import {
  NEST_FLASH,
  NEST_SEQ,
  NEST_STATE,
  nestAim,
  nestFire,
  type NestHost,
  type NestState,
  stepNest,
} from './nest'
import {
  type Body,
  commandoMasks,
  createObject,
  lying,
  type Masks,
  type ObjectInit,
  playObject,
  springTrap,
  stepObject,
  USE_BODY,
  type WorldObject,
} from './objects'
import { createCrew, type CrewHost, crewLost, crewSees, stepCrew } from './patrolBoat'
import { type Shake, stepShake } from './shake'
import {
  aimShot,
  bulletShot,
  type LineBody,
  nestBullet,
  PISTOL_FLASH,
  resolveShot,
  RIFLE_SHOT,
  shotPoint,
  SMG_FLASH,
  SOLDIER_PISTOL_SHOT,
  type Vec3,
} from './shot'
import { canSee, classify, FL, sightPass, type SightResult, type SightTarget } from './sight'
import {
  createGun,
  fireAt,
  fireOff,
  GUN_SEQ,
  type GunHost,
  type GunState,
  stepGun as stepSoldierGun,
  WEAPON,
} from './soldierGun'
import { SmokeClock, SoldierBrains } from './soldiers'
import { NEST_SOUND, type PlayedSound, SMG_SOUND, TRAP_SOUND } from './sound'
import { ageTrail, createTrailWalker, leaveTrail, TRAIL_SIZE, type TrailPrint } from './trail'
import {
  createTurret,
  stepTurret,
  TURRET_SEQ,
  turretAim,
  turretFacing,
  type TurretHost,
  type TurretState,
} from './turret'
import { createVehicle } from './vehicle'
import { endVerbAction, type VerbTarget } from './verbAction'
import { createKit, type VerbId } from './verbs'
import { createVision, setHead, visionCone } from './vision'
import { createWake, stepWake, type WakeParams, type WakeState } from './wake'
import {
  answersWalls,
  asksToMove,
  closeWalkerTick,
  freshWalkerSim,
  integrateWalker,
  makeWay,
  setPhaseMask,
  standOff,
} from './walker'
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
} from './watch'
import { createWater, stepWater, type WaterParams, type WaterState } from './water'
import { claimOf, gotoClaim, type Said, say } from './world/actions'
import { normalizeAngle, radians } from './world/angles'
import { inContacts, inPhysics, touching } from './world/bodies'
import { WorldDoors } from './world/doors'
import { meshOf, SHALLOW_WATER, updateSector } from './world/ground'
import { type HouseInit, houseStands } from './world/houses'
import { flyDebris } from './world/impacts/debris'
import { type Dust, stepDusts, touchDusts } from './world/impacts/dust'
import { blowUp, type Crater } from './world/impacts/explosions'
import { expireFlashes, type Flash } from './world/impacts/flashes'
import { type Impact, impact } from './world/impacts/impact'
import { burnOnContact, stepRuin, stepWreckOf } from './world/impacts/ruins'
import { type ShotReport, shotSink } from './world/impacts/shots'
import type { Sim, WorldState } from './world/internals'
import { placeObject, putAt } from './world/placing'
import {
  idle,
  playPose,
  requestPose,
  SEQ,
  setCrouched,
  setSequence,
  updateTransition,
} from './world/poses'
import type { Unit, UnitInit } from './world/unit'
import { aboardOrder, board, craftOf, followCraft } from './world/vehicles/boarding'
import { drive, driveCrafts, driveOrder } from './world/vehicles/driving'
import { exitPoint, leaveCraft } from './world/vehicles/exits'
import { drivable, placeHulls } from './world/vehicles/hulls'
import {
  arrivedAt,
  inside,
  linkEnter,
  linkEntry,
  linkLeave,
  linkStop,
} from './world/vehicles/links'
import { BARREL, bindBarrel, endBarrel, placeBarrel } from './world/verbs/barrel'
import { bindBombs } from './world/verbs/bomb'
import {
  bindClimb,
  climbing,
  climbStep,
  endClimb,
  startClimbing,
  turnClimbTo,
  wallAt,
} from './world/verbs/climbing'
import { bindDecoys } from './world/verbs/decoy'
import { bindGrapple, endGrapple, GRAPPLE, placeBody, putBodyAt } from './world/verbs/grapple'
import { firing, weaponBlocked, weaponReady } from './world/verbs/guns'
import { bindItem } from './world/verbs/item'
import { KNIFE } from './world/verbs/knife'
import {
  askActions,
  cancellable,
  cancelVerb,
  settle,
  startVerb,
  takeOver,
} from './world/verbs/running'
import { bindTrap } from './world/verbs/trap'
import { canUse, startUse, usingElement } from './world/verbs/use'
import { gotoContact, gotoOrder, gotoStalled } from './world/walking/gotoMotor'
import {
  baseSpeed,
  endOrder,
  freshFollower,
  type MotorStep,
  type MoveMode,
  moveMode,
} from './world/walking/motor'
import {
  move,
  PHYSICS_SEED,
  physicsRandom,
  reseedPhysics,
  walkerPhysics,
} from './world/walking/physics'
import { bumped, destinationZ, unreachable, walk, walkTo } from './world/walking/route'

// What the engine and the rest of the simulation take from here, wherever it lives.
export type { Said } from './world/actions'
export { HOUSE_DOOR, HOUSE_SEATS, HOUSE_TYPE, type HouseInit } from './world/houses'
export type { Dust } from './world/impacts/dust'
export type { Crater } from './world/impacts/explosions'
export type { Flash } from './world/impacts/flashes'
export { type Impact, KNIFE_IMPACT } from './world/impacts/impact'
export type { ShotReport } from './world/impacts/shots'
export { SEQ } from './world/poses'
export { type Behaviour, type Energy, seeThrough, type Unit, type UnitInit } from './world/unit'
export type { Aboard } from './world/vehicles/boarding'
export { CRAFT_ARRIVAL } from './world/vehicles/driving'
export { LINK_REACH } from './world/vehicles/links'
export { BARREL, type BarrelCarry } from './world/verbs/barrel'
export type { BombEntry, BombHandler } from './world/verbs/bomb'
export type { ClimbAction } from './world/verbs/climbing'
export type { DecoyHandler } from './world/verbs/decoy'
export { GRAPPLE, type GrappleCarry } from './world/verbs/grapple'
export { GUN_STATE, type GunDef, GUNS, type GunVerb, isGunVerb, PISTOL } from './world/verbs/guns'
export type { ItemHandler } from './world/verbs/item'
export { KNIFE } from './world/verbs/knife'
export type { TrapHandler } from './world/verbs/trap'
export type { FollowerMemory, MoveMode } from './world/walking/motor'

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

/** The trap's (FUN_004f35d0 → FUN_00587990(trap, other, 0xe, 1)): type `0xe`, power 1. */
const TRAP_IMPACT = { type: 0xe, power: 1 } as const

/** More stuck ticks than this make the motor give up on its point (FUN_00435d80). */
const STALL_TICKS = 16
/** More free ticks than this reset the stuck count (FUN_00435d80). */
const FREE_TICKS = 4

/** The turret's burst sound (FUN_005cf7d0(3, code, 0.75), from its reader FUN_005343b0). */
const TURRET_VOLUME = 0.75

/** A turret's muzzle flash (DISPARO.ANM): what its hot spots default to (FUN_005ec970). */
export const TURRET_FLASH = 'DISPAROVEHICULOS'
/**
 * The priority a route follower reads for a bicho without a simulator (FUN_0048f250): 5, above a
 * pedestrian's 1, so it goes round it.
 */
const NO_SIMULATOR_PRIORITY = 5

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
 * A commando's masks (`commandoMasks`), with what its auUsarVehiculo's `.VEHICULOS` adds to the
 * use mask (FUN_00433280).
 */
function riderMasks(init: UnitInit): Masks {
  const masks = commandoMasks((init.kit?.actions ?? []).map((a) => a.name))
  masks.use |= init.rider?.use ?? 0
  return masks
}

/**
 * The world: its units and objects, the orders they take and the tick that moves them. Its rules
 * are in the modules of src/sim/world/, functions that take it as their first parameter; here are
 * its state, its public face and the order of the tick.
 */
class WorldCore extends WorldDoors implements WorldState {
  protected get self(): Sim {
    return this
  }

  readonly units: Unit[]
  /** The objects: carried by a commando or on the map. */
  readonly objects: WorldObject[]
  readonly footprints: FootprintGround | null
  /** The CHOQ obstacles and the vehicles' hulls (`placeHulls`). */
  obstacles: ObstacleField | null
  /** The sea's ripple clock, or null if the mission has no `.WATER`. */
  readonly water: WaterState | null
  /** Ticks run so far. */
  tick = 0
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
  /** The screen's shake (the world's `+0x144`), or null before a bomb sets it off. */
  shake: Shake | null = null
  /** The last shot, fired or refused; null before the first. */
  lastShot: ShotReport | null = null
  /** The logical footprints the commandos have left (AcDejarRastro), oldest first. */
  readonly trail: TrailPrint[] = []
  /** What the soldiers' brains share. */
  readonly brains: SoldierBrains
  // The state only src/sim/world/ sees (`WorldState`, where each one is explained).
  readonly choq: readonly Obstacle[]
  hullKey = ''
  readonly houses: readonly HouseInit[]
  readonly fallenHouses = new Set<string>()
  queue: Command[] = []
  diveMesh: NavMesh | null = null
  said: Said[] = []
  sounds: PlayedSound[] = []
  readonly moves = new Map<string, readonly [number, number]>()
  dustSeed = footprintSeed('DISPFALL')
  dustMade = 0
  readonly snow: boolean
  debrisSeed = footprintSeed('PSTExpl')
  physicsSeed = PHYSICS_SEED
  debrisThrown = 0
  sparksMade = 0
  readonly debrisSequences: Readonly<Record<string, readonly string[]>>
  readonly noObstacles = new ObstacleField([])
  particlesMade = 0
  readonly project: WorldOptions['project'] | null
  readonly climbable: ReadonlySet<string>
  faces: WallFace[] | null = null

  constructor(
    readonly mesh: NavMesh,
    inits: readonly UnitInit[],
    options: WorldOptions = {},
  ) {
    super()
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
    for (const o of this.objects) placeObject(this, o)
    // `.AUTOMATICO`: nobody gets into it (FUN_005155d0 leaves its use mask without 0x10).
    for (const o of this.objects) if (o.nest && o.craft) o.craft.blocked = o.nest.automatic
    placeHulls(this)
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
      if (o?.craft) board(this, this.units[i]!, o, o.craft)
    })
    inits.forEach((init, i) => this.bindActions(this.units[i]!, init))
    for (const u of this.units) askActions(this, u)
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
   * A plain tap on this object is an action of this commando, not a point to walk to
   * (`verbs/use.ts`).
   */
  canUse(unitId: string, objectId: string): boolean {
    return canUse(this, unitId, objectId)
  }

  /**
   * The wall a tap at map pixel (mx, my) finds for this commando to climb, or null
   * (`verbs/climbing.ts`).
   */
  wallAt(
    unitId: string,
    mx: number,
    my: number,
  ): { face: number; x: number; y: number; z: number } | null {
    return wallAt(this, unitId, mx, my)
  }

  /** Whether this commando is on a wall: a tap on the map is the climb's (`climbTurn`). */
  climbing(unitId: string): boolean {
    return climbing(this, unitId)
  }

  /** The element a commando is on its way to use, or null. */
  usingElement(unitId: string): string | null {
    return usingElement(this, unitId)
  }

  /** The graph the unit walks on: a diver's while it dives, the walkers' otherwise. */
  meshOf(u: Unit): NavMesh {
    return meshOf(this, u)
  }

  /** The height of the unit's destination, to draw it where it is. */
  destinationZ(u: Unit): number {
    return destinationZ(this, u)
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
    expireFlashes(this)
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
    reseedPhysics(this)
    const walkers: Unit[] = []
    for (const u of this.units) {
      if (this.update(u)) walkers.push(u)
      settle(this, u)
    }
    // The vehicles the commandos get into move with the characters (OURS: after them, so that
    // their pilots' orders of this tick reach them), and their passengers go with them.
    driveCrafts(this)
    placeHulls(this)
    for (const u of this.units) if (u.aboard) followCraft(this, u, u.aboard)
    this.touchOthers(walkers)
    touchDusts(this)
    this.closePhysics(walkers)
    burnOnContact(this)
    this.stepObjects()
    stepDusts(this)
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
    this.moves.clear()
    for (const b of [...this.units, ...this.objects])
      if (b.x !== b.prevX || b.y !== b.prevY) this.moves.set(b.id, [b.x - b.prevX, b.y - b.prevY])
    for (const b of [...this.units, ...this.objects, ...this.debris]) {
      b.prevX = b.x
      b.prevY = b.y
      b.prevZ = b.z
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
    for (const o of exploded) blowUp(this, o)
    for (const d of burning) stepRuin(this, d)
    for (const o of wrecking) stepWreckOf(this, o)
    flyDebris(this, flying)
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
      moving: this.moves.has(u.id),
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
          shotSink(this),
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
      const [dx, dy] = this.moves.get(id) ?? [0, 0]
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
          moved: this.moves.has(id),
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
        const craft = aboard && craftOf(this, aboard)
        if (!aboard || !craft) return
        const place = exitPoint(this, u, aboard, craft, false)
        if (place) leaveCraft(this, u, aboard, false, place)
      },
      getIn: () => {
        const c = o?.craft
        if (!o || !c || u.aboard || c.occupants[0] !== null || !drivable(o)) return
        board(this, u, o, c)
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
        resolveShot(shotSink(this), record)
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
    for (const u of this.units) if (u.side !== 2 && inPhysics(u)) bodies.push(u)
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
        walkTo(this, u, x, y, false)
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
        setSequence(u, name)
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
        resolveShot(shotSink(this), record)
      },
      hold: (angle) => {
        endOrder(u)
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
    resolveShot(shotSink(this), record)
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
    bindDecoys(this, u, init)
    bindItem(u, init)
    bindBarrel(u)
    bindGrapple(u)
    bindBombs(this, u, init)
    bindTrap(u, init)
    bindClimb(u, init)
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

  /** Whether the house is standing: its acCasa is there. */
  houseStands(id: string): boolean {
    return houseStands(this, id)
  }

  /** MSGA_IMPACTO on a character: it is hurt or dies (`impacts/impact.ts`). */
  impact(u: Unit, hit: Impact): void {
    return impact(this, u, hit)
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
    if (u.aboard) leaveCraft(this, u, u.aboard, true)
    // Climbing, it lets go of the wall (OURS: it drops onto the ground under it).
    if (u.climb && u.climb.state !== 0) endClimb(this, u, u.climb, null)
    if (u.arbiter) this.dropAll(u, u.arbiter)
    endOrder(u)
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
    requestPose(u, d.sequence, 1)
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
        if (!placeBarrel(this, u, o, true) && !placeBarrel(this, u, o, false)) {
          putAt(o, here)
          o.shown = true
        }
      }
      endBarrel(u, carry)
    }
    const grapple = u.grapple
    if (grapple && grapple.state !== GRAPPLE.idle) {
      const body = grapple.body ? this.unit(grapple.body) : undefined
      if (
        grapple.state === GRAPPLE.carrying &&
        body &&
        body.holder === u.id &&
        !placeBody(this, u, body)
      )
        putBodyAt(body, here)
      endGrapple(u, grapple)
    }
    arbiter.claim(claimOf(u, 'acMuerte', u.deathCharisma ?? CHARISMA.death))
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
   * Whether the commando `id` could not shoot its weapon at `target` from where it is, and why;
   * null if it can, or has no weapon out (`verbs/guns.ts`).
   */
  weaponBlocked(id: string, target: VerbTarget): 'range' | 'line' | null {
    return weaponBlocked(this, id, target)
  }

  /** Whether a tap of the commando `id` on the map now would be a shot. */
  weaponReady(id: string): boolean {
    return weaponReady(this, id)
  }

  /** Whether the commando `id` is still on the shot it aimed. */
  firing(id: string): boolean {
    return firing(this, id)
  }

  /** See `WorldState.giveWay`. */
  giveWay(u: Unit): boolean {
    return cancelVerb(this, u) && takeOver(this, u)
  }

  private apply(command: Command): void {
    const u = this.unit(command.unit)
    // The dead take no orders (acMuerte has the motor, with nothing to do with it).
    if (!u || u.death) return
    if (u.aboard && command.type !== 'verb') {
      aboardOrder(this, u, u.aboard, command)
      return
    }
    // In a house it does nothing but its patrol (which takes it out), and a commando nothing but
    // its verbs: the one that takes it out (CASA) is all its stack shows.
    if (u.house && command.type !== 'verb') return
    if (command.type === 'verb') {
      startVerb(this, u, command.verb, command.target ?? null)
      return
    }
    if (command.type === 'use') {
      startUse(this, u, command.object)
      return
    }
    if (command.type === 'climb') {
      startClimbing(this, u, command)
      return
    }
    if (command.type === 'climbTurn') {
      if (u.climb?.state === 4) turnClimbTo(this, u, u.climb, command.my)
      return
    }
    const turnTo = u.turnTo
    u.turnTo = null
    if (u.vehicle) {
      driveOrder(u, u.vehicle, command)
      return
    }
    if (command.type === 'stop') {
      endOrder(u)
    } else if (command.type === 'face') {
      endOrder(u)
      u.turnTo = ((command.angle % 360) + 360) % 360
    } else if (command.type === 'crouch') {
      setCrouched(u, command.crouched)
    } else if (command.direct) {
      gotoOrder(u, command.x, command.y, command.run, command.speed, turnTo)
    } else {
      if (u.sector < 0) return
      // Climbing, a tap is AuEscalar's (`climbTurn`): it does not walk.
      if (u.climb && u.climb.state === 4) return
      // On its way to the wall, the game swallows the tap (and the right button calls the climb
      // off, saying NM). OURS: with no right button, the tap calls it off and the commando walks.
      if (u.climb && u.climb.state !== 0) endClimb(this, u, u.climb, 'NM')
      // Lifting or carrying the barrel, the tap is AuCogeBarril's (its method 4, FUN_00423fa0,
      // takes MSGA_ACTUASOBREPUNTO): it walks there with it, saying MV (method 24), always walking
      // (it passes the point's sector where a run would go: the double tap walks too). Taking or
      // carrying a body, AuGarfio's (FUN_00429e40), which does not run with it either (OURS: nor
      // in the tick before it has it).
      if (
        (u.barrel && u.barrel.state !== BARREL.idle) ||
        (u.grapple && u.grapple.state !== GRAPPLE.idle)
      ) {
        say(this, u, 'MV')
        walkTo(this, u, command.x, command.y, false, undefined, command.sector)
        return
      }
      // auUsar on its way: the tap stops it and the commando walks (INFERRED: the interface
      // cancels its pseudo-verb, FUN_005e0570 state 4).
      if (u.use) takeOver(this, u)
      // While a verb runs, the interface gives the tap to its action (FUN_005e0570: the running
      // verb's action takes MSGA_ACTUASOBREPUNTO). Only the dive walks with it (FUN_004222a0, its
      // "ir a"); the others ignore it: a camouflaged commando stays where it is.
      // The hand walking to its object is cancelled, and the commando walks (OURS: what its
      // method 4 does with the tap has not been read). So is the knife going for its soldier
      // (OURS: ClassAUAcuchillar walks to the point with the knife out, state 2); stabbing (state
      // 5), it ignores the tap.
      if (u.kit?.running === 'MANO') cancelVerb(this, u)
      if (u.kit?.running === 'CUCHILLO' && u.verb?.state !== KNIFE.stab) cancelVerb(this, u)
      // ClassAUManejaItem and AuManejaBomba cannot be cancelled (nor AuManejaCepo turning to its
      // trap): while they run the tap does nothing (OURS: also when the hand started them, outside
      // the interface).
      if (u.verb && u.verb.phase !== 'end' && !cancellable(u, u.verb)) return
      const running = u.verb?.phase === 'end' ? null : (u.kit?.running ?? null)
      if (running !== null && running !== 'TRAJEBUZO') return
      // The dive's MSGA_ACTUASOBREPUNTO forgets the raft it was going to (`+0x16c`, `+0x19c`).
      if (running === 'TRAJEBUZO' && u.verb) u.verb.object = null
      // A commando walks with its auGoto (ASSUMPTION: dropped if a higher action has the motor).
      if (u.arbiter && running === null && !u.arbiter.claim(gotoClaim(u))) {
        u.arbiter.release(gotoClaim(u))
        return
      }
      // FUN_0041e7d0 (method 24 of the walking actions, the dive's too) says MV, not when running.
      if (u.kit && !command.run) say(this, u, 'MV')
      walkTo(this, u, command.x, command.y, command.run, command.speed, command.sector)
    }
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

  /** Whether the unit's motor has reported the point reached (`vehicles/links.ts`). */
  arrivedAt(u: Unit, x: number, y: number): boolean {
    return arrivedAt(this, u, x, y)
  }

  /** In a vehicle or a house (`bicho+0x138`), as acPatrulla asks. */
  inside(u: Unit): boolean {
    return inside(u)
  }

  /** acPatrulla's link to get into an element: where to go to get in, or null. */
  linkEntry(u: Unit, name: string): { point: [number, number]; house: boolean } | null {
    return linkEntry(this, u, name)
  }

  /** Getting into the element of a link once on its way. Returns whether it is in. */
  linkEnter(u: Unit, name: string, point: readonly [number, number]): boolean {
    return linkEnter(this, u, name, point)
  }

  /** acPatrulla's link out: the vehicle it is in stops, unless the point has `.CASA`. */
  linkStop(u: Unit, house: boolean): void {
    return linkStop(this, u, house)
  }

  /** Out of the vehicle or the house it is in. Returns whether it got out. */
  linkLeave(u: Unit): boolean {
    return linkLeave(this, u)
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
      if (u.vehicle) drive(this, u, u.vehicle)
      else climbStep(this, u, u.climb!, u.climb!.motor!)
      u.sim = freshWalkerSim()
      this.countStall(u, false)
      return false
    }
    const motor: MotorStep = { dx: 0, dy: 0, turn: 0, facing: false, route: false }
    let walking = false
    if (u.held) {
      // Stopped by an action this tick: it stands, with its order kept.
      u.held = false
      idle(u, motor)
    } else if (u.transition) updateTransition(u)
    else if (u.path.length > 0) {
      walking = true
      walk(this, u, motor)
    } else idle(u, motor)
    // The end of MotorAndante's method 16 (FUN_00449ed0), whatever its state: more than 11 ticks
    // after it last drove round something, it no longer remembers it.
    if (this.tick - u.goto.round.tick > 11) u.goto.round.mode = 0
    // Out of the physics' list (camouflaged, a body) the physics does not move it at all
    // (FUN_004406a0 goes through that list, nor does its method 10 count). OURS: its simulator
    // is left at rest.
    if (!inPhysics(u)) {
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
      if (u.goto.pending) gotoStalled(u)
      else unreachable(this, u)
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
    const physics = walkerPhysics(this, u)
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
    const step = move(this, u, { dx: sim.vx, dy: sim.vy, turn }, physics)
    sim.vx = step.step.dx
    sim.vy = step.step.dy
    const dx = u.x - x0
    const dy = u.y - y0
    if (walking || dx !== 0 || dy !== 0) updateSector(this, u)
    // Each contact goes to the motor (method 33, `gotoContact`; OURS: not a vehicle's hull, whose
    // contact in the game is a bicho's, method 34, with its simulator's priority, not read) and
    // to the route follower.
    for (const contact of step.contacts) {
      if (!this.obstacles?.obstacles[contact.obstacle]?.dynamic) gotoContact(this, u, contact)
      bumped(this, u, `choq:${contact.obstacle}`)
    }
    u.stepDistance = Math.hypot(dx, dy)
    // Turned in place to the angle it was told (`face`, MotorAndante state 2).
    if (motor.facing && u.angle !== angle0) u.heading = u.angle
    if (!walking) return

    // The game advances the clock by the displacement projected on the facing (FUN_00582d50).
    const facing = radians(u.angle)
    const travelled = dx * Math.cos(facing) + dy * Math.sin(facing)
    if (u.pose) playPose(u, travelled)
    else {
      const name = u.crouched ? SEQ.crawl : u.running ? SEQ.run : SEQ.walk
      if (u.sequence !== name) setSequence(u, name)
      u.distancePos += travelled
      const seq = u.sequences[name]
      u.frame = seq ? frameAt(u.distancePos, seq.distance, seq.frames, seq.loop) : 0
    }
    if (u.path.length === 0) u.running = false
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
    const objects = this.objects.filter((o) => inContacts(o))
    const springs = new Map<WorldObject, Unit>()
    for (const u of this.units) {
      if (!inPhysics(u)) continue
      const corrects = pedestrians.has(u)
      let done = false
      for (const o of this.units) {
        if (o === u || !inPhysics(o) || !touching(u, o)) continue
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
        if (!touching(u, o)) continue
        this.followerContact(u, o, NO_SIMULATOR_PRIORITY, `obj:${o.id}`)
        if (o.kind === 'trap' && !springs.has(o) && !u.kit && u.side !== 0) springs.set(o, u)
        if (corrects) {
          this.pushOff(u, o)
          // Method 21 → FUN_00435af0 → the motor's method 34: the other's priority (5, it has no
          // simulator) is above 1, and it is not under way (MSGO_MOTOR_GETENMARCHA, asked of it,
          // has nobody to answer it): its contact is its cylinder's, a circle (type 5).
          gotoContact(this, u, { kind: 'circle', x: o.x, y: o.y, radius: o.radius })
          break
        }
      }
    }
    // The armed traps that were touched (FUN_004f35d0), in the objects' order.
    for (const o of objects) {
      const u = springs.get(o)
      if (!u || !springTrap(o)) continue
      this.sounds.push({ ...TRAP_SOUND, at: [o.x, o.y] })
      impact(this, u, { ...TRAP_IMPACT, from: o.id })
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
    if (dot < 0 && 0.75 * (dx * dx + dy * dy) < dot * dot) bumped(this, u, id)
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
      () => physicsRandom(this),
    )
    sim.vx = vx
    sim.vy = vy
  }
}

/** The world as everybody but the modules of src/sim/world/ sees it: without their `WorldState`. */
export type World = Omit<WorldCore, keyof WorldState> & WorldDoors

export const World: {
  new (mesh: NavMesh, inits: readonly UnitInit[], options?: WorldOptions): World
  mode(u: Unit): MoveMode
  baseSpeed(u: Unit): number
} = WorldCore

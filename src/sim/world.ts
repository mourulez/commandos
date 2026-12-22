// State of the simulated world and its rules, one tick at a time. Deterministic: no clock, no
// shared randomness (each character has its own seeded generator, as in the game), no DOM.
// Orders are queued and applied at the start of the next tick.

import { MotorArbiter } from './arbiter'
import { createBrain, isCalm } from './brain'
import { climbableEdges, type WallFace } from './climb'
import { COMMANDOS, DEFAULT_RUN_SPEED, UNIT_HEIGHT, UNIT_RADIUS } from './constants'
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
import { createGunner } from './gunner'
import { DEEP_WATER, locate, type NavMesh, nearestWalkablePoint, sectorZ } from './nav/navMesh'
import { type Obstacle, ObstacleField } from './nav/obstacles'
import {
  commandoMasks,
  createObject,
  type Masks,
  type ObjectInit,
  stepObject,
  type WorldObject,
} from './objects'
import { createCrew } from './patrolBoat'
import { type Shake, stepShake } from './shake'
import type { SightResult, SightTarget } from './sight'
import { createGun, GUN_SEQ } from './soldierGun'
import { SmokeClock, SoldierBrains } from './soldiers'
import type { PlayedSound } from './sound'
import { ageTrail, createTrailWalker, leaveTrail, type TrailPrint } from './trail'
import { createTurret } from './turret'
import { createVehicle } from './vehicle'
import type { VerbTarget } from './verbAction'
import { createKit, type VerbId } from './verbs'
import { createVision } from './vision'
import { createWake, stepWake, type WakeParams, type WakeState } from './wake'
import { freshWalkerSim } from './walker'
import { createLookout, createWatch } from './watch'
import { createWater, stepWater, type WaterParams, type WaterState } from './water'
import { gotoClaim, type Said, say } from './world/actions'
import { WorldDoors } from './world/doors'
import { meshOf } from './world/ground'
import { type HouseInit, houseStands } from './world/houses'
import { type BloodPool, stepDeath } from './world/impacts/death'
import { flyDebris } from './world/impacts/debris'
import { type Dust, stepDusts, touchDusts } from './world/impacts/dust'
import { blowUp, type Crater } from './world/impacts/explosions'
import { expireFlashes, type Flash } from './world/impacts/flashes'
import { type Impact, impact } from './world/impacts/impact'
import { burnOnContact, stepRuin, stepWreckOf } from './world/impacts/ruins'
import type { ShotReport } from './world/impacts/shots'
import type { Sim, WorldState } from './world/internals'
import { placeObject } from './world/placing'
import { SEQ, setCrouched } from './world/poses'
import { atGun } from './world/soldiers/nests'
import { see, sightReport, sightTargets, turnHeads } from './world/soldiers/seeing'
import type { Unit, UnitInit } from './world/unit'
import { aboardOrder, board, followCraft } from './world/vehicles/boarding'
import { driveCrafts, driveOrder } from './world/vehicles/driving'
import { placeHulls } from './world/vehicles/hulls'
import {
  arrivedAt,
  inside,
  linkEnter,
  linkEntry,
  linkLeave,
  linkStop,
} from './world/vehicles/links'
import { BARREL, bindBarrel } from './world/verbs/barrel'
import { bindBombs } from './world/verbs/bomb'
import {
  bindClimb,
  climbing,
  endClimb,
  startClimbing,
  turnClimbTo,
  wallAt,
} from './world/verbs/climbing'
import { bindDecoys } from './world/verbs/decoy'
import { bindGrapple, GRAPPLE } from './world/verbs/grapple'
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
import { touchOthers } from './world/walking/contacts'
import { gotoOrder } from './world/walking/gotoMotor'
import { baseSpeed, endOrder, freshFollower, type MoveMode, moveMode } from './world/walking/motor'
import { PHYSICS_SEED, reseedPhysics } from './world/walking/physics'
import { destinationZ, walkTo } from './world/walking/route'
import { closePhysics, update } from './world/walking/walkers'

// What the engine and the rest of the simulation take from here, wherever it lives.
export type { Said } from './world/actions'
export { HOUSE_DOOR, HOUSE_SEATS, HOUSE_TYPE, type HouseInit } from './world/houses'
export { BLOOD, type BloodPool, type DeathPhase, type DeathState } from './world/impacts/death'
export type { Dust } from './world/impacts/dust'
export type { Crater } from './world/impacts/explosions'
export type { Flash } from './world/impacts/flashes'
export { type Impact, KNIFE_IMPACT } from './world/impacts/impact'
export type { ShotReport } from './world/impacts/shots'
export { SEQ } from './world/poses'
export { TURRET_FLASH } from './world/soldiers/patrolBoat'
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
    for (const u of this.units) stepDeath(this, u)
    // The bicho's tick (FUN_0055c0a0) lowers its alert by 1.
    for (const u of this.units) if (u.alert > 0) u.alert--
    // The dead do nothing of their own; a brain out of its calm has paused its patrol
    // (MSGA_PATRULLA_PAUSE).
    // The boat's acclancha pauses its patrol while it attacks (MSGA_PATRULLA_PAUSE).
    for (const u of this.units)
      if (!u.death && (!u.brain || isCalm(u.brain)) && !u.crew?.paused) u.behaviour?.tick(u, this)
    turnHeads(this)
    // The physics moves each character without looking at the others (FUN_00440430 with every
    // phase but 0x10), then checks the characters against each other where they ended up.
    reseedPhysics(this)
    const walkers: Unit[] = []
    for (const u of this.units) {
      if (update(this, u)) walkers.push(u)
      settle(this, u)
    }
    // The vehicles the commandos get into move with the characters (OURS: after them, so that
    // their pilots' orders of this tick reach them), and their passengers go with them.
    driveCrafts(this)
    placeHulls(this)
    for (const u of this.units) if (u.aboard) followCraft(this, u, u.aboard)
    touchOthers(this, walkers)
    touchDusts(this)
    closePhysics(this, walkers)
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
    see(this)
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

  /** The elements the vision can see, as it sees them (`soldiers/seeing.ts`). */
  sightTargets(): SightTarget[] {
    return sightTargets(this)
  }

  /** For the debug panel: whether the soldier sees each commando now, and if not why. */
  sightReport(id: string): { unit: string; result: SightResult | 'hidden' }[] {
    return sightReport(this, id)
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

  /** Whether this commando sits at a machine-gun nest's gun: a tap on the map is a burst. */
  atGun(unitId: string): boolean {
    return atGun(this, unitId)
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
}

/** The world as everybody but the modules of src/sim/world/ sees it: without their `WorldState`. */
export type World = Omit<WorldCore, keyof WorldState> & WorldDoors

export const World: {
  new (mesh: NavMesh, inits: readonly UnitInit[], options?: WorldOptions): World
  mode(u: Unit): MoveMode
  baseSpeed(u: Unit): number
} = WorldCore

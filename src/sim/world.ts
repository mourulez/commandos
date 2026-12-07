// State of the simulated world and its rules, one tick at a time. Deterministic: no clock, no
// shared randomness (each character has its own seeded generator, as in the game), no DOM.
// Orders are queued and applied at the start of the next tick.

import { finished, frameAt, type SequenceInfo } from './animation'
import {
  createFootprintWalker,
  leaveFootprint,
  type FootprintGround,
  type FootprintWalker,
} from './footprints'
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
import {
  containsPoint,
  fitBody,
  locate,
  navMeshFor,
  nearestWalkablePoint,
  sectorZ,
  sectorsUnder,
  traceSegment,
  wallContact,
  type NavMesh,
  type Point,
} from './nav/navMesh'
import { deflect, ObstacleField, orbit, slide, type Obstacle } from './nav/obstacles'
import { findPath, type Route } from './nav/path'
import { CHARISMA, MotorArbiter, type MotorClaim } from './arbiter'
import {
  endVerbAction,
  startVerbAction,
  stepVerbAction,
  type VerbAction,
  type VerbResult,
  type VerbTarget,
} from './verbAction'
import {
  createKit,
  setAllowed,
  setPosture,
  slotOf,
  verbDef,
  verbPriority,
  verbShown,
  type Kit,
  type KitInput,
  type VerbId,
} from './verbs'
import { createVision, type VisionParams, type VisionState } from './vision'
import { createWater, stepWater, type WaterParams, type WaterState } from './water'
import { createWatch, stepWatch, turnHead, type WatchParams, type WatchState } from './watch'

export type MoveMode = 'walk' | 'run' | 'crawl'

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
} as const

/** Sector types (SEC) the verbs look at: shallow water (diving), snow or sand (camouflage). */
const SHALLOW_WATER = 1
const SNOW_OR_SAND = 2

/** A line the world asks a commando to say (the game's FUN_0055f9a0), for the engine's voices. */
export interface Said {
  unit: string
  /** `MV` when a walk starts; `NM` and `IM` for the actions' starts, ends and failures. */
  line: 'MV' | Exclude<VerbResult, 'done'>
}

/** ClassAuBucear's sound, which loops on the diver (BUZO.WAV, `BUCE` in the table at 0x770c00). */
export const DIVE_SOUND = 'BUCE'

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
  /** A commando's verbs (the mission's interface and its loadout). None: it takes no verbs. */
  kit?: KitInput | null
}

/**
 * The actions that drive a character on their own (patrols, watching…). Called once per tick,
 * after the queued orders and before anyone moves; it gives its orders with `World.order`, which
 * take effect at once.
 */
export interface Behaviour {
  tick(unit: Unit, world: World): void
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
   * A commando's energy, full at the start (FUN_005ab7e0). Null for the others: the game gives
   * them energy too, but nothing here uses it yet. Nothing takes it away yet either.
   */
  readonly energy: Energy | null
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
   * to be moved to (`correctDestination`, `fitBody`). Null without an order. Unlike the end of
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
  /** World units moved in the last tick. */
  stepDistance: number
  sequence: string
  frame: number
  /** Animation clocks: distance walked and ticks, within the current sequence. */
  distancePos: number
  timePos: number
  /** Where a `face` order turns the unit to while it stands (MotorAndante state 2); null: none. */
  turnTo: number | null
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
  /** A commando's verbs, ammunition and objects; null for the others. */
  kit: Kit | null
  /** Which of its actions drives the motor (a commando's); null for the others. */
  arbiter: MotorArbiter | null
  /** Its actions' claims on the motor, by action name: the same object every time. */
  claims: Map<string, MotorClaim>
  /** The verb under way, or the last one (`phase` 'end'); null before the first. */
  verb: VerbAction | null
  /**
   * Seen by an enemy in the last tick (`bicho+0x230`, the FL_VISTOAUX flag of the tick before,
   * FUN_0055c0a0). Nothing sets it yet: there is no detection.
   */
  seen: boolean
  /** Camouflaged (`bicho+0x21c`): buried in snow or sand, the end of ClassAUCamuflarse. */
  camouflaged: boolean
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
   * A sound an action keeps on it while it lasts, by its code in the game's table (0x770c00): the
   * engine plays it in a loop at the unit's place. Null: none.
   */
  sound: string | null
}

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

const degrees = (rad: number) => ((((rad * 180) / Math.PI) % 360) + 360) % 360
const radians = (deg: number) => (deg * Math.PI) / 180
/** Into [−180, 180) (FUN_00441070). */
const wrap180 = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180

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
    }
  | { type: 'crouch'; unit: string; crouched: boolean }
  | { type: 'stop'; unit: string }
  /** Stand and turn to `angle` (MSGO_MOTOR_SETANG): at most MAX_TURN_PER_TICK a tick. */
  | { type: 'face'; unit: string; angle: number }
  /** A commando's verb: an immediate one, or one armed and aimed at `target`. */
  | { type: 'verb'; unit: string; verb: VerbId; target?: VerbTarget | null }

export interface WorldOptions {
  /** Snow marks: where they go. Without it nobody leaves any. */
  footprints?: FootprintGround
  /** Solid obstacles off the SEC (CHOQxxxx.VOL): steps bounce off them, the follower gets round. */
  obstacles?: readonly Obstacle[]
  /** The mission's animated sea (`.WATER`). Without it there is none. */
  water?: WaterParams | null
}

export class World {
  readonly units: Unit[]
  readonly footprints: FootprintGround | null
  readonly obstacles: ObstacleField | null
  /** The sea's ripple clock, or null if the mission has no `.WATER`. */
  readonly water: WaterState | null
  /** Ticks run so far. */
  tick = 0
  private queue: Command[] = []
  /** What the diving commandos walk on: the same map with a diver's rules (built when needed). */
  private diveMesh: NavMesh | null = null
  /** Lines to say since the engine last took them. */
  private said: Said[] = []
  /** For a local search on a map without CHOQ obstacles. */
  private readonly noObstacles = new ObstacleField([])

  constructor(
    readonly mesh: NavMesh,
    inits: readonly UnitInit[],
    options: WorldOptions = {},
  ) {
    // The follower remembers obstacles by id: `choq:<index>`, also for ones built without it.
    const obstacles = options.obstacles?.map((o, i) => ({ ...o, id: o.id ?? `choq:${i}` }))
    this.obstacles = obstacles?.length ? new ObstacleField(obstacles) : null
    this.units = inits.map((init) => this.createUnit(init))
    for (const u of this.units) this.askActions(u)
    this.footprints = options.footprints ?? null
    this.water = options.water ? createWater(options.water) : null
  }

  unit(id: string): Unit | undefined {
    return this.units.find((u) => u.id === id)
  }

  /** The lines the commandos have to say since the last call, in order; it empties them. */
  takeSaid(): Said[] {
    const said = this.said
    this.said = []
    return said
  }

  /** The graph the unit walks on: a diver's while it dives, the walkers' otherwise. */
  meshOf(u: Unit): NavMesh {
    if (!u.diving) return this.mesh
    this.diveMesh ??= navMeshFor(this.mesh, true)
    return this.diveMesh
  }

  /** Queues an order for the next tick. */
  command(command: Command): void {
    this.queue.push(command)
  }

  /** An order from a behaviour, during the tick: it takes effect at once. */
  order(command: Command): void {
    this.apply(command)
  }

  /** Advances one tick. */
  step(): void {
    for (const u of this.units) {
      u.prevX = u.x
      u.prevY = u.y
      u.prevZ = u.z
    }
    const queue = this.queue
    this.queue = []
    for (const command of queue) this.apply(command)
    for (const u of this.units) u.behaviour?.tick(u, this)
    // AcVigilar sweeps the head with the other actions; then the vision turns it (ASSUMPTION:
    // the organs' tick comes after the actions').
    for (const u of this.units) {
      if (!u.vision) continue
      if (u.watch) stepWatch(u.watch, u.vision)
      turnHead(u.vision)
    }
    // The physics moves each character without looking at the others (FUN_00440430 with every
    // phase but 0x10), then checks the characters against each other where they ended up.
    for (const u of this.units) {
      this.update(u)
      this.settle(u)
    }
    this.touchOthers()
    // The ones that carry AcPisar leave their marks; the manager ages them after the characters'
    // actions, once per tick (FUN_0059bad0).
    const ground = this.footprints
    if (ground) {
      for (const u of this.units)
        if (u.footprints) leaveFootprint(u.footprints, u, this.mesh.sectors[u.sector], ground)
      for (const pool of ground.pools) pool.tick()
    }
    // Then the water (FUN_0059bad0 calls it right after the marks' manager).
    if (this.water) stepWater(this.water)
    this.tick++
  }

  /** How the unit moves now. */
  static mode(u: Unit): MoveMode {
    return u.crouched ? 'crawl' : u.running ? 'run' : 'walk'
  }

  /** World units per tick for the unit's posture and order, before the water factor. */
  static baseSpeed(u: Unit): number {
    if (u.crouched) return CRAWL_SPEED
    return u.orderSpeed ?? (u.running ? u.runSpeed : WALK_SPEED)
  }

  private createUnit(init: UnitInit): Unit {
    let { x, y } = init
    let sector = locate(this.mesh, x, y)
    if (sector < 0 || !this.mesh.sectors[sector]!.walkable) {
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
      energy: stats ? { current: stats.energy, max: stats.energy } : null,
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
      stepDistance: 0,
      sequence: SEQ.idle,
      frame: 0,
      distancePos: 0,
      timePos: 0,
      transition: null,
      ambient: null,
      turnTo: null,
      // The game seeds it with the character's name (FUN_00520230 → FUN_005c08f0).
      footprints: (init.leavesFootprints ?? true) ? createFootprintWalker(name) : null,
      vision: init.vision ? createVision(init.vision) : null,
      watch: init.watch ? createWatch(init.watch, name) : null,
      kit: init.kit ? createKit(init.kit) : null,
      arbiter: init.kit ? new MotorArbiter() : null,
      claims: new Map(),
      verb: null,
      seen: false,
      camouflaged: false,
      diving: false,
      pose: null,
      sound: null,
    }
  }

  /** The unit's claim on the motor for its action `name` (always the same object). */
  private claim(u: Unit, name: string, priority: number): MotorClaim {
    let claim = u.claims.get(name)
    if (!claim) {
      claim = { name, priority }
      u.claims.set(name, claim)
    }
    return claim
  }

  /** The commando's `auGoto`: what a player's walking order runs with. */
  private gotoClaim(u: Unit): MotorClaim {
    return this.claim(u, 'auGoto', u.kit?.charisma.AUGOTO ?? CHARISMA.player)
  }

  /** The claim a verb's action makes on the motor: its action's `.CARISMA`. */
  private verbClaim(u: Unit, verb: VerbId): MotorClaim {
    return this.claim(u, verbDef(verb).action ?? verb, verbPriority(u.kit!, verb, CHARISMA.player))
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
   * walk, as a new action of the game cancels the walking one; any other verb is a stub, which
   * ends in this same tick (`settle`). ASSUMPTION: an order that cannot have the motor (a higher
   * action has it) is dropped, not kept for later.
   */
  private startVerb(u: Unit, verb: VerbId, target: VerbTarget | null): void {
    const { kit, arbiter } = u
    if (!kit || !arbiter || !verbShown(kit, verb)) return
    if (kit.running === verb && u.verb && u.verb.phase !== 'end') {
      this.cancelVerb(u)
      return
    }
    const claim = this.verbClaim(u, verb)
    if (!arbiter.claim(claim)) {
      arbiter.release(claim)
      return
    }
    const action = startVerbAction(verb, target, this.tick)
    u.verb = action
    if (verbDef(verb).slotGroup === 'posture') this.setCrouched(u, verb === 'AGACHARSE')
    else if (verb === 'CAMUFLARSE') this.startCamouflage(u, action)
    else if (verb === 'TRAJEBUZO') this.startDive(u, action)
    if (action.phase === 'end') arbiter.release(claim)
    else kit.running = verb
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
    const action = u.verb
    if (action && action.phase !== 'end') {
      let over = false
      if (action.verb === 'CAMUFLARSE') over = this.stepCamouflage(u, action)
      else if (action.verb !== 'TRAJEBUZO') over = stepVerbAction(action, u.transition !== null)
      if (over) u.arbiter.release(this.verbClaim(u, action.verb))
    }
    // The interface's tick (FUN_005e14b0): the running verb's action is over, so is its turn.
    if (u.kit && (!u.verb || u.verb.phase === 'end')) u.kit.running = null
    this.askActions(u)
  }

  /**
   * The interface asks each live verb's action whether it can run now (method 17, FUN_005def30).
   * The diving suit's (FUN_00422880) answers whether it could dive here (`canDive`); the others'
   * are not modelled and stay allowed.
   */
  private askActions(u: Unit): void {
    if (u.kit && slotOf(u.kit, 'TRAJEBUZO')) setAllowed(u.kit, 'TRAJEBUZO', this.canDive(u))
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
   * is back on its feet at once; diving ends. The posture and the stubs are left alone.
   */
  private cancelVerb(u: Unit): void {
    const action = u.verb
    if (!action || action.phase === 'end') return
    if (action.verb === 'CAMUFLARSE') {
      // Method 10 (FUN_00423090) says NM; method 13 (FUN_00423010) says it again if it was
      // hidden, but only one line sounds at a time.
      this.say(u, 'NM')
      u.camouflaged = false
      u.pose = null
      action.state = 0
    } else if (action.verb === 'TRAJEBUZO') this.surface(u)
    else return
    endVerbAction(action)
    u.arbiter?.release(this.verbClaim(u, action.verb))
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
    u.pose = u.sequences[SEQ.dive] ? { name: SEQ.dive, speed: 1 } : null
    // Its sound at +0x17c starts on the diver (FUN_005d7300, FUN_005d8570(1)).
    u.sound = DIVE_SOUND
    this.say(u, 'NM')
    action.phase = 'hold'
  }

  /**
   * Out of the water (ClassAuBucear method 10, MSGO_MOTOR_SETBUCEAR 0, and method 13,
   * FUN_00422d50): the walk under way stops, the animation and the sound go and it says NM. Only
   * reached where the suit shows, in shallow water (`canDive`). The game's simulator would refuse
   * while the body overlaps an obstacle (FUN_00461440): not modelled.
   */
  private surface(u: Unit): void {
    this.endOrder(u)
    u.diving = false
    u.pose = null
    u.sound = null
    this.say(u, 'NM')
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
    if (!u) return
    if (command.type === 'verb') {
      this.startVerb(u, command.verb, command.target ?? null)
      return
    }
    u.turnTo = null
    if (command.type === 'stop') {
      this.endOrder(u)
    } else if (command.type === 'face') {
      this.endOrder(u)
      u.turnTo = ((command.angle % 360) + 360) % 360
    } else if (command.type === 'crouch') {
      this.setCrouched(u, command.crouched)
    } else if (command.direct) {
      // The motor itself sees whether it is already there (seekPoint).
      u.route = null
      u.destination = [command.x, command.y]
      u.path = [[command.x, command.y]]
      u.leg = -1
      u.grid = null
      u.follower = freshFollower()
      u.running = command.run && !u.crouched
      u.orderSpeed = command.speed ?? null
    } else {
      if (u.sector < 0) return
      // While a verb runs, the interface gives the tap to its action (FUN_005e0570: the running
      // verb's action takes MSGA_ACTUASOBREPUNTO). Only the dive walks with it (FUN_004222a0, its
      // "ir a"); the others ignore it: a camouflaged commando stays where it is.
      const running = u.kit?.running ?? null
      if (running !== null && running !== 'TRAJEBUZO') return
      // A commando walks with its auGoto (ASSUMPTION: dropped if a higher action has the motor).
      if (u.arbiter && running === null && !u.arbiter.claim(this.gotoClaim(u))) {
        u.arbiter.release(this.gotoClaim(u))
        return
      }
      // FUN_0041e7d0 (method 24 of the walking actions, the dive's too) says MV, not when running.
      if (u.kit && !command.run) this.say(u, 'MV')
      const found = findPath(this.meshOf(u), [u.x, u.y], u.sector, [command.x, command.y])
      // Without a route the game has already emptied the follower (FUN_0048d1c0): the previous
      // order is gone too.
      const route = found && this.fitRoute(u, found)
      if (!route) {
        this.endOrder(u)
        return
      }
      if (Math.hypot(route.goal[0] - u.x, route.goal[1] - u.y) < ARRIVED_DISTANCE) {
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
      u.running = command.run && !u.crouched
      u.orderSpeed = command.speed ?? null
    }
  }

  private update(u: Unit): void {
    u.stepDistance = 0
    let stuck = false
    if (u.held) {
      // Stopped by an action this tick: it stands, with its order kept.
      u.held = false
      this.idle(u)
    } else if (u.transition) this.updateTransition(u)
    else if (u.path.length > 0) stuck = this.walk(u)
    else this.idle(u)
    this.countStall(u, stuck)
  }

  /**
   * FUN_00435d80, each tick: a tick is stuck when no attempt of the step was valid, or when the
   * motor asked to move and the corrected step is nothing (under 0.01 long and 0.01° of turn).
   * After more than STALL_TICKS stuck ticks (with no more than FREE_TICKS free ones in between)
   * the motor gives up (FUN_004441a0): it stops with its point pending, which sends
   * MSGA_MOTOR_DESTINOINALCANZABLE to the route follower (FUN_004421c0).
   */
  private countStall(u: Unit, stuck: boolean): void {
    if (stuck) u.stall.stuck++
    else u.stall.free++
    if (u.stall.stuck > STALL_TICKS) {
      u.stall = { stuck: 0, free: 0 }
      this.unreachable(u)
    }
    if (u.stall.free > FREE_TICKS) u.stall = { stuck: 0, free: 0 }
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
   * unit has to come within 1 of them.
   */
  private walk(u: Unit): boolean {
    if (!u.grid && u.route && !this.follow(u)) return false
    if (u.path.length === 0) return false
    const [px, py] = u.path[0]!
    // The follower ends an order once the unit has been on the point it was given for more than
    // 8 ticks, counted over the whole route or local search (`[5]`, reset only by a new route or
    // search). A cell reached in equal steps is reached exactly, so each one counts once.
    if ((px - u.x) ** 2 + (py - u.y) ** 2 < 0.0001 && ++u.follower.onTarget > 8) {
      this.endOrder(u)
      return false
    }
    const crossing = !u.grid && u.route !== null && u.routeIndex < u.route.sectors.length - 1
    return crossing ? this.seekSector(u) : this.seekPoint(u)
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
          u.route = this.fitRoute(u, again)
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
   * a cell. A point less than 1 away is reached: the motor reports it and stands still this tick;
   * the next point comes on the next tick. A direct order is the soldiers' MSGO_MOTOR_GOTO, and
   * their motor (MotorAndante, FUN_00449ed0) takes its point as reached nearer than GOTO_REACH. Within four steps of the point it walks in equal steps
   * that end on it; in water (sector types 1 and 3) at half that.
   *
   * The step always goes straight to the point. The facing is apart: the motor asks for the whole
   * turn to `heading` (half of it in water) and the simulator clamps it to 45° a tick (`stepBy`,
   * SimPeaton method 16). The follower gives the point again every
   * tick (method 21 → method 20, FUN_00443b30), which sets `heading` to the direction to it; the
   * motor's own rule (keep `heading` once within √1.5 radii, FUN_00442a60) changes nothing then.
   */
  private seekPoint(u: Unit): boolean {
    const [px, py] = u.path[0]!
    const d2 = (px - u.x) ** 2 + (py - u.y) ** 2
    if (d2 < (u.route ? 1 : GOTO_REACH * GOTO_REACH)) {
      this.pointReached(u)
      if (u.path.length === 0) u.running = false
      return false
    }
    const d = Math.sqrt(d2)
    u.heading = degrees(Math.atan2(py - u.y, px - u.x))
    let turn = wrap180(u.heading - u.angle)
    let v = World.baseSpeed(u)
    if (d2 < ARRIVAL_TICKS * ARRIVAL_TICKS * v * v) v = d / Math.ceil(d / v)
    if (this.slowedByWater(u)) {
      v *= WATER_SPEED_FACTOR
      turn *= WATER_SPEED_FACTOR
    }
    const k = Math.min(v, d) / d
    return this.stepBy(u, (px - u.x) * k, (py - u.y) * k, turn)
  }

  /**
   * The motor crossing into the next sector of the route (FUN_00442780, sub-state 3). Once the
   * unit is in that sector it reports it (MSGA_MOTOR_BUSCADORSECTORALCANZADO) and stands still
   * this tick. Until then it walks straight to the point at its full speed (half in water), with
   * no equal steps at the end, and the facing turns to the heading taken with the point.
   */
  private seekSector(u: Unit): boolean {
    const route = u.route!
    if (u.sector === route.sectors[u.routeIndex + 1]) {
      this.sectorReached(u)
      return false
    }
    const [px, py] = u.path[0]!
    let turn = wrap180(u.heading - u.angle)
    let v = World.baseSpeed(u)
    if (this.slowedByWater(u)) {
      v *= WATER_SPEED_FACTOR
      turn *= WATER_SPEED_FACTOR
    }
    const a = Math.atan2(py - u.y, px - u.x)
    return this.stepBy(u, Math.cos(a) * v, Math.sin(a) * v, turn)
  }

  /**
   * The step of the tick through the physics, then the facing and the walking animation. Returns
   * whether the tick was stuck (FUN_00435d80): no attempt valid, or nothing left of the step.
   */
  private stepBy(u: Unit, sx: number, sy: number, turn: number): boolean {
    const x0 = u.x
    const y0 = u.y
    const step = this.move(u, sx, sy)
    this.updateSector(u)
    for (const obstacle of step.contacts) this.bumped(u, `choq:${obstacle}`)

    const dx = u.x - x0
    const dy = u.y - y0
    u.stepDistance = Math.hypot(dx, dy)
    // The simulator turns at most 45° a tick, whatever the motor asks (SimPeaton method 16).
    const clamped = Math.max(-MAX_TURN_PER_TICK, Math.min(MAX_TURN_PER_TICK, turn))
    u.angle = (((u.angle + clamped) % 360) + 360) % 360

    if (u.pose) this.playPose(u)
    else {
      const name = u.crouched ? SEQ.crawl : u.running ? SEQ.run : SEQ.walk
      if (u.sequence !== name) this.setSequence(u, name)
      // The game advances the clock by the displacement projected on the facing (FUN_00582d50).
      const facing = radians(u.angle)
      u.distancePos += dx * Math.cos(facing) + dy * Math.sin(facing)
      const seq = u.sequences[name]
      u.frame = seq ? frameAt(u.distancePos, seq.distance, seq.frames, seq.loop) : 0
    }
    if (u.path.length === 0) u.running = false
    return u.blocked || (dx * dx + dy * dy < 0.0001 && Math.abs(turn) < 0.01)
  }

  /**
   * One step of the character's physics (FUN_00440430 with FUN_00440270). The step is at most
   * the body's radius long (SimPeaton method 16). Up to three attempts, each checked in the
   * game's order: a step whose centre crosses a wall is cut where it meets it, plus 0.01 back in
   * (phase 1, FUN_00439030); one that ends with the body against a wall slides along it at the
   * radius + 0.1 or goes round its corner at the radius + 0.01 (phase 4, FUN_0043d3d0 →
   * FUN_0043c720 / FUN_0043d110); one that ends touching an obstacle is bent round it (phase 8,
   * FUN_0043ec10 → FUN_0043e9d0). The first valid attempt is taken; with none, the unit stays
   * where it is this tick (SimPeaton method 12). Only the obstacles are reported: the route
   * follower never hears of walls (MSGA_COLISION_MURO is dropped by the go-to order).
   */
  private move(u: Unit, dx: number, dy: number): { contacts: number[] } {
    const contacts: number[] = []
    const mesh = this.meshOf(u)
    let vx = dx
    let vy = dy
    for (let attempt = 0; attempt < 3; attempt++) {
      const len = Math.hypot(vx, vy)
      if (len > u.radius) {
        vx *= u.radius / len
        vy *= u.radius / len
      }
      const cx = u.x + vx
      const cy = u.y + vy
      const wall = traceSegment(mesh, [u.x, u.y], [cx, cy], u.z)
      if (wall) {
        vx = vx * wall.t + wall.nx * 0.01
        vy = vy * wall.t + wall.ny * 0.01
        continue
      }
      const start = locate(mesh, cx, cy, u.z)
      const touched = wallContact(mesh, cx, cy, u.z, u.radius, start, u.sector)
      if (touched) {
        const bent =
          touched.kind === 'edge'
            ? slide([u.x, u.y], vx, vy, touched, u.radius)
            : orbit([u.x, u.y], vx, vy, touched.x, touched.y, u.radius + 0.01)
        vx = bent[0]
        vy = bent[1]
        continue
      }
      const contact = this.obstacles?.contact(cx, cy, u.z, u)
      if (contact) {
        contacts.push(contact.obstacle)
        const bent = deflect(contact, [u.x, u.y], vx, vy, u)
        vx = bent[0]
        vy = bent[1]
        continue
      }
      u.x = cx
      u.y = cy
      u.blocked = false
      return { contacts }
    }
    u.blocked = true
    return { contacts }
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
   * What a local search around `u` sees: the other characters first, then the CHOQ volumes
   * (FUN_0043f410 takes the bichos of the zone, FUN_0043f300, before the quadtree's elements).
   * The characters are circles of their `.VOLCOLISION`, standing where they are now.
   */
  private searchField(u: Unit): ObstacleField {
    const others: Obstacle[] = []
    for (const o of this.units) {
      if (o === u) continue
      others.push({
        id: `unit:${o.id}`,
        dynamic: true,
        x: o.x,
        y: o.y,
        z: o.z,
        height: o.height,
        polygon: null,
        radius: o.radius,
      })
    }
    if (others.length === 0) return this.obstacles ?? this.noObstacles
    return new ObstacleField([...others, ...(this.obstacles?.obstacles ?? [])])
  }

  /**
   * The second pass of the physics (FUN_004406a0 → FUN_00440270 with phase 0x10 alone,
   * FUN_00440010 → FUN_0043f4a0): each character against the others where they all ended up.
   * A contact (the two cylinders overlap) is MSGA_COLISION_DINAMICA. The route follower
   * (FUN_0048f250) takes it only while it has a route (`[0x18]`, set by FUN_0048d1c0), and only
   * if the other one is solid (not FL_NOSOLIDO), its simulator's priority is above 1 and it is in
   * front: the contact normal, from the other to this one, is within 30° of the way back from
   * the point being walked to (`d·n < 0` and `(d·n)² > 0.75·|d|²`). It is then bumped into like
   * a CHOQ (FUN_0048e940). A pedestrian's priority is 1 (SimPeaton), so pedestrians never go
   * round each other: they walk through. The step correction the game also makes here (answer 3
   * of ParachoquesPeaton method 6, FUN_00460840) is not done: it only rewrites the step already
   * taken.
   */
  private touchOthers(): void {
    for (const u of this.units) {
      if (!u.route || u.path.length === 0) continue
      for (const o of this.units) {
        if (o === u || u.path.length === 0 || o.priority <= 1) continue
        const nx = u.x - o.x
        const ny = u.y - o.y
        const dist2 = nx * nx + ny * ny
        const sum = u.radius + o.radius
        if (dist2 >= sum * sum || dist2 < 1e-12) continue
        if (!(o.z <= u.z + u.height && u.z < o.z + o.height)) continue
        const [px, py] = u.path[0]!
        const dx = px - u.x
        const dy = py - u.y
        const dot = (dx * nx + dy * ny) / Math.sqrt(dist2)
        if (dot < 0 && 0.75 * (dx * dx + dy * dy) < dot * dot) this.bumped(u, `unit:${o.id}`)
      }
    }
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
        let w: Point = route.points[idx - 1]!
        let d2 = (w[0] - u.x) ** 2 + (w[1] - u.y) ** 2
        if (idx === k + 1 && d2 >= 62500) {
          const d = Math.sqrt(d2)
          w = [u.x + ((w[0] - u.x) * 125) / d, u.y + ((w[1] - u.y) * 125) / d]
          d2 = 15625
        }
        if (d2 >= 62500) continue
        cells = seekToPoint(mesh, field, here, w, idx === n)
        if (!cells) {
          cells = seekToPoint(mesh, field, here, [(w[0] + u.x) / 2, (w[1] + u.y) / 2])
        }
      }
    }
    if (cells) {
      u.path = cells.map(([x, y]) => fitBody(mesh, x, y, u.radius))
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

  /**
   * OURS: the route with its points moved where the body fits (`fitBody`). A point between two
   * sectors only moves along its edge, so that crossing it still takes the unit into the next
   * sector; the destination moves straight away from the wall.
   */
  private fitRoute(u: Unit, route: Route): Route {
    const mesh = this.meshOf(u)
    const radius = u.radius
    const n = route.sectors.length
    const points = route.points.map(([x, y], i): Point => {
      if (i >= n - 1) return fitBody(mesh, x, y, radius)
      const from = mesh.sectors[route.sectors[i]!]!
      const list = from.portals.filter((p) => p.to === route.sectors[i + 1])
      const portal = list.find((p) => p.route) ?? list[0]
      if (!portal) return [x, y]
      const len = Math.hypot(portal.q[0] - portal.p[0], portal.q[1] - portal.p[1])
      if (len < 1e-9) return [x, y]
      const ux = (portal.q[0] - portal.p[0]) / len
      const uy = (portal.q[1] - portal.p[1]) / len
      return fitBody(mesh, x, y, radius, { ux, uy, limit: len / 2 })
    })
    return { ...route, points, goal: points[points.length - 1]! }
  }

  /** The order is over: done, given up or stopped (FUN_0048d750, FUN_0048d060). */
  private endOrder(u: Unit): void {
    u.destination = null
    u.path = []
    u.leg = -1
    u.grid = null
    u.running = false
  }

  private idle(u: Unit): void {
    if (u.turnTo !== null) {
      // A step of nothing but the turn, clamped by the simulator, until it is done (< 0.001°).
      const turn = wrap180(u.turnTo - u.angle)
      if (Math.abs(turn) < 0.001) u.turnTo = null
      else {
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

  /** One tick of the animation an action asked for (`pose`), moving or not. */
  private playPose(u: Unit): void {
    const { name, speed } = u.pose!
    if (u.sequence !== name) this.setSequence(u, name)
    u.timePos += speed
    const seq = u.sequences[name]
    u.frame = seq ? frameAt(u.timePos, seq.duration, seq.frames, seq.loop) : 0
  }
}

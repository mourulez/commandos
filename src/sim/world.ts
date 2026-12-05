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
  CRAWL_SPEED,
  DEFAULT_RUN_SPEED,
  RUN_SPEEDS,
  UNIT_HEIGHT,
  UNIT_RADIUS,
  WALK_SPEED,
  WATER_SPEED_FACTOR,
} from './constants'
import { backToPathSectors, seekBackToPath, seekToPoint } from './nav/gridSeek'
import {
  containsPoint,
  locate,
  nearestWalkablePoint,
  sectorZ,
  traceSegment,
  type NavMesh,
  type Point,
} from './nav/navMesh'
import { deflect, ObstacleField, type Obstacle } from './nav/obstacles'
import { findPath, routeThrough, type Route } from './nav/path'

export type MoveMode = 'walk' | 'run' | 'crawl'

/** Sequence names of a walking character (COMANDO.ANM). */
export const SEQ = {
  idle: 'REPOSO',
  walk: 'ANDAR',
  run: 'CORRE',
  crawl: 'ARRASTRARSE',
  /** CHAINSEQUENCE from ANDAR to ARRASTRARSE. */
  crouch: 'AGACHARSE',
} as const

export interface UnitInit {
  id: string
  /** ANM name: picks the running speed (RUN_SPEEDS). */
  anim: string
  x: number
  y: number
  /** Degrees, 0 east, clockwise (`.ANGULO`). */
  angle: number
  sequences: Readonly<Record<string, SequenceInfo>>
  /** Collision cylinder (`.VOLCOLISION`); UNIT_RADIUS and UNIT_HEIGHT if not given. */
  radius?: number
  height?: number
}

export interface Unit {
  readonly id: string
  readonly anim: string
  readonly runSpeed: number
  readonly sequences: Readonly<Record<string, SequenceInfo>>
  readonly radius: number
  readonly height: number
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
  /** Points still to walk: the route's, or the cell centres of a local search. */
  path: Point[]
  /** Index in `route.sectors` of the sector being crossed (the route follower's progress). */
  routeIndex: number
  /** Walking the cells of a local search started by bumping into this obstacle. */
  grid: { obstacle: number } | null
  /** The route follower's memory between obstacle contacts (FUN_0048e1b0). */
  follower: FollowerMemory
  /** No attempt of the last step was valid: it stayed where it was (SimPeaton +0xa8). */
  blocked: boolean
  /** World units moved in the last tick. */
  stepDistance: number
  sequence: string
  frame: number
  /** Animation clocks: distance walked and ticks, within the current sequence. */
  distancePos: number
  timePos: number
  /** Getting down (AGACHARSE forwards) or up (backwards, ASSUMPTION): the unit does not move. */
  transition: { reverse: boolean } | null
  /** AcPisar: where it last left a mark in the snow. */
  footprints: FootprintWalker
}

/**
 * What the game's route follower keeps to avoid repeating a failed local search: a count of the
 * messages it has received, when and where it last failed, and against which obstacle.
 */
export interface FollowerMemory {
  messages: number
  failAt: number
  failObstacle: number
  failX: number
  failY: number
}

/** The motor keeps turning to the point while it is farther than √1.5 radii (FUN_00442a60). */
const HEADING_RADII = 1.5

const degrees = (rad: number) => ((((rad * 180) / Math.PI) % 360) + 360) % 360
const radians = (deg: number) => (deg * Math.PI) / 180
/** Into [−180, 180) (FUN_00441070). */
const wrap180 = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180

const freshFollower = (): FollowerMemory => ({
  messages: 0,
  failAt: -100,
  failObstacle: -1,
  failX: 0,
  failY: 0,
})

export type Command =
  | { type: 'moveTo'; unit: string; x: number; y: number; run: boolean }
  | { type: 'crouch'; unit: string; crouched: boolean }
  | { type: 'stop'; unit: string }

export interface WorldOptions {
  /** Snow marks: where they go. Without it nobody leaves any. */
  footprints?: FootprintGround
  /** Solid obstacles off the SEC (CHOQxxxx.VOL): steps bounce off them, the follower gets round. */
  obstacles?: readonly Obstacle[]
}

export class World {
  readonly units: Unit[]
  readonly footprints: FootprintGround | null
  readonly obstacles: ObstacleField | null
  private queue: Command[] = []

  constructor(
    readonly mesh: NavMesh,
    inits: readonly UnitInit[],
    options: WorldOptions = {},
  ) {
    this.obstacles = options.obstacles?.length ? new ObstacleField(options.obstacles) : null
    this.units = inits.map((init) => this.createUnit(init))
    this.footprints = options.footprints ?? null
  }

  unit(id: string): Unit | undefined {
    return this.units.find((u) => u.id === id)
  }

  /** Queues an order for the next tick. */
  command(command: Command): void {
    this.queue.push(command)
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
    for (const u of this.units) this.update(u)
    // Every character in the data carries AcPisar (ASSUMPTION for the ones simulated here). The
    // manager ages the marks after the characters' actions, once per tick (FUN_0059bad0).
    const ground = this.footprints
    if (ground) {
      for (const u of this.units)
        leaveFootprint(u.footprints, u, this.mesh.sectors[u.sector], ground)
      for (const pool of ground.pools) pool.tick()
    }
  }

  /** How the unit moves now. */
  static mode(u: Unit): MoveMode {
    return u.crouched ? 'crawl' : u.running ? 'run' : 'walk'
  }

  /** World units per tick for the unit's posture and order, before the water factor. */
  static baseSpeed(u: Unit): number {
    return u.crouched ? CRAWL_SPEED : u.running ? u.runSpeed : WALK_SPEED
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
    return {
      id: init.id,
      anim: init.anim,
      runSpeed: RUN_SPEEDS[init.anim] ?? DEFAULT_RUN_SPEED,
      sequences: init.sequences,
      radius: init.radius ?? UNIT_RADIUS,
      height: init.height ?? UNIT_HEIGHT,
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
      path: [],
      routeIndex: 0,
      grid: null,
      follower: freshFollower(),
      blocked: false,
      stepDistance: 0,
      sequence: SEQ.idle,
      frame: 0,
      distancePos: 0,
      timePos: 0,
      transition: null,
      // The game seeds it with the character's name (ASSUMPTION: the MIS token).
      footprints: createFootprintWalker(init.id),
    }
  }

  private apply(command: Command): void {
    const u = this.unit(command.unit)
    if (!u) return
    if (command.type === 'stop') {
      this.endOrder(u)
    } else if (command.type === 'crouch') {
      if (u.crouched === command.crouched) return
      u.crouched = command.crouched
      u.running = false
      if (u.sequences[SEQ.crouch]) {
        u.transition = { reverse: !command.crouched }
        this.setSequence(u, SEQ.crouch)
      }
    } else {
      if (u.sector < 0) return
      const route = findPath(this.mesh, [u.x, u.y], u.sector, [command.x, command.y])
      // Without a route the game has already emptied the follower (FUN_0048d1c0): the previous
      // order is gone too.
      if (!route) {
        this.endOrder(u)
        return
      }
      if (Math.hypot(route.goal[0] - u.x, route.goal[1] - u.y) < ARRIVED_DISTANCE) {
        this.endOrder(u)
        return
      }
      u.route = route
      u.path = route.points.map((p) => [p[0], p[1]] as Point)
      u.routeIndex = 0
      u.grid = null
      u.follower = freshFollower()
      // The game only takes the run flag when the character is not crouched (FUN_0041e7d0).
      u.running = command.run && !u.crouched
    }
  }

  private update(u: Unit): void {
    u.stepDistance = 0
    if (u.transition) {
      this.updateTransition(u)
      return
    }
    if (u.path.length > 0) this.walk(u)
    else this.idle(u)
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
   * The motor walking to the route follower's current point (FUN_00442a60, sub-state 2). A point
   * less than 1 away is reached: the motor reports it and stands still this tick; the next point
   * comes on the next tick. Within four steps of the point it walks in equal steps that end on
   * it; in water (sector types 1 and 3) at half that.
   *
   * The step always goes straight to the point. The facing is apart: it turns all the way to
   * `heading` in one tick (half of the way in water), and `heading` follows the direction to the
   * point only while the point is more than √1.5 radii away.
   */
  private walk(u: Unit): void {
    const [px, py] = u.path[0]!
    const d2 = (px - u.x) ** 2 + (py - u.y) ** 2
    if (d2 < 1) {
      this.pointReached(u)
      if (u.path.length === 0) u.running = false
      return
    }
    const d = Math.sqrt(d2)
    const toPoint = degrees(Math.atan2(py - u.y, px - u.x))
    if (d2 > HEADING_RADII * u.radius * u.radius) u.heading = toPoint
    let turn = wrap180(u.heading - u.angle)
    let v = World.baseSpeed(u)
    if (d2 < ARRIVAL_TICKS * ARRIVAL_TICKS * v * v) v = d / Math.ceil(d / v)
    if (u.sector >= 0 && this.mesh.sectors[u.sector]!.water) {
      v *= WATER_SPEED_FACTOR
      turn *= WATER_SPEED_FACTOR
    }
    const k = Math.min(v, d) / d

    const x0 = u.x
    const y0 = u.y
    const step = this.move(u, (px - x0) * k, (py - y0) * k)
    this.updateSector(u)
    if (u.route) {
      const index = u.route.sectors.indexOf(u.sector, u.routeIndex)
      if (index > u.routeIndex) u.routeIndex = index
    }
    for (const obstacle of step.contacts) this.bumped(u, obstacle)

    const dx = u.x - x0
    const dy = u.y - y0
    u.stepDistance = Math.hypot(dx, dy)
    u.angle = (((u.angle + turn) % 360) + 360) % 360

    const name = u.crouched ? SEQ.crawl : u.running ? SEQ.run : SEQ.walk
    if (u.sequence !== name) this.setSequence(u, name)
    // The game advances the clock by the displacement projected on the facing (FUN_00582d50).
    const facing = radians(u.angle)
    u.distancePos += dx * Math.cos(facing) + dy * Math.sin(facing)
    const seq = u.sequences[name]
    u.frame = seq ? frameAt(u.distancePos, seq.distance, seq.frames, seq.loop) : 0
    if (u.path.length === 0) u.running = false
  }

  /**
   * One step of the character's physics (FUN_00440430 with FUN_00440270). The step is at most
   * the body's radius long (SimPeaton method 16). Up to three attempts: a step that crosses a
   * wall is cut where it meets it, plus 0.01 back in (FUN_00439030); one that ends touching an
   * obstacle is bent round it (FUN_0043ec10 → FUN_0043e9d0). The first valid attempt is taken;
   * with none, the unit stays where it is this tick (SimPeaton method 12).
   */
  private move(u: Unit, dx: number, dy: number): { contacts: number[] } {
    const contacts: number[] = []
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
      const wall = traceSegment(this.mesh, [u.x, u.y], [cx, cy], u.z)
      if (wall) {
        vx = vx * wall.t + wall.nx * 0.01
        vy = vy * wall.t + wall.ny * 0.01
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

  /** The route follower's point reached (FUN_0048dfb0): the next one, or back to the route. */
  private pointReached(u: Unit): void {
    u.follower.messages++
    u.path.shift()
    if (u.grid && u.path.length === 0) this.backToRoute(u)
  }

  /**
   * The end of a local search's cells (FUN_0048dfb0): the route goes on from the sector the unit
   * is in, if that sector is on it; otherwise the order ends (FUN_0048d750).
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
    u.path = routeThrough(this.mesh, [u.x, u.y], route.sectors.slice(index), route.goal)
  }

  /**
   * The route follower told that the unit bumped into an obstacle (MSGA_COLISION_DINAMICA_COSA,
   * FUN_0048e940). An obstacle on the point it is walking to: the order ends if that is the
   * destination, the point is skipped if it is a cell of a local search. Otherwise, on the
   * route, a local search; if that fails on the last stretch, the order ends.
   */
  private bumped(u: Unit, obstacle: number): void {
    const route = u.route
    if (!route || u.path.length === 0 || !this.obstacles) return
    u.follower.messages++
    const last = u.routeIndex >= route.sectors.length - 1
    const target = u.grid
      ? u.path[0]!
      : route.points[Math.min(u.routeIndex, route.points.length - 1)]!
    if (this.obstacles.overlapsCircle(obstacle, target[0], target[1], u.radius)) {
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
   * FUN_0048e1b0: cells to get round the obstacle. Not again within 20 messages of a failure, nor
   * against the same obstacle less than 8 from where it failed. In the destination's sector,
   * straight to the destination; otherwise back to the route further on (SeekBackToPath), or
   * to one of the next route points (the first one brought within 125 if it is 250 or more
   * away; the others only within 250), or halfway to it.
   */
  private localSearch(u: Unit, obstacle: number): boolean {
    const field = this.obstacles!
    const route = u.route!
    const memory = u.follower
    const here: Point = [u.x, u.y]
    const near = Math.hypot(u.x - memory.failX, u.y - memory.failY) < 8
    if (obstacle === memory.failObstacle && near) return false
    if (memory.messages < memory.failAt + 20) return false

    const n = route.sectors.length
    let cells: Point[] | null = null
    if (u.sector === route.sectors[n - 1]) {
      cells = seekToPoint(this.mesh, field, here, route.goal, true)
    } else {
      // The route point being walked to: point k, the crossing between sectors k − 1 and k.
      const k = u.routeIndex + 1
      const aims = backToPathSectors(this.mesh, route.sectors, k + 1, field.obstacles[obstacle]!)
      cells = seekBackToPath(this.mesh, field, here, obstacle, aims)
      for (let idx = k + 1; !cells && idx <= n; idx++) {
        let w: Point = route.points[idx - 1]!
        let d2 = (w[0] - u.x) ** 2 + (w[1] - u.y) ** 2
        if (idx === k + 1 && d2 >= 62500) {
          const d = Math.sqrt(d2)
          w = [u.x + ((w[0] - u.x) * 125) / d, u.y + ((w[1] - u.y) * 125) / d]
          d2 = 15625
        }
        if (d2 >= 62500) continue
        cells = seekToPoint(this.mesh, field, here, w, idx === n)
        if (!cells) {
          cells = seekToPoint(this.mesh, field, here, [(w[0] + u.x) / 2, (w[1] + u.y) / 2])
        }
      }
    }
    if (cells) {
      u.path = cells
      u.grid = { obstacle }
      u.follower = { ...memory, failAt: -100, failObstacle: -1 }
      return true
    }
    u.follower = {
      ...memory,
      failAt: memory.messages,
      failObstacle: obstacle,
      failX: u.x,
      failY: u.y,
    }
    return false
  }

  /** The order is over: done, given up or stopped (FUN_0048d750, FUN_0048d060). */
  private endOrder(u: Unit): void {
    u.path = []
    u.grid = null
    u.running = false
  }

  private idle(u: Unit): void {
    // Crouched and still: keep the crawling pose where it stopped (ASSUMPTION).
    if (u.crouched) {
      if (u.sequence !== SEQ.crawl) this.setSequence(u, SEQ.crawl)
      return
    }
    if (u.sequence !== SEQ.idle) this.setSequence(u, SEQ.idle)
    u.timePos += 1
    const seq = u.sequences[SEQ.idle]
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
    const current = this.mesh.sectors[u.sector]
    if (!current || !containsPoint(current.points, u.x, u.y)) {
      // Neighbours first: a step never crosses more than one edge.
      const next = current?.portals.find((p) =>
        containsPoint(this.mesh.sectors[p.to]!.points, u.x, u.y),
      )
      const found = next ? next.to : locate(this.mesh, u.x, u.y, u.z)
      if (found >= 0) u.sector = found
    }
    if (u.sector >= 0) u.z = sectorZ(this.mesh.sectors[u.sector]!, u.x, u.y)
  }
}

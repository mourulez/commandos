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
  WALK_SPEED,
  WATER_SPEED_FACTOR,
} from './constants'
import {
  containsPoint,
  locate,
  nearestWalkablePoint,
  sectorZ,
  type NavMesh,
  type Point,
} from './nav/navMesh'
import { findPath, type Route } from './nav/path'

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
}

export interface Unit {
  readonly id: string
  readonly anim: string
  readonly runSpeed: number
  readonly sequences: Readonly<Record<string, SequenceInfo>>
  x: number
  y: number
  z: number
  angle: number
  /** Position and angle at the start of the last tick, for the render to interpolate. */
  prevX: number
  prevY: number
  prevZ: number
  /** Sector under the unit (index in the nav mesh), -1 if none. */
  sector: number
  crouched: boolean
  /** The current order is a run (ignored while crouched, as in the game). */
  running: boolean
  /** Route of the last order, for debugging; `path` is what is left of it. */
  route: Route | null
  path: Point[]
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

export type Command =
  | { type: 'moveTo'; unit: string; x: number; y: number; run: boolean }
  | { type: 'crouch'; unit: string; crouched: boolean }
  | { type: 'stop'; unit: string }

export interface WorldOptions {
  /** Snow marks: where they go. Without it nobody leaves any. */
  footprints?: FootprintGround
}

export class World {
  readonly units: Unit[]
  readonly footprints: FootprintGround | null
  private queue: Command[] = []

  constructor(
    readonly mesh: NavMesh,
    inits: readonly UnitInit[],
    options: WorldOptions = {},
  ) {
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
      for (const u of this.units) leaveFootprint(u.footprints, u, this.mesh.sectors[u.sector], ground)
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
      x,
      y,
      z,
      angle: init.angle,
      prevX: x,
      prevY: y,
      prevZ: z,
      sector,
      crouched: false,
      running: false,
      route: null,
      path: [],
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
      u.path = []
      u.running = false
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
      if (!route) return
      const end = route.points[route.points.length - 1]!
      if (Math.hypot(end[0] - u.x, end[1] - u.y) < ARRIVED_DISTANCE) {
        u.path = []
        return
      }
      u.route = route
      u.path = route.points.map((p) => [p[0], p[1]] as Point)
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

  private walk(u: Unit): void {
    let v = World.baseSpeed(u)
    if (u.sector >= 0 && this.mesh.sectors[u.sector]!.water) v *= WATER_SPEED_FACTOR
    const remaining = pathLength(u)
    if (remaining < ARRIVAL_TICKS * v) v = remaining / Math.ceil(remaining / v)

    const x0 = u.x
    const y0 = u.y
    let left = v
    while (left > 1e-9 && u.path.length > 0) {
      const [tx, ty] = u.path[0]!
      const d = Math.hypot(tx - u.x, ty - u.y)
      if (d <= left) {
        u.x = tx
        u.y = ty
        left -= d
        u.path.shift()
      } else {
        u.x += ((tx - u.x) / d) * left
        u.y += ((ty - u.y) / d) * left
        left = 0
      }
    }
    const dx = u.x - x0
    const dy = u.y - y0
    u.stepDistance = Math.hypot(dx, dy)
    if (u.stepDistance > 1e-9) u.angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360
    this.updateSector(u)

    const name = u.crouched ? SEQ.crawl : u.running ? SEQ.run : SEQ.walk
    if (u.sequence !== name) this.setSequence(u, name)
    // The game advances the clock by the displacement projected on the facing (FUN_00582d50);
    // the facing is the direction just walked, so it is the whole step.
    u.distancePos += u.stepDistance
    const seq = u.sequences[name]
    u.frame = seq ? frameAt(u.distancePos, seq.distance, seq.frames, seq.loop) : 0
    if (u.path.length === 0) u.running = false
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

function pathLength(u: Unit): number {
  let total = 0
  let px = u.x
  let py = u.y
  for (const [x, y] of u.path) {
    total += Math.hypot(x - px, y - py)
    px = x
    py = y
  }
  return total
}

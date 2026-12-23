// A save of the whole simulation (docs/motor/guardado.md): `World.dump` and `World.restore`.

import type { Siren } from '../../alarm'
import type { SoldierBrains } from '../../soldiers'
import type { Debris } from '../../debris'
import type { TileSwap } from '../../destructible'
import type { FootprintGround, FootprintPool } from '../../footprints'
import type { MissionMark, MissionNotice, MissionState } from '../../mission'
import type { NavMesh } from '../../nav/navMesh'
import type { Noise, OneShotNoise } from '../../noise'
import type { MissionScore, MissionTally } from '../../score'
import type { Shake } from '../../shake'
import type { Puff } from '../../shot'
import type { PlayedSound } from '../../sound'
import type { Spark, Sparks } from '../../sparks'
import type { TrailPrint } from '../../trail'
import type { WaterState } from '../../water'
import type { Said } from '../actions'
import type { BloodPool } from '../impacts/death'
import type { Dust } from '../impacts/dust'
import type { Crater } from '../impacts/explosions'
import type { Flash } from '../impacts/flashes'
import type { ShotReport } from '../impacts/shots'
import type { Sim } from '../internals'
import type { Command } from '../orders'
import { placeHulls } from '../vehicles/hulls'
import {
  type Codec,
  damaged,
  each,
  flag,
  four,
  key,
  type Json,
  type Later,
  list,
  MISSION,
  num,
  oneOf,
  optional,
  orNull,
  otherMission,
  pair,
  part,
  REBUILT,
  record,
  row,
  SaveError,
  text,
  texts,
  triple,
  variant,
} from './codec'
import { destructible, object } from './object'
import { noise, unit, verbId, verbTarget } from './unit'

export { SaveError } from './codec'

/**
 * The version of the format. One more every time a save written before would not mean the same:
 * a field more or less, or one that means something else.
 */
export const SAVE_VERSION = 7

/** Plain JSON: `JSON.stringify` and `JSON.parse` leave it as it is. */
export interface WorldSave {
  version: number
  /** Of `state` as text (`checksum`): a change in it is found out. */
  sum: number
  state: Json
}

const command = variant<Command, 'type'>('type', {
  moveTo: record<Extract<Command, { type: 'moveTo' }>>({
    type: oneOf('moveTo'),
    unit: text,
    x: num,
    y: num,
    run: flag,
    speed: optional(num),
    direct: optional(flag),
    sector: optional(num),
  }),
  crouch: record<Extract<Command, { type: 'crouch' }>>({
    type: oneOf('crouch'),
    unit: text,
    crouched: flag,
  }),
  stop: record<Extract<Command, { type: 'stop' }>>({ type: oneOf('stop'), unit: text }),
  face: record<Extract<Command, { type: 'face' }>>({ type: oneOf('face'), unit: text, angle: num }),
  verb: record<Extract<Command, { type: 'verb' }>>({
    type: oneOf('verb'),
    unit: text,
    verb: verbId,
    target: optional(orNull(verbTarget)),
  }),
  use: record<Extract<Command, { type: 'use' }>>({ type: oneOf('use'), unit: text, object: text }),
  climb: record<Extract<Command, { type: 'climb' }>>({
    type: oneOf('climb'),
    unit: text,
    face: num,
    x: num,
    y: num,
    z: num,
  }),
  climbTurn: record<Extract<Command, { type: 'climbTurn' }>>({
    type: oneOf('climbTurn'),
    unit: text,
    my: num,
  }),
})

// The effects.

const sparks = record<Sparks>({
  sparks: list(
    row<Spark>({
      live: flag,
      age: num,
      phase: num,
      color: num,
      x: num,
      y: num,
      xi: num,
      yi: num,
      vx: num,
      vy: num,
      ax: num,
      ay: num,
      k: num,
    }),
  ),
  life: num,
  angle: num,
  posRand: num,
  free: num,
  born: num,
  stopped: flag,
  countdown: num,
  x: num,
  y: num,
  lastX: num,
  lastY: num,
  box: four,
  seed: num,
  angleRand: num,
  gravity: num,
  colors: list(num),
  on: flag,
  done: flag,
})
const debris = record<Debris>({
  id: text,
  anim: text,
  sequence: text,
  x: num,
  y: num,
  z: num,
  prevX: num,
  prevY: num,
  prevZ: num,
  vx: num,
  vy: num,
  vz: num,
  gravity: num,
  fleeting: flag,
  life: num,
  bounces: num,
  sector: num,
  moving: flag,
  gone: flag,
  frame: oneOf(0),
  angle: oneOf(0),
  height: num,
  sparks: orNull(sparks),
  late: flag,
})
const dust = record<Dust>({
  id: text,
  at: triple,
  sector: num,
  born: num,
  until: num,
  puff: orNull(
    record<Puff>({
      power: num,
      type: num,
      side: orNull(oneOf(0, 1, 2)),
      once: flag,
      from: text,
    }),
  ),
  sparks: orNull(sparks),
})
const flash = record<Flash>({
  id: text,
  anim: text,
  sequence: text,
  x: num,
  y: num,
  z: num,
  angle: num,
  tick: num,
  ticks: num,
  element: optional(flag),
  shooter: optional(text),
  muzzle: optional(text),
  muzzleAnim: optional(text),
  hotspot: optional(num),
})

// The noises for the ears (docs/motor/ruidos-eventos.md).

const crater = record<Crater>({ id: text, x: num, y: num, z: num, sequence: text })
const bloodPool = record<BloodPool>({ id: text, x: num, y: num, z: num, sequence: text, tick: num })
const trailPrint = record<TrailPrint>({
  id: text,
  owner: text,
  x: num,
  y: num,
  z: num,
  sector: num,
  angle: num,
  n: num,
  life: num,
})

/**
 * The marks in the snow: the ring's from `tail` to `head`, both included. The rest of it is never
 * read before it is written.
 */
const pool: Codec<FootprintPool> = {
  dump: (p) => {
    const slots = ringSlots(p.tail, p.head, p.capacity)
    const marks = [p.x, p.y, p.dir, p.life].map((values) => slots.map((i) => values[i]!))
    return { tail: p.tail, head: p.head, version: p.version, marks }
  },
  load: (json, at, fresh, later) => {
    const p = fresh as FootprintPool
    const { tail, head, version, marks } = poolFields.load(json, at, undefined, later)
    if (!(tail < p.capacity && head < p.capacity) && p.capacity > 0)
      throw otherMission(at, `has more than ${p.capacity} marks`)
    const slots = ringSlots(tail, head, p.capacity)
    if (marks.length !== 4 || marks.some((values) => values.length !== slots.length))
      throw damaged(at, `has not ${slots.length} marks`)
    later.push(() => {
      Object.assign(p, { tail, head, version })
      ;[p.x, p.y, p.dir, p.life].forEach((values, k) =>
        slots.forEach((slot, i) => (values[slot] = marks[k]![i]!)),
      )
    })
    return p
  },
}
const poolFields = record<{ tail: number; head: number; version: number; marks: number[][] }>({
  tail: num,
  head: num,
  version: num,
  marks: list(list(num)),
})
function ringSlots(tail: number, head: number, capacity: number): number[] {
  if (capacity === 0) return []
  const count = ((head - tail + capacity) % capacity) + 1
  return Array.from({ length: count }, (_, i) => (tail + i) % capacity)
}

// How the mission goes (docs/motor/mision.md).

const missionCode = oneOf(1, 2, 3, 4, 5, 6, 7, 8)
const missionMark = part<MissionMark>({ id: key, sound: MISSION, marked: flag, done: flag })
const tally = record<MissionTally>({ soldiers: num, vehicles: num, buildings: num })
const mission = part<MissionState>({
  script: MISSION,
  parTicks: MISSION,
  exit: MISSION,
  commandos: each(missionMark),
  objectives: each(missionMark),
  vehicles: each(missionMark),
  total: MISSION,
  on: flag,
  waiting: flag,
  countdown: num,
  pending: orNull(missionCode),
  held: orNull(missionCode),
  toldDead: flag,
  toldVehicle: flag,
  rearmed: flag,
  over: flag,
  ticks: num,
  lost: num,
  destroyed: tally,
  counted: texts,
  // The ones the engine has not taken yet, as what is said and what sounds.
  notices: list(
    record<MissionNotice>({
      code: missionCode,
      result: oneOf('won', 'lost', 'warning'),
      score: record<MissionScore>({
        ticks: num,
        parTicks: num,
        lost: num,
        commandos: num,
        destroyed: tally,
        total: tally,
      }),
    }),
  ),
})

/** Whether there is a mission comes with its data: both have it, or neither. */
const missionOrNone: Codec<MissionState | null> = {
  ...orNull(mission),
  load: (json, at, fresh, later) => {
    if (json === null && fresh) throw otherMission(at, 'is only in this one')
    return orNull(mission).load(json, at, fresh, later)
  },
}

/** The mission's map, which is not saved: only how many sectors it has, to know it again. */
const mesh: Codec<NavMesh> = {
  dump: (m) => m.sectors.length,
  load: (json, at, fresh) => {
    if (json !== fresh?.sectors.length)
      throw otherMission(at, `has ${json} sectors, not ${fresh?.sectors.length}`)
    return fresh as NavMesh
  },
}

const world = part<Sim>({
  mesh,
  units: each(unit),
  objects: each(object),
  destructibles: each(destructible),
  footprints: orNull(
    part<FootprintGround>({ pools: each(pool), baseOfSector: MISSION, project: MISSION }),
  ),
  // The CHOQ's (`choq`) and the vehicles' hulls (`placeHulls`).
  obstacles: REBUILT,
  hullKey: REBUILT,
  choq: MISSION,
  noObstacles: MISSION,
  // The destructibles' own: `swapsOf`.
  tileSwaps: REBUILT,
  water: orNull(
    part<WaterState>({
      velInc: MISSION,
      angInc: MISSION,
      sinInc: MISSION,
      driftX: num,
      driftY: num,
      phase: num,
    }),
  ),
  tick: num,
  craters: list(crater),
  bloodPools: list(bloodPool),
  flashes: list(flash),
  debris: list(debris),
  dusts: list(dust),
  shake: orNull(record<Shake>({ on: flag, ticks: num, amplitude: num, counter: num })),
  lastShot: orNull(
    record<ShotReport>({
      tick: num,
      shooter: text,
      target: orNull(text),
      outcome: oneOf('hit', 'miss', 'burst', 'range', 'line'),
    }),
  ),
  trail: list(trailPrint),
  // The last tick's can still be heard in the next one.
  noises: list(record<OneShotNoise>({ ...noise, age: num })),
  lastingNoises: list(record<Noise>(noise)),
  mission: missionOrNone,
  // They have been handed out already: every tick starts with none (`World.step`).
  events: REBUILT,
  // Functions, that whoever makes the new world gives it again.
  eventConsumers: MISSION,
  siren: part<Siren>({ ready: flag, sounding: flag, volume: num }),
  alarm: MISSION,
  spentSensors: texts,
  brains: part<SoldierBrains>({ waits: num, smoking: num }),
  houses: MISSION,
  fallenHouses: texts,
  queue: list(command),
  said: list(record<Said>({ unit: text, line: oneOf('MV', 'SD', 'DI', 'NM', 'IM') })),
  sounds: list(record<PlayedSound>({ effect: text, volume: num, at: optional(pair) })),
  // Made at the start of every tick (`World.step`) from what each one moved in the last one.
  moves: REBUILT,
  project: MISSION,
  snow: MISSION,
  climbable: MISSION,
  // Built when they are first needed.
  faces: REBUILT,
  diveMesh: REBUILT,
  debrisSequences: MISSION,
  physicsSeed: num,
  debrisSeed: num,
  debrisThrown: num,
  dustSeed: num,
  dustMade: num,
  sparksMade: num,
  particlesMade: num,
})

/** The tiles swapped, in order: each one, whose it is and which of its `swaps`. */
function swapsOf(w: Sim): [number, number][] {
  return w.tileSwaps.map((swap) => {
    const d = w.destructibles.findIndex(({ swaps }) => swaps.includes(swap))
    if (d < 0) throw new Error(`A save does not know whose the tile swap of ${swap.poly} is`)
    return [d, w.destructibles[d]!.swaps.indexOf(swap)]
  })
}
const swaps = list(pair)

/** FNV-1a, 32 bits. */
function checksum(state: Json): number {
  const json = JSON.stringify(state)
  let sum = 0x811c9dc5
  for (let i = 0; i < json.length; i++) sum = Math.imul(sum ^ json.charCodeAt(i), 0x1000193)
  return sum >>> 0
}

/** `World.dump`. */
export function dumpWorld(w: Sim): WorldSave {
  // Their counters are saved once, as the world's (`brains`).
  for (const { id, behaviour } of w.units) {
    const memory = behaviour?.memory
    if (memory?.kind === 'smoker' && memory.clock.brains !== w.brains)
      throw new Error(`${id} counts with other brains than the world's`)
  }
  const state = { world: world.dump(w, 'world'), swaps: swaps.dump(swapsOf(w), 'swaps') }
  return { version: SAVE_VERSION, sum: checksum(state), state }
}

/**
 * `World.restore`. It reads and checks the whole save first, and only then changes the world: it
 * throws a `SaveError` with the world as it was, or restores it all.
 */
export function restoreWorld(w: Sim, save: unknown): void {
  if (w.tick !== 0) throw new Error('A save is restored in a new world')
  const { version, sum, state } = (save ?? {}) as Partial<WorldSave>
  if (typeof version !== 'number') throw damaged('it', 'has no version')
  if (version !== SAVE_VERSION)
    throw new SaveError('version', `The save has the format ${version}, not ${SAVE_VERSION}`)
  const parts = state as { world: Json; swaps: Json } | undefined
  if (!parts?.world || !parts.swaps) throw damaged('it', 'has no state')
  if (checksum(state!) !== sum) throw damaged('it', 'does not add up')
  const later: Later = []
  world.load(parts.world, 'world', w, later)
  const tiles = swaps.load(parts.swaps, 'swaps', undefined, later).map(([d, i]): TileSwap => {
    const swap = w.destructibles[d]?.swaps[i]
    if (!swap) throw otherMission('swaps', `has no tiles ${d}:${i}`)
    return swap
  })
  for (const change of later) change()
  w.tileSwaps.push(...tiles)
  placeHulls(w)
}

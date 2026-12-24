// What a save keeps of each character. The fields are explained where their types are.

import type { MotorArbiter, MotorClaim } from '../../arbiter'
import type { BrainState, Spot } from '../../brain'
import type { Burst } from '../../burst'
import type { ClimbEdge, ClimbMotor } from '../../climb'
import type { Custody } from '../../custody'
import type { FootprintWalker } from '../../footprints'
import type { GotoMotor, GoRound } from '../../goRound'
import type { GunnerState } from '../../gunner'
import type { Point } from '../../nav/navMesh'
import type { Route } from '../../nav/path'
import { NOISE, type Noise, type NoiseCode } from '../../noise'
import type { Masks } from '../../objects'
import type { RouteMemory } from '../../patrol'
import type { CrewState } from '../../patrolBoat'
import type { Sight } from '../../sight'
import type { GunState } from '../../soldierGun'
import type { SmokeClock, SmokerMemory } from '../../soldiers'
import type { AttachedSound } from '../../sound'
import type { CorporalMemory, PlaceMemory, SquadTarget, TargetOrder } from '../../squad'
import type { TrailWalker } from '../../trail'
import type { TurretState } from '../../turret'
import type { Pose, VehicleState } from '../../vehicle'
import type { VerbAction, VerbTarget, WeaponHold } from '../../verbAction'
import { type Kit, type KitAboard, VERB_IDS, type VerbSlot, type Weapon } from '../../verbs'
import type { VisionState } from '../../vision'
import type { WakeState } from '../../wake'
import type { WalkerSim } from '../../walker'
import type { Follow, WalkMemory } from '../../walkOrder'
import type { LookoutState, PrintEntry, WatchState } from '../../watch'
import type { DeathState } from '../impacts/death'
import { setHeight } from '../poses'
import type { Behaviour, BehaviourMemory, Energy, Unit } from '../unit'
import type { Aboard } from '../vehicles/boarding'
import type { BarrelCarry } from '../verbs/barrel'
import type { BombEntry, BombHandler } from '../verbs/bomb'
import type { ClimbAction } from '../verbs/climbing'
import type { DecoyHandler } from '../verbs/decoy'
import type { GrappleCarry } from '../verbs/grapple'
import type { ItemHandler } from '../verbs/item'
import type { TrapHandler } from '../verbs/trap'
import type { UseAction } from '../verbs/use'
import type { FollowerMemory } from '../walking/motor'
import {
  type Codec,
  each,
  flag,
  key,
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
  text,
  triple,
  typed,
  variant,
} from './codec'

export const verbId = oneOf(...VERB_IDS)
export const sound = record<AttachedSound>({ effect: text, volume: num })
export const verbTarget = record<VerbTarget>({
  x: num,
  y: num,
  unit: orNull(text),
  object: optional(orNull(text)),
})

/** All of them: one that is missing does not compile. */
const noiseCode: Codec<NoiseCode> = oneOf(
  ...(['DIS1', 'ALTO', 'VMUE', 'DETE', 'ALRM', 'ATAK', 'ESPI'] as const),
  ...(['QIEN', 'SOLD', 'LADR', 'SIRN', 'TELF', 'CLXN', 'DCOY'] as const),
  ...(['TKTK', 'CLBA', 'FTRN', 'PING', 'PIPA', 'FUSL', 'MET0'] as const),
  ...(['MET1', 'METL', 'METT', 'XGRA', 'TNKS', 'XPLO', 'MXPL'] as const),
)
export const noise = {
  kind: oneOf(NOISE.ambient, NOISE.attention, NOISE.danger),
  code: noiseCode,
  by: text,
  at: triple,
  sector: num,
}

// Walking.

const route = record<Route>({
  points: list<Point>(pair),
  sectors: list(num),
  goal: pair,
  exact: flag,
})
const follower = record<FollowerMemory>({
  messages: num,
  failAt: num,
  failObstacle: orNull(text),
  failX: num,
  failY: num,
  onTarget: num,
})
const walkerSim = record<WalkerSim>({
  vx: num,
  vy: num,
  turn: num,
  lastX: num,
  lastY: num,
  moving: flag,
  wallsOff: flag,
  wallsHeld: flag,
  wallTouched: flag,
  pushX: num,
  pushY: num,
})
const goRound = record<GoRound>({
  mode: oneOf(0, 1, 2),
  active: flag,
  tick: num,
  cx: num,
  cy: num,
  rho: num,
  exit: num,
  side: oneOf(0, 1),
  bx: num,
  by: num,
  tx: num,
  ty: num,
  end: num,
  heading: num,
  edgeSide: oneOf(0, 1),
})
const gotoMotor = record<GotoMotor>({
  pending: flag,
  objective: pair,
  target: pair,
  intermediate: flag,
  facing: oneOf(0, 1, 2),
  reached: orNull(pair),
  round: goRound,
})
const footprints = record<FootprintWalker>({
  lastX: num,
  lastY: num,
  lastZ: num,
  steps: num,
  random: num,
})
const trail = record<TrailWalker>({
  lastX: num,
  lastY: num,
  lastZ: num,
  lastAngle: num,
  count: num,
})

// The patrols: `Behaviour.memory`.

const routeMemory = part<RouteMemory>({
  kind: oneOf('route'),
  state: oneOf('start', 'walking', 'arrived', 'done', 'stuck', 'waiting', 'leaving'),
  sub: num,
  index: num,
  previous: num,
  step: num,
  countdown: num,
  speed: num,
  entry: pair,
  house: flag,
  route: num,
  pending: orNull(num),
  awaits: flag,
  inverted: flag,
})
const smokeClock = part<SmokeClock>({ countdown: num, smoking: flag, brains: MISSION })
const walk = record<WalkMemory>({
  mode: num,
  before: num,
  paused: flag,
  direct: flag,
  searching: flag,
  wait: num,
  checks: num,
  inPlace: num,
  speed: num,
  point: triple,
  follow: orNull(record<Follow>({ ref: text, across: num, along: num, angle: num, file: flag })),
  route: orNull(triple),
  news: orNull(oneOf('arrived', 'crisis', 'far', 'lost')),
})
const memory = variant<BehaviourMemory, 'kind'>('kind', {
  route: routeMemory,
  corporal: part<CorporalMemory>({
    kind: oneOf('corporal'),
    corporal: text,
    casualties: num,
    body: num,
    destination: orNull(triple),
    state: num,
    ticks: num,
    targets: list(
      record<SquadTarget>({
        id: text,
        mode: num,
        at: triple,
        by: triple,
        unseen: num,
        changed: flag,
      }),
    ),
    walk,
    facing: num,
    turning: flag,
    turnFrom: num,
    changed: flag,
    blocked: flag,
    speed: num,
    legSpeed: num,
    order: list(text),
    route: orNull(routeMemory),
  }),
  place: part<PlaceMemory>({
    kind: oneOf('place'),
    flagged: flag,
    target: orNull(text),
    offset: pair,
    aiming: flag,
    mode: num,
    attacking: flag,
    order: orNull(
      record<TargetOrder>({ target: text, at: triple, by: triple, offset: pair, fireNow: flag }),
    ),
    seen: num,
    spin: num,
    walk,
  }),
  smoker: part<SmokerMemory>({
    kind: oneOf('smoker'),
    settled: flag,
    home: num,
    clock: smokeClock,
  }),
})
/** Of a behaviour, its memory: the rest is code, and the mission's data it was made with. */
const behaviour: Codec<Behaviour | null> = {
  dump: (b, at) => {
    const own = (b as Behaviour | null)?.memory
    if (b && own === undefined)
      throw new Error(`${at} does not say what it keeps between ticks (Behaviour.memory)`)
    return own ? memory.dump(own, at) : null
  },
  load: (json, at, fresh, later) => {
    const b = (fresh ?? null) as Behaviour | null
    const kind = (json as { kind?: string } | null)?.kind
    if (kind !== b?.memory?.kind) throw otherMission(at, `is ${kind}, not ${b?.memory?.kind}`)
    if (b?.memory) memory.load(json, at, b.memory, later)
    return b
  },
}

// The soldiers.

const vision = part<VisionState>({
  range: num,
  aperture: num,
  baseRange: MISSION,
  baseAperture: MISSION,
  zoomed: flag,
  head: num,
  headTarget: num,
  headPriority: num,
  turn: MISSION,
  height: MISSION,
  eyes: MISSION,
})
const watch = part<WatchState>({
  sweep: MISSION,
  period: MISSION,
  elliptic: MISSION,
  charisma: MISSION,
  clock: num,
  sweepOverride: orNull(num),
  fixed: flag,
  fixedOn: orNull(text),
  point: triple,
  lastPoint: triple,
  zoomClock: num,
  lost: num,
  head: num,
  printCount: num,
  prints: list(
    record<PrintEntry>({ active: flag, life: num, n: num, angle: num, owner: orNull(text) }),
  ),
})
const lookout = record<LookoutState>({
  angle: num,
  fixed: orNull(
    record<NonNullable<LookoutState['fixed']>>({ id: text, at: orNull(triple), last: triple }),
  ),
})

type Of<T, K extends keyof T> = NonNullable<T[K]>
const spot = record<Spot>({ x: num, y: num, z: num, sector: num })
const brain = part<BrainState>({
  kind: MISSION,
  nerv: MISSION,
  charisma: MISSION,
  state: num,
  event: num,
  counter: num,
  home: orNull(record<Of<BrainState, 'home'>>({ x: num, y: num, z: num, angle: num })),
  returnPoint: triple,
  away: flag,
  extended: flag,
  seeking: flag,
  blocked: flag,
  sentry: MISSION,
  sentryClock: num,
  target: orNull(
    record<Of<BrainState, 'target'>>({ id: text, x: num, y: num, z: num, sector: num, dist2: num }),
  ),
  lastSeen: orNull(record<Of<BrainState, 'lastSeen'>>({ id: text, at: triple })),
  lastEnemy: orNull(text),
  lastTarget: orNull(
    record<Of<BrainState, 'lastTarget'>>({ id: text, x: num, y: num, z: num, sector: num }),
  ),
  aimAngle: num,
  firingAt: orNull(text),
  moving: flag,
  deadEnemy: flag,
  seenCount: num,
  enemies: list(text),
  deadSeen: flag,
  bodySeen: flag,
  body: orNull(spot),
  mustAlarm: flag,
  hit: flag,
  footprintSeen: flag,
  footprint: orNull(
    record<Of<BrainState, 'footprint'>>({
      id: text,
      x: num,
      y: num,
      z: num,
      sector: num,
      angle: num,
    }),
  ),
  pending: orNull(
    record<Of<BrainState, 'pending'>>({
      id: text,
      x: num,
      y: num,
      z: num,
      sector: num,
      angle: num,
      owner: text,
    }),
  ),
  dangerHeard: flag,
  attentionHeard: flag,
  dangerWait: num,
  attentionWait: num,
  noise: orNull(spot),
  noiseBy: orNull(text),
  noiseTarget: flag,
  pendingNoise: orNull(spot),
  footprintLook: flag,
  marked: orNull(text),
  sides: num,
  attacking: flag,
  fast: flag,
  smoke: orNull(smokeClock),
})
const gun = part<GunState>({
  active: flag,
  mode: num,
  weapon: MISSION,
  wait: num,
  phase: num,
  drawTicks: MISSION,
  fireTicks: MISSION,
  angle: num,
  burstAngle: num,
  burstStep: num,
  burst: flag,
  reload: MISSION,
  count: num,
  target: orNull(text),
  point: orNull(triple),
  random: num,
})
const gunner = part<GunnerState>({
  state: num,
  nest: MISSION,
  range: MISSION,
  charisma: MISSION,
  count: num,
  attention: num,
  focus: num,
  alerted: flag,
  hit: flag,
  target: orNull(text),
  hasTarget: flag,
  aim: triple,
  step: triple,
  seen: triple,
  rest: orNull(num),
  halted: flag,
  body: flag,
  bodySaid: flag,
  alarmIn: num,
})
const burst = record<Burst>({
  left: num,
  rounds: num,
  offset: pair,
  z: num,
  step: num,
  velocity: pair,
  seed: num,
})
const turret = part<TurretState>({
  anim: MISSION,
  position: MISSION,
  left: MISSION,
  right: MISSION,
  cannon: MISSION,
  safety: MISSION,
  minRange: MISSION,
  arc: MISSION,
  rounds: MISSION,
  reload: MISSION,
  sound: MISSION,
  state: num,
  angle: num,
  target: num,
  steps: num,
  step: num,
  rel: num,
  aim: triple,
  reloadCount: num,
  crossed: MISSION,
  sequence: text,
  burst: orNull(burst),
})
const crew = part<CrewState>({
  state: num,
  charisma: MISSION,
  target: orNull(text),
  aim: triple,
  dist2: num,
  paused: flag,
})

// The vehicles and the wakes, the objects' too.

const pose = record<Pose>({ x: num, y: num, angle: num })
export const vehicle = part<VehicleState>({
  kind: MISSION,
  maxSpeed: MISSION,
  radius: MISSION,
  hull: MISSION,
  sequence: MISSION,
  sound: MISSION,
  reverseAngle: MISSION,
  turnCap: MISSION,
  drive: oneOf(0, 2, 3),
  hasGoal: flag,
  goal: orNull(pair),
  target: orNull(pair),
  speed: num,
  gaveUp: flag,
  reached: orNull(pair),
  unreachable: orNull(pair),
  history: orNull(record<Of<VehicleState, 'history'>>({ last: pose, before: pose })),
  reversals: num,
  turnReversals: num,
  bearing: num,
  carAsk: orNull(record<Of<VehicleState, 'carAsk'>>({ dx: num, dy: num, turn: num })),
  rudderAsked: num,
  rudder: num,
  speedAsked: num,
  landTouched: flag,
  wallHit: flag,
  paddles: record<VehicleState['paddles']>({ left: num, right: num }),
  pilot: flag,
  lastStep: record<VehicleState['lastStep']>({ dx: num, dy: num }),
  ticks: num,
  moving: flag,
  fade: num,
  soundOn: flag,
  soundVolume: num,
})
export const wake = part<WakeState>({
  count: MISSION,
  life: MISSION,
  fixedAngles: MISSION,
  hoses: MISSION,
  speed: MISSION,
  state: typed(),
  age: typed(),
  frame: typed(),
  hose: typed(),
  px: typed(),
  py: typed(),
  vx: typed(),
  vy: typed(),
  ix: typed(),
  iy: typed(),
  free: num,
  spawned: num,
  hoseIndex: num,
  cycle: num,
  angle: num,
  emitX: num,
  emitY: num,
  lastX: num,
  lastY: num,
  moving: flag,
  boxX: num,
  boxY: num,
  boxW: MISSION,
  boxH: MISSION,
  drawn: flag,
  drawnBefore: flag,
})

// The commandos.

const weapon = oneOf('PISTOLA', 'MIRILLA', 'METRALLETA', 'BALLESTA', 'GRANADA', 'ARPON')
const kit = part<Kit>({
  verbs: each(part<VerbSlot>({ id: verbId, available: flag, allowed: flag, slotGroup: MISSION })),
  weapons: list(weapon),
  ammo: record<Record<Weapon, number>>({
    PISTOLA: num,
    MIRILLA: num,
    METRALLETA: num,
    BALLESTA: num,
    GRANADA: num,
    ARPON: num,
  }),
  doses: num,
  uses: orNull(num),
  carried: list(record<Kit['carried'][number]>({ token: text, macro: orNull(text) })),
  charisma: MISSION,
  running: orNull(verbId),
  climbing: flag,
  aboard: orNull(record<KitAboard>({ element: text, exit: verbId, allowed: list(verbId) })),
})
const verb = record<VerbAction>({
  verb: verbId,
  target: orNull(verbTarget),
  tick: num,
  phase: oneOf('approach', 'draw', 'aim', 'act', 'hold', 'end'),
  result: orNull(oneOf('done', 'NM', 'IM')),
  stub: flag,
  state: num,
  ticks: num,
  object: orNull(text),
  unit: orNull(text),
  angle: num,
  weapon: orNull(
    record<WeaponHold>({
      drawing: num,
      cooldown: num,
      shot: orNull(oneOf('element', 'point')),
      point: orNull(triple),
      burst: orNull(burst),
    }),
  ),
})
const use = record<UseAction>({
  state: num,
  object: text,
  unit: orNull(text),
  ticks: num,
  angle: num,
  board: orNull(pair),
  house: optional(flag),
  ladder: optional(flag),
})
const climbEdge = record<ClimbEdge>({
  sector: num,
  edge: num,
  neighbour: num,
  p: pair,
  q: pair,
  nx: num,
  ny: num,
  c: num,
})
const climb = part<ClimbAction>({
  walls: MISSION,
  state: oneOf(0, 2, 3, 4),
  ladder: orNull(text),
  edge: orNull(climbEdge),
  foot: orNull(pair),
  angle: num,
  ticks: num,
  animating: flag,
  motor: orNull(
    record<ClimbMotor>({
      phase: oneOf(6, 7, 8, 9, 10, 11, 12),
      edge: climbEdge,
      to: triple,
      from: triple,
      angle: num,
      body: num,
    }),
  ),
})

/**
 * The claims are compared by identity: the arbiter's are the ones of the unit's `claims`, by name
 * (`unit` links them again).
 */
const claim = record<MotorClaim>({ name: text, priority: num })
const claims: Codec<Map<string, MotorClaim>> = {
  dump: (map, at) => list(claim).dump([...(map as ReadonlyMap<string, MotorClaim>).values()], at),
  load: (json, at, _fresh, later) =>
    new Map(
      list(claim)
        .load(json, at, undefined, later)
        .map((c) => [c.name, c]),
    ),
}
const arbiter = part<MotorArbiter>({ owner: orNull(claim), waiting: list(claim) })

const fields = part<Unit>({
  id: key,
  anim: MISSION,
  name: MISSION,
  runSpeed: MISSION,
  energy: orNull(part<Energy>({ current: num, max: MISSION })),
  deathCharisma: MISSION,
  death: orNull(
    record<DeathState>({
      phase: oneOf('dying', 'falling', 'dead', 'body'),
      ticks: num,
      sequence: text,
      at: triple,
    }),
  ),
  hurt: num,
  holder: orNull(text),
  gone: flag,
  orderSpeed: orNull(num),
  held: flag,
  sequences: MISSION,
  radius: MISSION,
  fullHeight: MISSION,
  // From its verb (`setHeight`), once it is back.
  height: REBUILT,
  behaviour,
  priority: MISSION,
  x: num,
  y: num,
  z: num,
  angle: num,
  heading: num,
  prevX: num,
  prevY: num,
  prevZ: num,
  sector: num,
  crouched: flag,
  running: flag,
  route: orNull(route),
  destination: orNull(pair),
  path: list<Point>(pair),
  routeIndex: num,
  leg: num,
  grid: orNull(record<Of<Unit, 'grid'>>({ obstacle: orNull(text) })),
  follower,
  blocked: flag,
  stall: record<Unit['stall']>({ stuck: num, free: num }),
  sim: walkerSim,
  stepDistance: num,
  sequence: text,
  frame: num,
  distancePos: num,
  timePos: num,
  turnTo: orNull(num),
  goto: gotoMotor,
  transition: orNull(record<Of<Unit, 'transition'>>({ reverse: flag })),
  ambient: orNull(text),
  footprints: orNull(footprints),
  vision: orNull(vision),
  watch: orNull(watch),
  lookout: orNull(lookout),
  vehicle: orNull(vehicle),
  kit: orNull(kit),
  arbiter: orNull(arbiter),
  claims,
  verb: orNull(verb),
  seen: flag,
  camouflaged: flag,
  unlisted: flag,
  diving: flag,
  pose: orNull(record<Of<Unit, 'pose'>>({ name: text, speed: num })),
  sound: orNull(sound),
  gunSound: orNull(sound),
  heard: orNull(list(record<Noise>(noise))),
  decoys: orNull(part<DecoyHandler>({ tokens: MISSION, lit: flag, drops: num })),
  items: orNull(part<ItemHandler>({ object: MISSION, verb: MISSION, release: MISSION })),
  masks: record<Masks>({ pick: num, use: num }),
  barrel: orNull(record<BarrelCarry>({ state: num, ticks: num, object: orNull(text) })),
  grapple: orNull(record<GrappleCarry>({ state: num, body: orNull(text) })),
  use: orNull(use),
  climb: orNull(climb),
  bombs: orNull(
    part<BombHandler>({
      entries: each(part<BombEntry>({ token: MISSION, activable: MISSION, carried: flag })),
      drops: num,
    }),
  ),
  trap: orNull(part<TrapHandler>({ token: MISSION })),
  wake: orNull(wake),
  side: MISSION,
  alert: num,
  brain: orNull(brain),
  gun: orNull(gun),
  gunner: orNull(gunner),
  sight: orNull(record<Sight>({ tick: num, seen: list(text) })),
  patrolSpeed: orNull(num),
  trail: orNull(trail),
  aboard: orNull(record<Aboard>({ craft: text, seat: num, pilot: flag })),
  rider: orNull(part<Of<Unit, 'rider'>>({ skills: MISSION })),
  house: orNull(text),
  turret: orNull(turret),
  crew: orNull(crew),
  custody: part<Custody>({
    mode: num,
    owner: orNull(text),
    held: flag,
    step: num,
    walk: orNull(walk),
  }),
})

export const unit: Codec<Unit> = {
  dump: fields.dump,
  load: (json, at, fresh, later) => {
    const u = fields.load(json, at, fresh, later)
    later.push(() => {
      setHeight(u)
      const a = u.arbiter
      if (!a) return
      const own = (c: MotorClaim) => u.claims.get(c.name) ?? c
      a.owner = a.owner && own(a.owner)
      a.waiting.forEach((c, i) => (a.waiting[i] = own(c)))
    })
    return u
  },
}

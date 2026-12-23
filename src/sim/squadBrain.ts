// What a `.PATRULLAS` patrol does about the commandos and the bodies it sees, and about its own
// casualties: the corporal keeps the targets and gives the orders (AcpSargento), and each soldier
// goes for its own, aims and fires (AcpPatrullero).
// Pure, on the memories of squad.ts: the world carries it out (`SquadHost`). Only the patrols that
// arrest nobody react. See docs/motor/patrullas-reaccion.md.

import type { EntityPatrolCombat } from '@/formats/entities'
import { FL, type SightTarget } from './sight'
import { aimAt, fireOff, fireOn } from './soldierGun'
import {
  BACK_REACH,
  changeState,
  endTick,
  leaveFormation,
  leaveMode,
  type PlaceMemory,
  regroup,
  sendPlace,
  SOLDIER_MODE,
  type Squad,
  SQUAD_STATE,
  type SquadTarget,
  TARGET_MODE,
  type TargetOrder,
  weaponAway,
} from './squad'
import { fixWatch, type Point3, watchOn } from './watch'
import type { Unit } from './world'

/** The targets a corporal keeps, at most. */
const MAX_TARGETS = 10
/** AcpAndar goes to a point at this many times its speed (FUN_005409b0). */
const GO_FACTOR = 2
/** Its speed before any order (FUN_0053f4b0). */
const ANDAR_SPEED = 2.5
/** Near enough to its target to aim without the order to (FUN_00541dd0). */
const AIM_REACH = 150
/** So near its point round the target, or the target's last place, it is there. */
const THERE = 5
/** The turn on the spot looking for the target: degrees a tick, and ticks. */
const SPIN_STEP = 9
const SPIN_TICKS = 40
/** Unseen for more ticks than these, the target is given up: by the corporal and by a soldier. */
const CORPORAL_GIVES_UP = 2
const SOLDIER_GIVES_UP = 3
/** With no way to its point, the corporal tries again every so many ticks (AcpAndar, `+0x18`). */
const RETRY_TICKS = 10
/** Looking about (state 7), the corporal turns this much a tick, once round (FUN_0054d1b0). */
const LOOK_STEP = 4.5
const LOOK_TICKS = 80
/** `CorporalMemory.body`. */
const BODY = { none: 0, seen: 1, told: 2 } as const

/** What the patrols ask of the world. */
export interface SquadHost {
  unit(id: string): Unit | undefined
  /** What the unit sees in this tick. */
  sees(u: Unit): readonly SightTarget[]
  /** MSGA_ANDAR_STOP: it stands. */
  stop(u: Unit): void
  /** MSGO_MOTOR_SETDIR: it stands turning to `angle`. */
  face(u: Unit, angle: number): void
  /**
   * MSGA_ANDAR_IRA (FUN_00540ed0), every tick: straight to the point if `direct` or if the way is
   * free on the SEC; otherwise along a route. `again`: the point is the last tick's, and the route
   * to it goes on. `far` (MSGA_ANDAR_FARGOTO), a route just found is more than 10 times as long as
   * the straight way; `none` (MSGA_ANDAR_CRISIS), there is no route, or it has ended.
   */
  walk(
    u: Unit,
    to: readonly [number, number],
    direct: boolean,
    speed: number,
    again: boolean,
  ): 'walking' | 'far' | 'none'
  /** Whether the straight way to the point is free on the SEC (FUN_005b3ab0). */
  clear(u: Unit, to: Point3): boolean
  /** MSGA_BUSCADOR_IRA: whether the searcher finds a route to the point. */
  reaches(u: Unit, to: Point3): boolean
  /** FUN_00547670: it is off the map for good. */
  vanish(u: Unit): void
  /**
   * The corporal's voices (ALTO and ATAK, both ALTO.WAV, and ALRM), and VMUE, of the one who sees
   * the body.
   */
  sound(u: Unit, effect: 'ALTO' | 'ATAK' | 'VMUE' | 'ALRM'): void
}

/**
 * Whether the patrol arrests instead of attacking at once: without `.NONSTOP` and with a jail
 * (FUN_0054c430). OURS, until the arrest is done: these do not react to anything.
 */
export function arrests(combat: EntityPatrolCombat): boolean {
  return !combat.nonstop && combat.jail !== null
}

/** The patrol reacts to nothing: it does not fight, or it arrests. */
const passive = (squad: Squad) => !squad.combat || arrests(squad.combat)

/**
 * FL_VIS_ALEMAN_ATACANDO of a patrol's member: the corporal's, while his weapon is out
 * (FUN_00547990, `+0x44`); a soldier's, its mark, a change of mode late (`leaveMode`). A soldier who
 * takes the corporal's place keeps the one it had until its weapon goes out and away again: nothing
 * takes it down before (`attack`).
 */
export function memberAttacking(u: Unit): boolean {
  const squad = u.behaviour?.squad
  if (!squad) return false
  const out = squad.corporal === u.id && (u.gun?.mode ?? 0) !== 0
  return out || (squad.soldiers.get(u.id)?.attacking ?? false)
}

const where = (u: Unit): Point3 => [u.x, u.y, u.z]
const degrees = (dy: number, dx: number) => (Math.atan2(dy, dx) * 180) / Math.PI
const angleTo = (u: Unit, at: Point3) => degrees(at[1] - u.y, at[0] - u.x)
const distance = (u: Unit, x: number, y: number) => Math.hypot(x - u.x, y - u.y)

/**
 * One tick of a patrol, after the vision of the tick and before the weapons:
 * 1. what each soldier has seen, in the order of the formation, and then the corporal
 *    (MSGA_REPORT_ENEMIGOVISTO; the game sends them in the order of its list of actions);
 * 2. the corporal's tick (FUN_00552740), but its march, which is its behaviour's (squad.ts);
 * 3. the soldiers' ticks (FUN_00545450), but keeping their places.
 */
export function stepSquad(squad: Squad, host: SquadHost): void {
  const corporal = host.unit(squad.corporal)
  if (!corporal || corporal.gone) return
  if (passive(squad)) {
    if (squad.memory.state === SQUAD_STATE.back && !corporal.death) goBack(squad, corporal, host)
    return
  }
  const m = squad.memory
  const soldiers = m.order.flatMap((id) => {
    const u = host.unit(id)
    return u && !u.death ? [{ u, s: squad.soldiers.get(id)! }] : []
  })
  for (const { u, s } of soldiers)
    for (const seen of host.sees(u)) {
      // Dead, he hears nothing: his successor takes over at the end of the tick (`succeed`).
      if (!corporal.death) tell(squad, corporal, u, seen, host)
      ownSight(u, s, seen)
    }
  if (!corporal.death) {
    for (const seen of host.sees(corporal)) tell(squad, corporal, corporal, seen, host)
    stepCorporal(squad, corporal, host)
  }
  for (const { u, s } of soldiers) stepSoldier(squad, u, s, host)
}

/** MSGA_REPORT_ENEMIGOVISTO: a commando, alive or dead, or a German's body. */
function tell(squad: Squad, corporal: Unit, by: Unit, seen: SightTarget, host: SquadHost): void {
  if (seen.flags & (FL.ALLY | FL.DEAD_ALLY)) report(squad, corporal, by, seen, host)
  else if (seen.flags & FL.DEAD_GERMAN) seeBody(squad, corporal, by, seen, host)
}

// The corporal.

/**
 * FUN_0054f140: a commando one of the patrol sees, the first to tell in the tick. A new one is
 * watched, and he shouts ALTO; alone, he attacks it at once, with ATAK too. Dead, it is no target.
 */
function report(squad: Squad, corporal: Unit, by: Unit, seen: SightTarget, host: SquadHost): void {
  const m = squad.memory
  const at: Point3 = [seen.x, seen.y, seen.z]
  const known = m.targets.find((t) => t.id === seen.id)
  if (seen.flags & FL.DEAD) {
    if (known) forget(squad, known)
    return
  }
  if (known) {
    if (known.unseen !== 0) Object.assign(known, { at, by: where(by), unseen: 0 })
    return
  }
  if (m.targets.length >= MAX_TARGETS) return
  const target: SquadTarget = {
    id: seen.id,
    mode: TARGET_MODE.watched,
    at,
    by: where(by),
    unseen: 0,
    changed: false,
  }
  m.targets.push(target)
  host.sound(corporal, 'ALTO')
  if (m.order.length === 0) attackTarget(corporal, target, host)
}

/**
 * FUN_005509c0: the first German body the patrol sees, and only that one. In calm they all go to it,
 * and whoever has seen it says VMUE; he says ALRM with his next change of state (`enter`).
 */
function seeBody(squad: Squad, corporal: Unit, by: Unit, seen: SightTarget, host: SquadHost): void {
  const m = squad.memory
  if (m.body !== BODY.none) return
  if (m.state < SQUAD_STATE.going) {
    m.destination = [seen.x, seen.y, seen.z]
    enter(squad, SQUAD_STATE.going, corporal, host)
  }
  m.body = BODY.seen
  host.sound(by, 'VMUE')
}

/** A target to mode 3: he shouts ATAK, once for each. */
function attackTarget(corporal: Unit, target: SquadTarget, host: SquadHost): void {
  if (target.mode === TARGET_MODE.attack) return
  host.sound(corporal, 'ATAK')
  target.mode = TARGET_MODE.attack
  target.changed = true
}

/** The soldier goes for nobody, and waits for an order. */
function release(s: PlaceMemory): void {
  s.target = null
  s.aiming = false
  s.flagged = true
}

/** FUN_005499d0: a target off the list, and the ones that went for it, free. */
function forget(squad: Squad, target: SquadTarget): void {
  const { targets } = squad.memory
  targets.splice(targets.indexOf(target), 1)
  for (const s of squad.soldiers.values()) if (s.target === target.id) release(s)
}

/**
 * FUN_00547c10, with what it sends his other actions: he stands, the weapon away, watching. With a
 * body seen, the first change of state after it is when he says ALRM. Nothing if he is in it.
 */
function enter(squad: Squad, state: number, corporal: Unit, host: SquadHost) {
  const m = squad.memory
  if (m.state === state) return
  changeState(squad, state, corporal)
  host.stop(corporal)
  weaponAway(corporal)
  if (corporal.watch) watchOn(corporal.watch)
  if (m.body !== BODY.seen) return
  host.sound(corporal, 'ALRM')
  m.body = BODY.told
}

/**
 * "The next state in calm" (FUN_0054b6e0): alone, out of the map, if there is a way; otherwise to
 * gather. Which one it is. NOT DONE: before that, the prisoners to the jail (SOL-07.1), the reinforcements out of
 * `EntityPatrolCombat.home` for its casualties (FUN_0054a650, SOL-08), the noises and the
 * footprints (SOL-04.5).
 */
function calmDown(squad: Squad, corporal: Unit, host: SquadHost): number {
  const m = squad.memory
  if (m.order.length === 0) {
    const out = wayOut(corporal, squad.combat!.exitPoints, host)
    if (out) {
      m.destination = [...out]
      enter(squad, SQUAD_STATE.leaving, corporal, host)
      return m.state
    }
  }
  enter(squad, SQUAD_STATE.gather, corporal, host)
  return m.state
}

/**
 * FUN_00549f40: of the ways out of the map, the nearest with the straight way to it free; if none
 * has it, the nearest the searcher finds a route to. The first, of two as near.
 */
export function wayOut(
  u: Unit,
  points: readonly Point3[],
  host: Pick<SquadHost, 'clear' | 'reaches'>,
): Point3 | null {
  const nearest = (may: (to: Point3) => boolean) => {
    let best: Point3 | null = null
    let near = Infinity
    for (const to of points) {
      const d = distance(u, to[0], to[1])
      if (d >= near || !may(to)) continue
      near = d
      best = to
    }
    return best
  }
  return nearest((to) => host.clear(u, to)) ?? nearest((to) => host.reaches(u, to))
}

// The casualties. All three come from the world, out of `stepSquad`: from the impact, from the
// moment of dying and from the end of the tick.

/**
 * MSGA_REPORT_PATROLHERIDO (FUN_005511a0), with each impact on a soldier, the one that kills it too:
 * with targets, all of them are attacked (MSGA_ORDEN_KILL_HOSTAGES, FUN_0054e4d0; the prisoners too,
 * SOL-07.1); without, the patrol stops and he looks about (`LOOKBACK`, always set). Nothing for the
 * corporal's own wounds, nor from a corporal who is dead.
 */
export function soldierHurt(squad: Squad, id: string, host: SquadHost): void {
  const corporal = host.unit(squad.corporal)
  if (id === squad.corporal || passive(squad) || !corporal || !commands(corporal)) return
  const { targets } = squad.memory
  for (const t of targets) attackTarget(corporal, t, host)
  if (targets.length === 0) enter(squad, SQUAD_STATE.looking, corporal, host)
}

/** MSGA_REPORT_PATROLMUERTO (FUN_005511a0): it leaves the formation, and then as if hurt. */
export function soldierDied(squad: Squad, id: string, host: SquadHost): void {
  if (id === squad.corporal) return
  leaveFormation(squad, id)
  soldierHurt(squad, id, host)
}

/** He is active until his MSGA_ARGG (FUN_0054e390), the tick after the impact. */
const commands = (corporal: Unit) => !corporal.death || corporal.death.phase === 'dying'

/**
 * MSG_SPECIALRUN (FUN_0054c130), at the end of the tick the corporal dies in: his place goes to the
 * soldier with the most energy, the first of them in the formation. It takes his actions
 * (FUN_005eef40): the targets, the state and its counters, the route and AcVigilar, which `die`
 * leaves him for this; it keeps its body, its energy and its weapon, which goes away. The others
 * get a new order from it (MSGA_ORDEN_SETSARGENT), and go on with what they were doing. Without
 * anybody, the targets are forgotten and the patrol is over.
 *
 * NOT DONE: the ones at home (SOL-08), who are the last to be chosen; and the prisoners, who
 * change hands, or are freed if there is nobody (SOL-07.1).
 */
export function succeed(squad: Squad, host: SquadHost): void {
  const m = squad.memory
  const dead = host.unit(m.corporal)
  if (!dead || commands(dead)) return
  const energy = (u: Unit) => u.energy?.current ?? 0
  let heir: Unit | null = null
  for (const id of m.order) {
    const u = host.unit(id)
    if (u && (!heir || energy(u) > energy(heir))) heir = u
  }
  if (!heir) {
    m.targets.length = 0
    dead.watch = null
    return
  }
  leaveFormation(squad, heir.id)
  m.corporal = heir.id
  // Its AcpAndar's: he finds the way again from where he is.
  m.goal = null
  heir.watch = dead.watch
  dead.watch = null
  weaponAway(heir)
}

/** Whom he would attack: the nearest attacked, seen or not; or the nearest watched, seen now. */
interface Review {
  attacked: SquadTarget | null
  watched: SquadTarget | null
}

/** FUN_005506d0: the targets of the tick, and one more tick without seeing each. */
function review(corporal: Unit, targets: readonly SquadTarget[]): Review {
  const nearest = (of: readonly SquadTarget[]) => {
    let best: SquadTarget | null = null
    for (const t of of)
      if (
        !best ||
        distance(corporal, t.at[0], t.at[1]) < distance(corporal, best.at[0], best.at[1])
      )
        best = t
    return best
  }
  const found = {
    attacked: nearest(targets.filter((t) => t.mode === TARGET_MODE.attack)),
    watched: nearest(targets.filter((t) => t.mode === TARGET_MODE.watched && t.unseen === 0)),
  }
  for (const t of targets) t.unseen++
  return found
}

/** FUN_00550eb0 and the tick of his state. */
function stepCorporal(squad: Squad, corporal: Unit, host: SquadHost): void {
  const m = squad.memory
  const found = review(corporal, m.targets)
  if (m.targets.length > 0)
    enter(squad, m.order.length > 0 ? SQUAD_STATE.conflict : SQUAD_STATE.killing, corporal, host)
  else if (m.state === SQUAD_STATE.conflict || m.state === SQUAD_STATE.killing) {
    // The tick of state 0 is this one's too, its counter at 0 (FUN_00550f60).
    if (calmDown(squad, corporal, host) === SQUAD_STATE.gather) regroup(squad, host.unit)
  }
  if (m.state === SQUAD_STATE.back) goBack(squad, corporal, host)
  if (m.state === SQUAD_STATE.going || m.state === SQUAD_STATE.leaving) goTo(squad, corporal, host)
  // Not in the tick he gets to the body in: MSGA_ANDAR_ARRIVED comes after his own.
  else if (m.state === SQUAD_STATE.looking) lookAbout(squad, corporal, host)
  if (m.state !== SQUAD_STATE.conflict && m.state !== SQUAD_STATE.killing) return
  m.ticks++
  if (m.state === SQUAD_STATE.conflict) {
    allot(squad, corporal, host)
    sendOrders(squad, host)
    // MSGA_ORDEN_KILL_HOSTAGES (FUN_0054e4d0): a patrol that arrests nobody attacks who it sees.
    if (found.watched) for (const t of m.targets) attackTarget(corporal, t, host)
  }
  attack(squad, corporal, found.attacked ?? found.watched, host)
  endTick(squad)
}

/**
 * State 1 (its MSGA_ANDAR_IRA): to the point of the route it was going to. There, and also every
 * time AcpAndar finds no way (MSGA_ANDAR_CRISIS), it asks for state 2 (FUN_0054e650), which takes it
 * to 1 again while it is far.
 */
function goBack(squad: Squad, corporal: Unit, host: SquadHost): void {
  const m = squad.memory
  const point = squad.nextPoint!()
  if (distance(corporal, point[0], point[1]) < BACK_REACH) {
    changeState(squad, SQUAD_STATE.route, corporal)
    host.stop(corporal)
    return
  }
  const way = goFor(m, corporal, point, false, GO_FACTOR * m.speed, host)
  if (way === 'none' && m.ticks % RETRY_TICKS === 0) changeState(squad, SQUAD_STATE.route, corporal)
}

/**
 * The states 6 and 0xf (FUN_0054e650): to his destination, with the searcher if the straight way is
 * not free. At the body, or with no way to it, he looks about; out of the map, that is the end of
 * the patrol, and with no way there he tries another.
 */
function goTo(squad: Squad, corporal: Unit, host: SquadHost): void {
  const m = squad.memory
  const to = m.destination!
  const there = distance(corporal, to[0], to[1]) < BACK_REACH
  const way = there ? 'there' : goFor(m, corporal, to, false, GO_FACTOR * m.speed, host)
  if (m.state === SQUAD_STATE.going) {
    if (way === 'there' || way === 'none') enter(squad, SQUAD_STATE.looking, corporal, host)
  } else if (way === 'there') {
    host.stop(corporal)
    host.vanish(corporal)
  } else if (way === 'none' && m.ticks % RETRY_TICKS === 0) {
    m.goal = null
    calmDown(squad, corporal, host)
  }
}

/**
 * State 7 (FUN_0054d1b0): the soldiers in their places of the march, and he turns on the spot,
 * LOOK_TICKS of LOOK_STEP degrees: once round. Then, the next state in calm.
 */
function lookAbout(squad: Squad, corporal: Unit, host: SquadHost): void {
  const m = squad.memory
  m.ticks++
  m.order.forEach((id, i) => {
    if (squad.soldiers.get(id)!.flagged) sendPlace(squad, host.unit, id, i, false)
  })
  host.face(corporal, corporal.angle + LOOK_STEP)
  if (m.ticks >= LOOK_TICKS) calmDown(squad, corporal, host)
  endTick(squad)
}

/**
 * FUN_005467c0: who goes for whom. As many soldiers for each target as there are, `.NSOLDIERSATTACK`
 * at most, target by target and then round again with the ones left; each place, for the nearest
 * of the ones that went for it already, or else of the free ones, or else of the rest. Whoever
 * changes target gets its point round it, `.DISTANCIA` away: towards the corporal, or with several
 * soldiers a fan of 90° with him in the middle.
 */
function allot(squad: Squad, corporal: Unit, host: SquadHost): void {
  const { targets, order } = squad.memory
  const { soldiersAttack, distance: away } = squad.combat!
  let each = Math.max(1, Math.floor(order.length / targets.length))
  let sent = order.length
  if (each > soldiersAttack) {
    each = soldiersAttack
    sent = targets.length * each
  }
  const left = new Set(order)
  for (let n = 0; n < sent; n++) {
    const target = targets[Math.floor(n / each) % targets.length]!
    const id = nearestFor(squad, target, [...left], host)
    if (id === null) break
    left.delete(id)
    const s = squad.soldiers.get(id)!
    if (s.target === target.id) continue
    const middle = degrees(corporal.y - target.at[1], corporal.x - target.at[0])
    const angle = each > 1 ? middle - 45 + ((n % each) * 90) / (each - 1) : middle
    release(s)
    s.target = target.id
    s.offset = [away * Math.cos((angle * Math.PI) / 180), away * Math.sin((angle * Math.PI) / 180)]
  }
  for (const id of left) {
    const s = squad.soldiers.get(id)!
    if (s.target !== null) release(s)
  }
}

function nearestFor(
  squad: Squad,
  target: SquadTarget,
  left: readonly string[],
  host: SquadHost,
): string | null {
  const going = (id: string) => squad.soldiers.get(id)!.target
  const groups = [
    left.filter((id) => going(id) === target.id),
    left.filter((id) => going(id) === null),
    left,
  ]
  const group = groups.find((ids) => ids.length > 0) ?? []
  let best: string | null = null
  let near = Infinity
  for (const id of group) {
    const d = distance(host.unit(id)!, target.at[0], target.at[1])
    if (d >= near) continue
    near = d
    best = id
  }
  return best
}

/**
 * The orders of FUN_0054d900, to the soldiers flagged and to the ones whose target has changed its
 * mode: to go for it, with leave to aim from anywhere once it is attacked; to fire, for the one
 * that aims at it; or to its starting place, without a target.
 */
function sendOrders(squad: Squad, host: SquadHost): void {
  const { targets, order } = squad.memory
  let spare = 0
  for (const id of order) {
    const s = squad.soldiers.get(id)!
    const target = targets.find((t) => t.id === s.target)
    const place = target ? 0 : spare++
    if (!s.flagged && !target?.changed) continue
    if (!target) {
      sendPlace(squad, host.unit, id, place, true)
      continue
    }
    const attacked = target.mode === TARGET_MODE.attack
    s.order = {
      target: target.id,
      at: [...target.at],
      by: [...target.by],
      offset: [...s.offset],
      fireNow: attacked,
    }
    const mode = attacked && s.aiming ? SOLDIER_MODE.firing : SOLDIER_MODE.going
    setMode(host.unit(id)!, s, mode, host)
  }
  for (const t of targets) t.changed = false
}

/**
 * FUN_0054ba70: he fires at it from where he is, if he sees it himself. If not, the weapon away
 * and he runs to where it was last seen, straight while it was seen a moment ago; there, he gives
 * it up unless somebody has just seen it.
 */
function attack(squad: Squad, u: Unit, target: SquadTarget | null, host: SquadHost): void {
  const m = squad.memory
  if (!target) {
    host.stop(u)
    weaponAway(u)
    return
  }
  const { id, at, unseen } = target
  if (host.sees(u).some((t) => t.id === id)) {
    if (u.watch) fixWatch(u.watch, id, at)
    host.stop(u)
    m.goal = null
    if (!u.gun) return
    aimAt(u.gun, angleTo(u, at))
    fireOn(u.gun, id)
    // His mark is his weapon's from now on, not the one he had as a soldier.
    const before = squad.soldiers.get(u.id)
    if (before) before.attacking = false
    return
  }
  weaponAway(u)
  if (distance(u, at[0], at[1]) < BACK_REACH) {
    if (unseen > CORPORAL_GIVES_UP) forget(squad, target)
    else host.stop(u)
    m.goal = null
    return
  }
  // MSGA_ANDAR_CRISIS does nothing here (FUN_0054e650): he keeps trying.
  const way = goFor(m, u, at, unseen <= CORPORAL_GIVES_UP, GO_FACTOR * m.speed, host)
  if (way === 'none' && m.ticks % RETRY_TICKS === 0) m.goal = null
}

/** MSGA_ANDAR_IRA to the point, keeping it as the goal of the walker when it takes a route. */
function goFor(
  walker: { goal: [number, number] | null },
  u: Unit,
  [x, y]: Point3,
  direct: boolean,
  speed: number,
  host: SquadHost,
): ReturnType<SquadHost['walk']> {
  const again = walker.goal !== null && walker.goal[0] === x && walker.goal[1] === y
  walker.goal = direct ? null : [x, y]
  return host.walk(u, [x, y], direct, speed, again)
}

// The soldiers.

/**
 * FUN_005421a0: what it does itself about what it sees. In formation, its eyes on its reference if
 * that is what it sees: only while it attacks. Going for a target, where it is, and its eyes on it
 * if it had lost it.
 */
function ownSight(u: Unit, s: PlaceMemory, seen: SightTarget): void {
  if (s.mode === SOLDIER_MODE.follow) {
    if (seen.id === s.follow?.ref && seen.flags & FL.GERMAN_ATTACKING && u.watch)
      fixWatch(u.watch, seen.id, [seen.x, seen.y, seen.z])
    return
  }
  if (s.mode < SOLDIER_MODE.going || s.order?.target !== seen.id || seen.flags & FL.DEAD) return
  s.order.at = [seen.x, seen.y, seen.z]
  if (s.seen === 0 && u.watch) fixWatch(u.watch, seen.id, s.order.at)
  s.seen++
}

/** FUN_00542a80: another mode; nothing if it is in it already. */
function setMode(u: Unit, s: PlaceMemory, mode: number, host: SquadHost): void {
  if (s.mode === mode) return
  leaveMode(s)
  s.mode = mode
  s.spin = 0
  s.goal = null
  if (mode === SOLDIER_MODE.aiming || mode === SOLDIER_MODE.firing) {
    host.stop(u)
    if (u.gun) fireOff(u.gun)
  } else weaponAway(u)
  if (mode === SOLDIER_MODE.idle) {
    host.stop(u)
    if (u.watch) watchOn(u.watch)
    return
  }
  if (!s.order) return
  if (u.watch) fixWatch(u.watch, s.order.target, s.order.at)
  s.seen = 1
  if (mode === SOLDIER_MODE.firing && u.gun) fireOn(u.gun, s.order.target)
}

/** FUN_00545450: its modes 6 to 8. */
function stepSoldier(squad: Squad, u: Unit, s: PlaceMemory, host: SquadHost): void {
  const o = s.order
  if (s.mode < SOLDIER_MODE.going || !o) return
  // MSGA_ENEMIGO_PERDIDODEVISTA: its AcVigilar has let the target go.
  if (u.watch && !u.watch.fixed) s.seen = 0
  if (s.mode === SOLDIER_MODE.going) {
    goForTarget(squad, u, s, o, host)
    return
  }
  // FUN_00543ac0.
  if (s.seen === 0) setMode(u, s, SOLDIER_MODE.going, host)
  else if (u.gun) aimAt(u.gun, angleTo(u, o.at))
}

/**
 * FUN_00541dd0: whether it may aim without leave: near its target, on its point round it, or with
 * the target and that point 90° or more apart.
 */
function mayAim(u: Unit, { at, offset }: TargetOrder): boolean {
  const [x, y] = [at[0] + offset[0], at[1] + offset[1]]
  if (distance(u, at[0], at[1]) < AIM_REACH || distance(u, x, y) < THERE) return true
  const apart = Math.abs(degrees(y - u.y, x - u.x) - angleTo(u, at))
  return Math.min(apart, 360 - apart) >= 90
}

/**
 * FUN_00543660: seeing its target (twice since the order, which counts as once), it aims if it may
 * and tells the corporal (MSGA_REPORT_ENEMIGOAPUNTADO), or goes on towards it. Not seeing it, it
 * goes to where it was; there, a whole turn on the spot, and it gives it up. With no way there, it
 * tries where whoever saw it was, and gives it up.
 */
function goForTarget(squad: Squad, u: Unit, s: PlaceMemory, o: TargetOrder, host: SquadHost): void {
  if (s.seen > 1) {
    s.spin = 0
    if (o.fireNow || mayAim(u, o)) {
      s.aiming = true
      s.flagged = true
      setMode(u, s, SOLDIER_MODE.aiming, host)
      return
    }
  } else if (s.spin > 0) {
    if (s.spin >= SPIN_TICKS) {
      lost(squad, u, s, o.target, host)
      return
    }
    s.spin++
    host.face(u, u.angle + SPIN_STEP)
    return
  } else if (distance(u, o.at[0], o.at[1]) < THERE) {
    s.spin = 1
    host.stop(u)
    return
  }
  const speed = GO_FACTOR * (s.follow?.speed ?? ANDAR_SPEED)
  const way = goFor(s, u, o.at, s.seen > 0, speed, host)
  if (way === 'walking') return
  // FUN_005440a0.
  const tried = o.at[0] === o.by[0] && o.at[1] === o.by[1]
  if (way === 'far' || (s.seen === 0 && !tried)) o.at = [...o.by]
  else lost(squad, u, s, o.target, host)
}

/**
 * MSGA_REPORT_ENEMIGOPERDIDO (FUN_0054f8c0): the corporal forgets a target nobody sees; if somebody
 * has just seen it, only this soldier leaves it, and may be sent again.
 */
function lost(squad: Squad, u: Unit, s: PlaceMemory, id: string, host: SquadHost): void {
  const target = squad.memory.targets.find((t) => t.id === id)
  if (target && target.unseen > SOLDIER_GIVES_UP) forget(squad, target)
  else release(s)
  setMode(u, s, SOLDIER_MODE.idle, host)
}

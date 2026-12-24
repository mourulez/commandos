// What a `.PATRULLAS` patrol does about the commandos and the bodies it sees, and about its own
// casualties: the corporal keeps the targets and gives the orders (AcpSargento), and each soldier
// goes for its own, aims and fires (AcpPatrullero).
// Pure, on the memories of squad.ts: the world carries it out (`SquadHost`). Only the patrols that
// arrest nobody react. See docs/motor/patrullas-reaccion.md.

import type { EntityPatrolCombat } from '@/formats/entities'
import { CUSTODY } from './custody'
import { FL, type SightTarget } from './sight'
import { aimAt, fireOff, fireOn } from './soldierGun'
import {
  BACK_REACH,
  changeState,
  endTick,
  leaveFormation,
  leaveMode,
  type PlaceMemory,
  prisonerPlace,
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
import {
  type Place,
  takeNews,
  walkGo,
  type WalkHost,
  walkInherited,
  type WalkNews,
  walkStop,
} from './walkOrder'
import { fixWatch, type Point3, watchOn } from './watch'
import type { Unit } from './world'

/** The targets a corporal keeps, at most. */
const MAX_TARGETS = 10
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
/** A prisoner who gets free is forgotten if nobody has seen him for so many ticks (FUN_0054ffa0). */
const ESCAPED = 5
/** Looking about (state 7), the corporal turns this much a tick, once round (FUN_0054d1b0). */
const LOOK_STEP = 4.5
const LOOK_TICKS = 80
/** `CorporalMemory.body`. */
const BODY = { none: 0, seen: 1, told: 2 } as const

/** What the patrols ask of the world. */
export interface SquadHost extends WalkHost {
  /** What the unit sees in this tick. */
  sees(u: Unit): readonly SightTarget[]
  /** MSGA_BUSCADOR_IRA: whether the searcher finds a route to the point. */
  reaches(u: Unit, to: Point3): boolean
  /** FUN_00547670: it is off the map for good. */
  vanish(u: Unit): void
  /** Whose hands the commando is in: one of CUSTODY, and who has set it. */
  custody(id: string): { mode: number; owner: string | null }
  /** MSGA_DETENIDO_SETMODE. It may call `custodyEnded` before it is back. */
  setCustody(id: string, mode: number, owner: string | null): void
  /** MSGA_ORDEN_MUEVETE to the prisoner. */
  follow(id: string, place: Place): void
  /**
   * The corporal's voices (ALTO and ATAK, both ALTO.WAV, ALRM and DETE), and VMUE, of the one who
   * sees the body.
   */
  sound(u: Unit, effect: 'ALTO' | 'ATAK' | 'DETE' | 'VMUE' | 'ALRM'): void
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
    if (!corporal.death) heed(squad, corporal, takeNews(squad.memory.walk), host)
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
 * watched, and he shouts ALTO; alone, he attacks it at once, with ATAK too. Dead, it is no target;
 * nor is a new one who is detained already (FUN_00546040).
 */
function report(squad: Squad, corporal: Unit, by: Unit, seen: SightTarget, host: SquadHost): void {
  const m = squad.memory
  const at: Point3 = [seen.x, seen.y, seen.z]
  const known = m.targets.find((t) => t.id === seen.id)
  if (seen.flags & FL.DEAD) {
    if (known) forget(squad, known, host)
    return
  }
  if (known) {
    if (known.unseen !== 0) Object.assign(known, { at, by: where(by), unseen: 0 })
    return
  }
  if (m.targets.length >= MAX_TARGETS) return
  const { mode } = host.custody(seen.id)
  if (mode === CUSTODY.detained || mode === CUSTODY.notHostile) return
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

/**
 * A target to mode 3: he shouts ATAK, once for each. A prisoner gets free first, which he hears of
 * (`custodyEnded`): that is another ATAK.
 */
function attackTarget(corporal: Unit, target: SquadTarget, host: SquadHost): void {
  if (target.mode === TARGET_MODE.attack) return
  host.sound(corporal, 'ATAK')
  if (target.mode === TARGET_MODE.arrested) host.setCustody(target.id, CUSTODY.normal, null)
  target.mode = TARGET_MODE.attack
  target.changed = true
}

/**
 * MSGA_ORDEN_KILL_HOSTAGES (FUN_0054e4d0): all of them, the prisoners too. The list is copied: a
 * prisoner nobody has seen of late is forgotten as he gets free.
 */
function attackAll(corporal: Unit, targets: readonly SquadTarget[], host: SquadHost): void {
  const all = [...targets]
  for (const t of all) attackTarget(corporal, t, host)
}

/** The soldier goes for nobody, and waits for an order. */
function release(s: PlaceMemory): void {
  s.target = null
  s.aiming = false
  s.flagged = true
}

/**
 * FUN_005499d0: a target off the list, and the ones that went for it, free. So is the commando, if
 * it was this corporal who had detained him or made him hostile.
 */
function forget(squad: Squad, target: SquadTarget, host: SquadHost): void {
  const { targets, corporal } = squad.memory
  targets.splice(targets.indexOf(target), 1)
  for (const s of squad.soldiers.values()) if (s.target === target.id) release(s)
  const { mode, owner } = host.custody(target.id)
  if (owner === corporal && (mode === CUSTODY.detained || mode === CUSTODY.hostile))
    host.setCustody(target.id, CUSTODY.normal, null)
}

/**
 * MSGA_REPORT_ENDDETENIDO (FUN_0054ffa0): a prisoner of his is free, by the player's order or by any
 * other way out. Seen a moment ago, he attacks him; if not, he forgets him.
 */
export function custodyEnded(squad: Squad, id: string, host: SquadHost): void {
  const corporal = host.unit(squad.corporal)
  const target = squad.memory.targets.find((t) => t.id === id)
  if (!corporal || !commands(corporal) || !target) return
  if (target.unseen >= ESCAPED) forget(squad, target, host)
  else if (target.mode !== TARGET_MODE.attack) {
    host.sound(corporal, 'ATAK')
    target.mode = TARGET_MODE.attack
    target.changed = true
  }
}

/**
 * FUN_00550290, with a target seen in this tick: he and the commando agree on what they are. One
 * detained by this corporal is his prisoner: he says DETE and gives him his place, once. One he
 * attacks is hostile, and nobody else arrests him; and one who is hostile already is attacked. False:
 * it is a target no more, being another's prisoner or out of the fight.
 */
function validate(squad: Squad, corporal: Unit, target: SquadTarget, host: SquadHost): boolean {
  const { mode, owner } = host.custody(target.id)
  if (mode === CUSTODY.notHostile) return false
  if (mode === CUSTODY.detained) {
    if (owner !== corporal.id) return false
    if (target.mode === TARGET_MODE.arrested) return true
    const { targets } = squad.memory
    host.sound(corporal, 'DETE')
    host.follow(
      target.id,
      prisonerPlace(corporal.id, targets.indexOf(target), targets.length, squad.formation),
    )
    target.mode = TARGET_MODE.arrested
    target.changed = true
    return true
  }
  const attacked = mode === CUSTODY.hostile || mode === CUSTODY.passive
  if (target.mode !== TARGET_MODE.attack) {
    if (attacked) attackTarget(corporal, target, host)
  } else if (!attacked) host.setCustody(target.id, CUSTODY.hostile, corporal.id)
  return true
}

/**
 * FUN_00547c10, with what it sends his other actions: he stands, the weapon away, watching. With a
 * body seen, the first change of state after it is when he says ALRM. Nothing if he is in it.
 */
function enter(squad: Squad, state: number, corporal: Unit, host: SquadHost) {
  const m = squad.memory
  if (m.state === state) return
  host.stop(corporal)
  changeState(squad, state, corporal, host)
  weaponAway(corporal)
  if (corporal.watch) watchOn(corporal.watch)
  if (m.body !== BODY.seen) return
  host.sound(corporal, 'ALRM')
  m.body = BODY.told
}

/**
 * "The next state in calm" (FUN_0054b6e0): alone, out of the map, if there is a way; otherwise to
 * gather. Which one it is. NOT DONE: before that, the prisoners to the jail (state 0xa, SOL-07.2; till
 * then they gather with him), the reinforcements out of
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
 * with targets, all of them are attacked, the prisoners too (MSGA_ORDEN_KILL_HOSTAGES, FUN_0054e4d0);
 * without, the patrol stops and he looks about (`LOOKBACK`, always set). Nothing for the
 * corporal's own wounds, nor from a corporal who is dead.
 */
export function soldierHurt(squad: Squad, id: string, host: SquadHost): void {
  const corporal = host.unit(squad.corporal)
  if (id === squad.corporal || passive(squad) || !corporal || !commands(corporal)) return
  const { targets } = squad.memory
  if (targets.length === 0) enter(squad, SQUAD_STATE.looking, corporal, host)
  attackAll(corporal, targets, host)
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
 * get a new order from it (MSGA_ORDEN_SETSARGENT), and go on with what they were doing. The prisoners
 * are its own now, but nobody tells them to follow it: they stay where they are. Without anybody, the
 * targets are forgotten, with the prisoners free, and the patrol is over.
 *
 * NOT DONE: the ones at home (SOL-08), who are the last to be chosen.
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
    while (m.targets[0]) forget(squad, m.targets[0], host)
    dead.watch = null
    return
  }
  leaveFormation(squad, heir.id)
  m.corporal = heir.id
  walkInherited(m.walk, heir, host)
  heir.watch = dead.watch
  dead.watch = null
  weaponAway(heir)
  for (const { id } of m.targets) {
    const { mode, owner } = host.custody(id)
    if (owner === dead.id && (mode === CUSTODY.detained || mode === CUSTODY.hostile))
      host.setCustody(id, mode, heir.id)
  }
}

/** Whom he would attack: the nearest attacked, seen or not; or the nearest watched, seen now. */
interface Review {
  attacked: SquadTarget | null
  watched: SquadTarget | null
}

/**
 * FUN_005506d0: the targets of the tick, the ones seen in it put right first (`validate`), and one
 * more tick without seeing each. The prisoners are neither attacked nor watched.
 */
function review(squad: Squad, corporal: Unit, host: SquadHost): Review {
  const { targets } = squad.memory
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i]!
    if (t.unseen === 0 && !validate(squad, corporal, t, host)) {
      forget(squad, t, host)
      i--
    }
  }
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
  const news = takeNews(m.walk)
  const before = m.state
  const found = review(squad, corporal, host)
  const free = m.targets.some((t) => t.mode !== TARGET_MODE.arrested)
  if (m.targets.length > 0 && (free || m.order.length === 0))
    enter(squad, m.order.length > 0 ? SQUAD_STATE.conflict : SQUAD_STATE.killing, corporal, host)
  else if (m.state === SQUAD_STATE.conflict || m.state === SQUAD_STATE.killing) {
    // The tick of state 0 is this one's too, its counter at 0 (FUN_00550f60).
    if (calmDown(squad, corporal, host) === SQUAD_STATE.gather) regroup(squad, host.unit)
  }
  // Not in the tick he gets to the body in: MSGA_ANDAR_IRA_ALCANZADO comes after his own.
  if (m.state === SQUAD_STATE.looking) lookAbout(squad, corporal, host)
  if (m.state === before) heed(squad, corporal, news, host)
  if (m.state !== SQUAD_STATE.conflict && m.state !== SQUAD_STATE.killing) return
  m.ticks++
  if (m.state === SQUAD_STATE.conflict) {
    allot(squad, corporal, host)
    sendOrders(squad, host)
    // MSGA_ORDEN_KILL_HOSTAGES (FUN_0054e4d0): a patrol that arrests nobody attacks who it sees.
    // So does MSGA_ANDAR_CRISIS, with the one he was going for.
    if (found.watched) attackAll(corporal, m.targets, host)
  }
  attack(squad, corporal, found.attacked ?? found.watched, host)
  endTick(squad)
}

/**
 * MSGA_ANDAR_IRA_ALCANZADO and MSGA_ANDAR_CRISIS to him (FUN_0054e650). Back to the route (state 1),
 * both ask for state 2, which is 1 again while he is far. At the body, or with no way to it, he looks
 * about. Out of the map, that is the end of the patrol; with no way there, the next state in calm,
 * and while it is this one still, his AcpAndar goes on trying the same way out.
 */
function heed(squad: Squad, corporal: Unit, news: WalkNews | null, host: SquadHost): void {
  if (news !== 'arrived' && news !== 'crisis') return
  const { state } = squad.memory
  if (state === SQUAD_STATE.back) enter(squad, SQUAD_STATE.route, corporal, host)
  else if (state === SQUAD_STATE.going) enter(squad, SQUAD_STATE.looking, corporal, host)
  else if (state !== SQUAD_STATE.leaving) return
  else if (news === 'crisis') calmDown(squad, corporal, host)
  else {
    host.stop(corporal)
    host.vanish(corporal)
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
    if (squad.soldiers.get(id)!.flagged) sendPlace(squad, id, i, false, host)
  })
  host.face(corporal, corporal.angle + LOOK_STEP)
  if (m.ticks >= LOOK_TICKS) calmDown(squad, corporal, host)
  endTick(squad)
}

/**
 * FUN_005467c0: who goes for whom. As many soldiers for each target as there are, `.NSOLDIERSATTACK`
 * at most, target by target, the prisoners last, and then round again with the ones left; each
 * place, for the nearest of the ones that went for it already, or else of the free ones, or else of
 * the rest. Whoever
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
  const arrested = (t: SquadTarget) => t.mode === TARGET_MODE.arrested
  const turns = [...targets.filter((t) => !arrested(t)), ...targets.filter(arrested)]
  for (let n = 0; n < sent; n++) {
    const turn = Math.floor(n / each)
    const target = turns[turn] ?? targets[turn % targets.length]!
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
 * that aims at it; or to its starting place, without a target or with a prisoner.
 */
function sendOrders(squad: Squad, host: SquadHost): void {
  const { targets, order } = squad.memory
  let spare = 0
  for (const id of order) {
    const s = squad.soldiers.get(id)!
    const target = targets.find((t) => t.id === s.target)
    const idle = !target || target.mode === TARGET_MODE.arrested
    const place = idle ? spare++ : 0
    if (!s.flagged && !target?.changed) continue
    if (idle) {
      s.aiming = false
      sendPlace(squad, id, place, true, host)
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
    walkStop(m.walk, u, host)
    weaponAway(u)
    return
  }
  const { id, at, unseen } = target
  if (host.sees(u).some((t) => t.id === id)) {
    if (u.watch) fixWatch(u.watch, id, at)
    walkStop(m.walk, u, host)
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
    if (unseen > CORPORAL_GIVES_UP) forget(squad, target, host)
    else walkStop(m.walk, u, host)
    return
  }
  // MSGA_ANDAR_CRISIS does nothing here (FUN_0054e650): he keeps trying.
  walkGo(m.walk, u, at, unseen <= CORPORAL_GIVES_UP, host)
}

// The soldiers.

/**
 * FUN_005421a0: what it does itself about what it sees. In formation, its eyes on its reference if
 * that is what it sees: only while it attacks. Going for a target, where it is, and its eyes on it
 * if it had lost it.
 */
function ownSight(u: Unit, s: PlaceMemory, seen: SightTarget): void {
  if (s.mode === SOLDIER_MODE.follow) {
    if (seen.id === s.walk.follow?.ref && seen.flags & FL.GERMAN_ATTACKING && u.watch)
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
  if (mode === SOLDIER_MODE.aiming || mode === SOLDIER_MODE.firing) {
    walkStop(s.walk, u, host)
    if (u.gun) fireOff(u.gun)
  } else weaponAway(u)
  if (mode === SOLDIER_MODE.idle) {
    walkStop(s.walk, u, host)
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
  // FUN_005440a0: only going for its target does it listen.
  const news = takeNews(s.walk)
  if (s.mode < SOLDIER_MODE.going || !o) return
  // MSGA_ENEMIGO_PERDIDODEVISTA: its AcVigilar has let the target go.
  if (u.watch && !u.watch.fixed) s.seen = 0
  if (s.mode === SOLDIER_MODE.going) {
    if (news === 'crisis' && !tryElsewhere(o, s)) lost(squad, u, s, o.target, host)
    else goForTarget(squad, u, s, o, host)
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
    walkStop(s.walk, u, host)
    return
  }
  walkGo(s.walk, u, o.at, s.seen > 0, host)
  if (takeNews(s.walk) !== 'far') return
  // MSGA_ANDAR_FARGOTO, to the corporal too (FUN_0054fb60): he attacks it.
  const target = squad.memory.targets.find((t) => t.id === o.target)
  const corporal = host.unit(squad.corporal)
  if (target && corporal && !corporal.death) attackTarget(corporal, target, host)
  o.at = [...o.by]
}

/** MSGA_ANDAR_CRISIS: with its target out of sight, where whoever saw it was, if it did not try. */
function tryElsewhere(o: TargetOrder, s: PlaceMemory): boolean {
  if (s.seen !== 0 || o.at.every((v, i) => v === o.by[i])) return false
  o.at = [...o.by]
  return true
}

/**
 * MSGA_REPORT_ENEMIGOPERDIDO (FUN_0054f8c0): the corporal forgets a target nobody sees; if somebody
 * has just seen it, only this soldier leaves it, and may be sent again.
 */
function lost(squad: Squad, u: Unit, s: PlaceMemory, id: string, host: SquadHost): void {
  const target = squad.memory.targets.find((t) => t.id === id)
  if (target && target.unseen > SOLDIER_GIVES_UP) forget(squad, target, host)
  else release(s)
  setMode(u, s, SOLDIER_MODE.idle, host)
}

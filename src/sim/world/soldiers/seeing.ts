// Who sees what (docs/motor/vision.md), and the order in which the soldiers, the nests and the boat
// act on it.

import { lying } from '../../objects'
import { canSee, FL, sightPass, type SightResult, type SightTarget } from '../../sight'
import { stepGun as stepSoldierGun } from '../../soldierGun'
import { TRAIL_SIZE } from '../../trail'
import { visionCone } from '../../vision'
import { stepLookout, stepWatch, turnHead, watchSaw } from '../../watch'
import { normalizeAngle } from '../angles'
import type { Sim } from '../internals'
import type { Unit } from '../unit'
import { stepGunners, stepNestOf } from './nests'
import { lookoutHost, stepCrewOf, stepTurretOf } from './patrolBoat'
import { memberAttacking } from '../../squadBrain'
import { stepSquads } from './patrols'
import { gunHost, stepBrains } from './soldiers'

/**
 * AcVigilar sweeps the head with the other actions; then the vision turns it (ASSUMPTION: the
 * organs' tick comes after the actions').
 */
export function turnHeads(w: Sim): void {
  for (const u of w.units) {
    if (!u.vision) continue
    if (u.watch) stepWatch(u.watch, u.vision, u)
    if (u.lookout) stepLookout(u.lookout, u.vision, lookoutHost(u))
    turnHead(u.vision)
  }
}

/**
 * Who sees what in this tick, and what the soldiers do about it (OURS: after everyone has
 * moved, in the order of the units, with no messages in between):
 * 1. the vision of every live soldier with AcVigilar (`sightPass`): what it sees, in
 *    `Unit.sight`; a commando seen is flagged (FL_VISTOAUX), and its `seen` is that flag from
 *    the next tick on (FUN_0055c0a0);
 * 2. its brain takes what it saw (`perceive`) and has its tick (`stepBrain`);
 * 3. the patrols act on what their members saw (`stepSquad`);
 * 4. its weapon has its tick (soldierGun.ts).
 */
export function see(w: Sim): void {
  const targets = sightTargets(w)
  const byId = new Map(targets.map((t) => [t.id, t]))
  const seenByGermans = look(w, targets)
  stepBrains(w, byId)
  stepSquads(w, byId)
  // MSGO_MOTOR_SETANG to the nests in this tick: the motor turns to the one with the most
  // charisma (the gunner's acMetrallero over the nest's own AcNidoMetralleta).
  const turns = new Map<string, { angle: number; charisma: number }>()
  const turn = (id: string, angle: number, charisma: number) => {
    const was = turns.get(id)
    if (!was || charisma >= was.charisma) turns.set(id, { angle, charisma })
  }
  stepGunners(w, byId, turn)
  for (const u of w.units) if (u.gun && !u.death) stepSoldierGun(u.gun, gunHost(w, u))
  for (const o of w.objects) if (o.nest && !o.removed) stepNestOf(w, o, o.nest, turn)
  for (const u of w.units) if (u.crew && u.lookout && !u.death) stepCrewOf(w, u, byId)
  for (const u of w.units) if (u.turret && !u.death) stepTurretOf(w, u, u.turret)
  for (const [id, { angle }] of turns) {
    const o = w.object(id)
    if (o) o.angle = normalizeAngle(angle)
  }
  for (const u of w.units) if (u.side === 2) u.seen = seenByGermans.has(u.id)
}

/**
 * The vision of every live soldier with AcVigilar in this tick (`Unit.sight`). Returns the
 * commandos the Germans have seen.
 */
function look(w: Sim, targets: readonly SightTarget[]): Set<string> {
  const seenByGermans = new Set<string>()
  for (const u of w.units) {
    if (!looks(u)) continue
    const seen = sightPass(visionCone(u, u.vision!), u, targets, w.mesh, w.obstacles, {
      height: u.vision!.height,
    })
    u.sight = { tick: w.tick, seen: seen.map((t) => t.id) }
    // AcVigilar's watcher (FUN_0053c350): where the element it is fixed on is.
    if (u.watch) for (const t of seen) watchSaw(u.watch, t.id, [t.x, t.y, t.z])
    if (u.side === 1) for (const t of seen) if (t.flags & FL.ALLY) seenByGermans.add(t.id)
  }
  return seenByGermans
}

/** A live soldier with a vision and AcVigilar looks every tick. */
function looks(u: Unit): boolean {
  return (
    !u.death && u.vision !== null && (u.watch !== null || u.lookout !== null) && u.holder === null
  )
}

/**
 * The elements the vision can see, as it sees them (the world's list the game's box search
 * walks, `[0x7b72f0]+0x260`, FUN_005fe0d0 → FUN_005fdff0):
 * - the characters on the map (not the ones in a container nor `gone`, nor a commando out of that list,
 *   camouflaged or diving unseen, `unlisted`): a live commando is an ally (FL_VIS_ALIADO),
 *   crouched or diving (still seen when it dived); a
 *   live German is seen only attacking (FL_VIS_ALEMAN_ATACANDO, its brain in 7 or 0xf, or a
 *   patrol's member with its mark, `memberAttacking`); the dying and the dead are FL_MUERTO, with
 *   FL_VIS_ALEMANMUERTO or FL_VIS_ALIADOMUERTO;
 * - the decoys that are on (FL_VIS_SENUELO), neutral;
 * - the logical footprints (FL_VIS_PISADA), neutral.
 */
export function sightTargets(w: Sim): SightTarget[] {
  const targets: SightTarget[] = []
  for (const u of w.units) {
    if (u.holder !== null || u.unlisted || u.gone) continue
    let flags = 0
    if (u.death) flags = FL.DEAD | (u.side === 2 ? FL.DEAD_ALLY : FL.DEAD_GERMAN)
    else if (u.side === 2) {
      flags = FL.ALLY
      if (u.crouched) flags |= FL.CROUCHED
      if (u.diving) flags |= FL.DIVING
    } else if (u.brain?.attacking || memberAttacking(u)) flags = FL.GERMAN_ATTACKING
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
  for (const o of w.objects) {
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
  for (const p of w.trail)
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
export function sightReport(
  w: Sim,
  id: string,
): { unit: string; result: SightResult | 'hidden' }[] {
  const u = w.unit(id)
  if (!u || !looks(u)) return []
  const cone = visionCone(u, u.vision!)
  const targets = new Map(sightTargets(w).map((t) => [t.id, t]))
  return w.units
    .filter((c) => c.side === 2 && c.kit && !c.death)
    .map((c) => {
      const t = targets.get(c.id)
      if (!t) return { unit: c.id, result: 'hidden' as const }
      const result = canSee(cone, u, t, w.mesh, w.obstacles, { height: u.vision!.height })
      return { unit: c.id, result }
    })
}

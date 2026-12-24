// Making a character from what the mission gives of it.

import { MotorArbiter } from '../arbiter'
import { freshCustody } from '../custody'
import { createBrain } from '../brain'
import { COMMANDOS, DEFAULT_RUN_SPEED, UNIT_HEIGHT, UNIT_RADIUS } from '../constants'
import { createFootprintWalker, footprintSeed } from '../footprints'
import { freshGotoMotor } from '../goRound'
import { createGunner } from '../gunner'
import { locate, nearestWalkablePoint, sectorZ } from '../nav/navMesh'
import { commandoMasks, type Masks } from '../objects'
import { createCrew } from '../patrolBoat'
import { createGun, GUN_SEQ } from '../soldierGun'
import { SmokeClock } from '../soldiers'
import { createTrailWalker } from '../trail'
import { createTurret } from '../turret'
import { createVehicle } from '../vehicle'
import { createKit } from '../verbs'
import { createVision } from '../vision'
import { freshWalkerSim } from '../walker'
import { createLookout, createWatch } from '../watch'
import type { Sim } from './internals'
import { makeWake } from './marks'
import { SEQ } from './poses'
import type { Unit, UnitInit } from './unit'
import { bindBarrel } from './verbs/barrel'
import { bindBombs } from './verbs/bomb'
import { bindClimb } from './verbs/climbing'
import { bindDecoys } from './verbs/decoy'
import { bindGrapple } from './verbs/grapple'
import { bindItem } from './verbs/item'
import { bindTrap } from './verbs/trap'
import { freshFollower } from './walking/motor'

/**
 * A commando's masks (`commandoMasks`), with what its auUsarVehiculo's `.VEHICULOS` adds to the
 * use mask (FUN_00433280).
 */
function riderMasks(init: UnitInit): Masks {
  const masks = commandoMasks((init.kit?.actions ?? []).map((a) => a.name))
  masks.use |= init.rider?.use ?? 0
  return masks
}

export function createUnit(w: Sim, init: UnitInit): Unit {
  let { x, y } = init
  let sector = locate(w.mesh, x, y)
  // A vehicle stays where the data puts it: the boat floats on deep water, which nobody walks.
  if (!init.vehicle && (sector < 0 || !w.mesh.sectors[sector]!.walkable)) {
    const near = nearestWalkablePoint(w.mesh, x, y)
    if (near) {
      ;[x, y] = near.point
      sector = near.sector
    }
  }
  const z = sector >= 0 ? sectorZ(w.mesh.sectors[sector]!, x, y) : 0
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
    gone: false,
    orderSpeed: null,
    held: false,
    sequences: init.sequences,
    radius: init.radius ?? UNIT_RADIUS,
    fullHeight: init.height ?? UNIT_HEIGHT,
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
    wake: init.wake ? makeWake(w, init.wake) : null,
    side: init.side ?? (init.kit ? 2 : 1),
    alert: 0,
    brain: init.brain ? createBrain(init.brain, new SmokeClock(w.brains)) : null,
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
    heard: init.ears ? [] : null,
    aboard: null,
    rider: init.rider ? { skills: init.rider.skills } : null,
    house: null,
    turret: init.turret ? createTurret(init.turret, init.angle) : null,
    crew: init.crew ? createCrew(init.crew.charisma) : null,
    gunSound: null,
    custody: freshCustody(),
  }
}

/** What the MIS gives each of the commando's actions to handle, once the objects are there. */
export function bindActions(w: Sim, u: Unit, init: UnitInit): void {
  if (!u.kit) return
  bindDecoys(w, u, init)
  bindItem(u, init)
  bindBarrel(u)
  bindGrapple(u)
  bindBombs(w, u, init)
  bindTrap(u, init)
  bindClimb(u, init)
}

// The characters' animations: the names of their sequences, the clocks they play with, the ones an
// action asks for, standing and getting down or up.

import { finished, frameAt } from '../animation'
import { MAX_TURN_PER_TICK } from '../constants'
import { wrap180 } from './angles'
import type { Unit } from './unit'
import type { MotorStep } from './walking/motor'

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
  /** AuCogeBarril's (COMANDO.ANM): lifting it (once, 3 ticks) and carrying it (by distance). */
  liftBarrel: 'COGEBARRIL',
  carryBarrel: 'LLEVABARRIL',
  /**
   * AuManejaBomba's and AuManejaCepo's (ARTIFIC.ANM): putting the bomb or the trap down
   * (forwards) and picking it up (backwards); once, 4 frames in 14 ticks.
   */
  placeBomb: 'PONEBOMBA',
  /** ClassAUAcuchillar's (COMANDO.ANM, LANCHIST.ANM): once, 4 frames in 13 ticks. */
  knife: 'SACACUCHILLO',
  /** ClassAcMuerte's: hurt (once, 1 frame in 5 ticks) and dying (MUERTE1 or MUERTE2, once). */
  hurt: 'HERIDO1',
  death: 'MUERTE',
  /** ClassAUGarfio's (COMANDO.ANM): carrying a body, by distance. */
  carryBody: 'LLEVARMUERTO',
  /**
   * ClassAUDisparar's with the pistol (every commando's ANM): drawing it (once, 3 frames in 6
   * ticks in COMANDO, 2 in 4 in the others), aiming (1 frame) and firing (once, 1 frame in 2
   * ticks, with the muzzle's hot spot). There are no crouched or lying ones.
   */
  drawPistol: 'DESENFUNDAPISTOLA',
  aimPistol: 'APUNTAPISTOLA',
  firePistol: 'DISPARAPISTOLA',
  drawSmg: 'DESENFUNDAMETRALLETA',
  aimSmg: 'APUNTAMETRALLETA',
  fireSmg: 'DISPARAMETRALLETA',
  /** With the sniper's rifle (FRANCO.ANM, FRANDES.ANM): 6 ticks, 2 and 2. */
  drawScope: 'DESENFUNDARIFLE',
  aimScope: 'APUNTARIFLE',
  fireScope: 'DISPARARIFLE',
  /**
   * AuEscalar's (COMANDO.ANM): taking hold of the wall (a chain, 4 ticks, on to the loop), climbing
   * (a loop of 14 ticks) and getting over the top (a chain of 16, on to ANDAR).
   */
  climbStart: 'ESCALAR_EMPIEZA',
  climbEnd: 'ESCALAR_FIN',
} as const

export function setSequence(u: Unit, name: string): void {
  // A new sequence starts its clocks from zero (FUN_00553ca0).
  u.sequence = name
  u.frame = 0
  u.distancePos = 0
  u.timePos = 0
}

/**
 * One tick of the animation an action asked for (`pose`), moving or not. As every sequence
 * (FUN_005546b0, FUN_00582d50), it advances with the distance `travelled` along the facing if it
 * has an `a` (LLEVABARRIL), and with the ticks otherwise (CAMUFLARSE, BUCEAR, LANZABARCA).
 */
export function playPose(u: Unit, travelled = 0): void {
  const { name, speed } = u.pose!
  if (u.sequence !== name) {
    setSequence(u, name)
    // Backwards, it starts from its end (BICHOSOLTAR at −1, to pick the raft up).
    if (speed < 0) u.timePos = Math.abs(u.sequences[name]?.duration ?? 0)
  }
  u.timePos += speed
  u.distancePos += travelled * speed
  const seq = u.sequences[name]
  if (!seq) u.frame = 0
  else if (seq.distance > 0) u.frame = frameAt(u.distancePos, seq.distance, seq.frames, seq.loop)
  else u.frame = frameAt(u.timePos, seq.duration, seq.frames, seq.loop)
}

/**
 * An action asks for one of the commando's animations (FUN_0055fde0), forwards or backwards:
 * played over the moving and standing ones until the action lets it go. Nothing if its ANM has
 * no such sequence.
 */
export function requestPose(u: Unit, name: string, speed: number): void {
  u.pose = u.sequences[name] ? { name, speed } : null
}

/** An action's animation from its first frame, even if it was already playing it. */
export function playOnce(u: Unit, name: string): void {
  requestPose(u, name, 1)
  if (u.pose) setSequence(u, name)
}

/** How many ticks one of the unit's sequences lasts (`bicho+0x3d0`): its `b`, whole. */
export function sequenceTicks(u: Unit, name: string): number {
  return Math.trunc(Math.abs(u.sequences[name]?.duration ?? 0))
}

/**
 * Standing: the turn it was told (`turnTo`) and the standing animation. With `motor`, the turn
 * is the motor's request, a step of nothing but the turn, and the simulator makes it
 * (`walkerStep`, clamped to 45° a tick); without it (the climber, OURS) it is made here.
 */
export function idle(u: Unit, motor?: MotorStep): void {
  if (u.turnTo !== null) {
    // Until it is done (< 0.001°).
    const turn = wrap180(u.turnTo - u.angle)
    if (Math.abs(turn) < 0.001) u.turnTo = null
    else if (motor) {
      motor.turn = turn
      motor.facing = true
    } else {
      const step = Math.max(-MAX_TURN_PER_TICK, Math.min(MAX_TURN_PER_TICK, turn))
      u.angle = (((u.angle + step) % 360) + 360) % 360
      u.heading = u.angle
    }
  }
  // An action's animation (camouflaged, diving) wins over the standing ones.
  if (u.pose) {
    playPose(u)
    return
  }
  // Crouched and still: keep the crawling pose where it stopped (ASSUMPTION).
  if (u.crouched) {
    if (u.sequence !== SEQ.crawl) setSequence(u, SEQ.crawl)
    return
  }
  // An action's request wins; when it is dropped, REPOSO starts again from its first frame.
  const name = u.ambient && u.sequences[u.ambient] ? u.ambient : SEQ.idle
  if (u.sequence !== name) setSequence(u, name)
  u.timePos += 1
  const seq = u.sequences[name]
  u.frame = seq ? frameAt(u.timePos, seq.duration, seq.frames, seq.loop) : 0
}

export function updateTransition(u: Unit): void {
  const seq = u.sequences[SEQ.crouch]
  u.timePos += 1
  if (!seq || finished(seq, 0, u.timePos)) {
    u.transition = null
    setSequence(u, u.crouched ? SEQ.crawl : SEQ.idle)
    return
  }
  const frame = frameAt(u.timePos, seq.duration, seq.frames, false)
  u.frame = u.transition?.reverse ? seq.frames - 1 - frame : frame
}

/** On its feet at once, with no transition: the first frame of ANDAR (FUN_00560bf0). */
export function standUp(u: Unit): void {
  if (!u.crouched) return
  u.crouched = false
  setSequence(u, SEQ.walk)
}

/**
 * FUN_0055fde0 with its last argument at 1, as an action that needs him standing asks for its
 * animation: the posture's flags are cleared at once, with no transition (`playOnce` next).
 */
export function clearCrouch(u: Unit): void {
  u.crouched = false
  u.transition = null
}

/**
 * `bicho+0x58`, deduced from what he does: with the rifle out (ClassAUDisparar, FUN_00426040 and
 * FUN_004261e0) half his height (`0x6dcdb8`), and so where he shoots from and where the soldiers'
 * eyes look for him; otherwise all of it. Called whenever the rifle comes out or goes, and after
 * a restore.
 */
export function setHeight(u: Unit): void {
  const rifle = u.verb?.verb === 'MIRILLA' && u.verb.phase !== 'end' && u.verb.weapon !== null
  u.height = rifle ? u.fullHeight * 0.5 : u.fullHeight
}

/** Gets down or up, with the AGACHARSE transition when its ANM has one. */
export function setCrouched(u: Unit, crouched: boolean): void {
  if (u.crouched === crouched) return
  u.crouched = crouched
  u.running = false
  if (u.sequences[SEQ.crouch]) {
    u.transition = { reverse: !crouched }
    setSequence(u, SEQ.crouch)
  }
}

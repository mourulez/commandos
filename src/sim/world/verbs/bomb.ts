// The time bomb (AuManejaBomba): putting it down and picking it up. Its explosion is in
// impacts/explosions.ts.

import { holdNoise, NOISE, noiseOf } from '../../noise'
import { enterContainer, handleBomb, inReach, lying, type WorldObject } from '../../objects'
import { TICKTOCK_SOUND } from '../../sound'
import { endVerbAction, type VerbAction } from '../../verbAction'
import { type Kit, setAllowed } from '../../verbs'
import { say } from '../actions'
import { angleTo } from '../angles'
import type { Sim } from '../internals'
import { placeTicks, putAhead } from '../placing'
import { requestPose, SEQ } from '../poses'
import type { Unit, UnitInit } from '../unit'
import { endOrder } from '../walking/motor'
import type { VerbMechanic } from './mechanic'

/** One entry of AuManejaBomba (`+0x28`, records of `0x40` bytes, read by FUN_0042f750). */
export interface BombEntry {
  /** The bomb's token (`+0`, the object bound to it). */
  readonly token: string
  /**
   * `.ACTIVABLE SI` (`+0x30`): a charge, which waits for the detonator. Without it (`+0x34` = 1)
   * the bomb is armed when it is put down: MSG_MANIPULA_BOMBA.
   */
  readonly activable: boolean
  /**
   * Carried (`+0x2c`): set when it goes into the container, cleared once it has been put down and
   * shown, not when it leaves the container.
   */
  carried: boolean
}

/** What ClassAUManejaBomba keeps between its orders. */
export interface BombHandler {
  /** Its `.OBJETOS`, in order. Each bomb's drop number (`+0x3c`) is its `WorldObject.dropped`. */
  readonly entries: BombEntry[]
  /** How many it has dropped (`+0x34`): each dropped bomb takes the next number. */
  drops: number
}

/**
 * AuManejaBomba's entries: the bombs of its `.OBJETOS`, carried if they start in its container.
 */
export function bindBombs(w: Sim, u: Unit, init: UnitInit): void {
  if (u.kit?.charisma.AUMANEJABOMBA === undefined) return
  const entries = (init.kit?.handles ?? []).flatMap((token) => {
    const o = w.object(token)
    if (o?.kind !== 'bomb') return []
    const activable = init.kit?.activable?.includes(token) ?? false
    return [{ token, activable, carried: o.holder === u.id }]
  })
  if (entries.length > 0) u.bombs = { entries, drops: 0 }
}

/** The bombs of its AuManejaBomba, with their entries, in the order of its `.OBJETOS`. */
function bombsOf(w: Sim, u: Unit): { entry: BombEntry; o: WorldObject }[] {
  return (u.bombs?.entries ?? []).flatMap((entry) => {
    const o = w.object(entry.token)
    return o ? [{ entry, o }] : []
  })
}

/**
 * AuManejaBomba's method 17 (FUN_0042f4b0): BOMBATIEMPO and CARTUCHO while one of its entries is
 * carried, ACTIVADOR while one has a drop number and has not exploded.
 */
export function askBombs(w: Sim, u: Unit, kit: Kit): void {
  if (!u.bombs) return
  const entries = u.bombs.entries
  const carried = entries.some((e) => e.carried)
  setAllowed(kit, 'BOMBATIEMPO', carried)
  setAllowed(kit, 'CARTUCHO', carried)
  const armed = entries.some((e) => {
    const o = w.object(e.token)
    return o !== undefined && o.dropped !== 0 && !o.exploded
  })
  setAllowed(kit, 'ACTIVADOR', armed)
}

/**
 * AuManejaBomba's start (method 12, FUN_0042fed0) with BOMBATIEMPO's subcommand, SUELTA
 * (FUN_0042f030): the first bomb it carries that fits ahead (`putAhead`). It says NM, the bomb
 * takes the next drop number (`+0x34`) and the action waits in state 4 to face it. With none
 * that fits, it is over and says nothing.
 */
function startBomb(w: Sim, u: Unit, action: VerbAction): void {
  const handler = u.bombs
  for (const { entry, o } of bombsOf(w, u)) {
    if (!handler || !entry.carried || o.holder !== u.id) continue
    const angle = putAhead(w, u, o)
    if (angle === null) continue
    action.angle = angle
    action.object = o.id
    handler.drops++
    o.dropped = handler.drops
    say(w, u, 'NM')
    action.state = 4
    return
  }
  endVerbAction(action)
}

/**
 * FUN_0042ee40 (also AuManejaBomba's answer to MSG_SOY_UNA_BOMBA, from the hand): the first of
 * its bombs not carried that lies within reach of the hand (FUN_0055aca0). It says NM, turns to
 * it (MSGO_MOTOR_SETANG), plays PONEBOMBA backwards (priority 10, once), counter 0, state 2.
 * Returns whether there was one.
 */
export function takeBomb(w: Sim, u: Unit, action: VerbAction): boolean {
  const found = bombsOf(w, u).find(({ entry, o }) => !entry.carried && lying(o) && inReach(u, o))
  if (!found) return false
  const { o } = found
  endOrder(u)
  say(w, u, 'NM')
  u.turnTo = angleTo(u, o.x, o.y)
  requestPose(u, SEQ.placeBomb, -1)
  action.object = o.id
  action.ticks = 0
  action.state = 2
  return true
}

/**
 * One tick of AuManejaBomba (method 3, FUN_0042ebe0), by its state (`+0x38`):
 * - 2: the bomb goes into its container (FUN_00559d60: a counting bomb stops); carried, drop
 *   number 0; then 3.
 * - 3: once PONEBOMBA has played (the counter up to `bicho+0x3d0`), over.
 * - 4: once the commando faces the bomb (within 5° of `+0x44`, with no limit of ticks),
 *   PONEBOMBA forwards (priority 6, once), counter 0; then 5.
 * - 5: once PONEBOMBA has played, the bomb shows (FUN_00559340(1)), it is no longer carried and,
 *   a time bomb (`+0x34`), it gets MSG_MANIPULA_BOMBA: it starts counting. Over.
 *
 * Over, it lets the animation go and is in state 0 (method 11). Returns whether it is over.
 */
function stepBomb(w: Sim, u: Unit, action: VerbAction): boolean {
  const kit = u.kit!
  const found = bombsOf(w, u).find(({ o }) => o.id === action.object)
  switch (action.state) {
    case 2:
      if (found && found.o.holder === null) {
        enterContainer(found.o, u.id)
        found.entry.carried = true
        found.o.dropped = 0
        kit.carried.push({ token: found.o.id, macro: found.o.macro })
      }
      action.state = 3
      return false
    case 3:
      if (++action.ticks < placeTicks(u)) return false
      break
    case 4:
      // The game compares the angles as they are, without wrapping them.
      if (Math.abs(u.angle - action.angle) < 5) {
        requestPose(u, SEQ.placeBomb, 1)
        action.ticks = 0
        action.state = 5
      }
      return false
    case 5:
      if (++action.ticks < placeTicks(u)) return false
      if (found) {
        found.o.shown = true
        found.entry.carried = false
        kit.carried = kit.carried.filter((c) => c.token !== found.o.id)
        if (!found.entry.activable) handleBomb(found.o)
      }
      break
  }
  u.pose = null
  action.object = null
  action.state = 0
  endVerbAction(action)
  return true
}

/**
 * The TKTK of each bomb that ticks, on while its tick-tock sounds. OURS (the project's decision):
 * the game never makes this noise. The bomb's tick-tock is a sound alone (the object at `+0x12c`,
 * FUN_005d8b20, with no kind nor place for the ears), although TKTK is in the table of radii. Its
 * kind (attention, as the decoy's) is ours too.
 */
export function holdTickTocks(w: Sim): void {
  for (const o of w.objects)
    if (o.kind === 'bomb')
      holdNoise(
        w.lastingNoises,
        noiseOf(o, { kind: NOISE.attention, code: 'TKTK' }),
        !o.removed && o.sound?.effect === TICKTOCK_SOUND.effect,
      )
}

/** AuManejaBomba refuses to be cancelled (its method 10, FUN_0042e660, answers 0). */
export const BOMB: VerbMechanic = { start: startBomb, step: stepBomb, cancellable: () => false }

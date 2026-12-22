// The decoy (AuManejaSegnuelo): dropping it, its switch and picking it up.

import { addNoise, NOISE, noiseOf } from '../../noise'
import { DROP_ANGLES, enterContainer, inReach, type WorldObject } from '../../objects'
import { endVerbAction, type VerbAction } from '../../verbAction'
import { setAvailable } from '../../verbs'
import { say } from '../actions'
import { angleTo } from '../angles'
import type { Sim } from '../internals'
import { placeAhead } from '../placing'
import type { Unit, UnitInit } from '../unit'
import { endOrder } from '../walking/motor'
import type { VerbMechanic } from './mechanic'

/** What AuManejaSegnuelo keeps between its orders (ClassAUManejaSegnuelo). */
export interface DecoyHandler {
  /** Its `.OBJETOS`: the decoys it handles, by token (its entries, `+0x2c`). */
  readonly tokens: readonly string[]
  /**
   * The switch's state (`+0x44`): ACTIVA and DESACTIVA flip it, dropping a decoy clears it. It
   * says which of the two switch verbs to hide when the decoy is picked up again.
   */
  lit: boolean
  /** How many times it has dropped one (`+0x34`): each dropped decoy takes the next number. */
  drops: number
  /** Ticks to the next DCOY of its decoys that are on (`beatDecoys`); 0: the next is now. */
  beat: number
}

/** `.INTERVALOSND` of SEGNUELO.MAC, the same for every decoy of the data: ticks between two DCOY. */
export const DECOY_INTERVAL = 30

/** The subcommand each decoy verb starts AuManejaSegnuelo with (`+0x50` of its record). */
const DECOY_SUBCOMMAND = {
  SEGNUELO: 'SUELTA',
  // The switch shows the decoy's state: OFF while it is off, and touching it switches it on.
  ACTSENUELOOFF: 'ACTIVA',
  ACTSENUELOON: 'DESACTIVA',
} as const

/** AuManejaSegnuelo's entries: the decoys of its `.OBJETOS` (FUN_00431630 binds them). */
export function bindDecoys(w: Sim, u: Unit, init: UnitInit): void {
  if (u.kit?.charisma.AUMANEJASEGNUELO === undefined) return
  const tokens = (init.kit?.handles ?? []).filter((t) => w.object(t)?.kind === 'decoy')
  if (tokens.length > 0) u.decoys = { tokens, lit: false, drops: 0, beat: 0 }
}

/** The decoys of its AuManejaSegnuelo, in the order of its `.OBJETOS`. */
function decoysOf(w: Sim, u: Unit): WorldObject[] {
  return (u.decoys?.tokens ?? []).flatMap((t) => w.object(t) ?? [])
}

/**
 * A decoy that is on makes the noise DCOY (kind 2), at once and then every DECOY_INTERVAL ticks,
 * until it is switched off or picked up. OURS (the project's decision): the game's is a lasting
 * noise instead (FUN_005289d0 starts it with the switch, FUN_005d9840), heard every tick; its
 * acSegnuelo counts `.INTERVALOSND` (FUN_00528700) and nothing reads the count.
 */
export function beatDecoys(w: Sim): void {
  for (const u of w.units) {
    const handler = u.decoys
    if (!handler) continue
    const lit = decoysOf(w, u).filter((o) => o.on && o.holder === null)
    if (lit.length === 0) {
      handler.beat = 0
      continue
    }
    if (handler.beat === 0) {
      for (const o of lit) addNoise(w.noises, noiseOf(o, { kind: NOISE.attention, code: 'DCOY' }))
      handler.beat = DECOY_INTERVAL
    }
    handler.beat--
  }
}

/**
 * AuManejaSegnuelo's start (method 12, FUN_00431c40) with the verb's subcommand:
 * - ACTIVA or DESACTIVA: the switch (FUN_00430ff0), and the action is over;
 * - otherwise it picks up one of its decoys within reach of the hand (FUN_00431270) or, with
 *   none, drops one it carries (FUN_00431bb0). With nothing to do it is over, and says nothing.
 */
function startDecoy(w: Sim, u: Unit, action: VerbAction): void {
  const subcommand = DECOY_SUBCOMMAND[action.verb as keyof typeof DECOY_SUBCOMMAND]
  if (subcommand === 'ACTIVA' || subcommand === 'DESACTIVA') {
    switchDecoy(w, u, subcommand === 'ACTIVA')
    endVerbAction(action)
    return
  }
  if (takeDecoy(w, u, action) || dropDecoy(w, u, action)) return
  endVerbAction(action)
}

/**
 * FUN_00430ff0: the decoy dropped first of the ones on the map (the lowest `dropped` above 0).
 * The switch flips (`+0x44`), the decoy gets MSG_SEGNUELO_ONOFF (FUN_005289d0: on, into the
 * world's list and its sound on; or off), the slot shows the other verb (ACTIVA: ON shown, OFF
 * hidden; DESACTIVA: the opposite) and the commando says NM. Without one, nothing.
 */
function switchDecoy(w: Sim, u: Unit, on: boolean): void {
  const handler = u.decoys
  if (!handler || !u.kit) return
  let first: WorldObject | null = null
  for (const o of decoysOf(w, u))
    if (o.dropped > 0 && (!first || o.dropped < first.dropped)) first = o
  if (!first) return
  handler.lit = !handler.lit
  first.on = !first.on
  setAvailable(u.kit, 'ACTSENUELOON', on)
  setAvailable(u.kit, 'ACTSENUELOOFF', !on)
  say(w, u, 'NM')
}

/**
 * FUN_00431270 (also its answer to MSG_SOY_UN_SEGNUELO, from the hand): the first of its decoys
 * on the map within reach (FUN_0055aca0). The commando turns to it (MSGO_MOTOR_SETANG), says NM
 * and goes to state 2, which takes it next tick. Returns whether there was one.
 */
export function takeDecoy(w: Sim, u: Unit, action: VerbAction): boolean {
  const o = decoysOf(w, u).find((d) => d.holder === null && inReach(u, d))
  if (!o) return false
  endOrder(u)
  action.object = o.id
  u.turnTo = angleTo(u, o.x, o.y)
  say(w, u, 'NM')
  action.state = 2
  return true
}

/**
 * FUN_00431bb0: the first decoy it carries that can be put down (FUN_00431430: from straight
 * ahead, every 22.5° clockwise, the first place where it fits). The commando turns to it
 * (MSGO_MOTOR_SETANG; the angle kept in `+0x48`) and its walk stops; the decoy takes the next
 * drop number (`+0x34`); the commando says NM and the action waits in state 4 to face it.
 * Returns whether it dropped one.
 */
function dropDecoy(w: Sim, u: Unit, action: VerbAction): boolean {
  const handler = u.decoys
  if (!handler) return false
  for (const o of decoysOf(w, u)) {
    if (o.holder !== u.id) continue
    for (const turn of DROP_ANGLES) {
      const angle = placeAhead(w, u, o, turn)
      if (angle === null) continue
      endOrder(u)
      u.turnTo = angle
      action.angle = angle
      handler.drops++
      o.dropped = handler.drops
      action.object = o.id
      say(w, u, 'NM')
      action.state = 4
      return true
    }
  }
  return false
}

/**
 * One tick of AuManejaSegnuelo (method 3, FUN_00430e00), by its state:
 * - 2: the decoy goes into the commando's container (FUN_00559d60): carried, not drawn, its
 *   sound off (MSGA_ENTRADAENCONTENEDOR); then 3.
 * - 3: SEGNUELO shows again and the switch's verb hides (OFF, or ON if it was lit); over.
 * - 4: once the commando faces the decoy (within 5° of `+0x48`), 5.
 * - 5: the decoy is drawn (FUN_00559340(1)) and on the map; SEGNUELO hides, ACTSENUELOOFF shows
 *   and the switch is off (`+0x44` = 0); over.
 *
 * Returns whether it is over.
 */
function stepDecoy(w: Sim, u: Unit, action: VerbAction): boolean {
  const kit = u.kit!
  const handler = u.decoys
  const o = action.object ? w.object(action.object) : undefined
  switch (action.state) {
    case 2:
      if (!o || o.holder !== null) break
      enterContainer(o, u.id)
      o.dropped = 0
      kit.carried.push({ token: o.id, macro: o.macro })
      action.object = null
      action.state = 3
      return false
    case 3:
      setAvailable(kit, 'SEGNUELO', true)
      setAvailable(kit, handler?.lit ? 'ACTSENUELOON' : 'ACTSENUELOOFF', false)
      break
    case 4:
      // The game compares the angles as they are, without wrapping them.
      if (Math.abs(u.angle - action.angle) < 5) action.state = 5
      return false
    case 5:
      if (o) {
        o.shown = true
        kit.carried = kit.carried.filter((c) => c.token !== o.id)
      }
      action.object = null
      setAvailable(kit, 'SEGNUELO', false)
      setAvailable(kit, 'ACTSENUELOOFF', true)
      if (handler) handler.lit = false
      break
  }
  action.state = 0
  endVerbAction(action)
  return true
}

/**
 * AuManejaSegnuelo cancelled only goes back to its state 0 (method 13, FUN_00430a90): a decoy
 * placed and not shown yet stays so.
 */
function cancelDecoy(_w: Sim, _u: Unit, action: VerbAction): void {
  action.state = 0
}

export const DECOY: VerbMechanic = { start: startDecoy, step: stepDecoy, cancel: cancelDecoy }

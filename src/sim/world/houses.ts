// The houses (acCasa, docs/motor/casas.md): who can go in, going in and coming out, and what
// happens to those inside when one falls.

import { CRAFT_USE } from '../craft'
import { IMPACT } from '../explosion'
import { locate, sectorZ } from '../nav/navMesh'
import { endVerbAction, type VerbAction } from '../verbAction'
import { setPosture } from '../verbs'
import { gotoClaim, say } from './actions'
import { emitEvent } from './events'
import { updateSector } from './ground'
import { impact } from './impacts/impact'
import type { Sim } from './internals'
import type { Unit } from './unit'
import { BOARD_REACH } from './vehicles/boarding'
import type { UseAction } from './verbs/use'
import { endOrder } from './walking/motor'

/**
 * What acCasa gives each one inside when its house falls (MSGA_ARGG, FUN_004eec60 →
 * FUN_00587990): `BOMBA` (1), power 100, from themselves.
 */
const HOUSE_FALL_IMPACT = { type: IMPACT.bomb, power: 100 } as const

/**
 * The kinds of acCasa's habitáculo (`+0x8c`, set by its reader FUN_004eed40): with `.CARCEL`, the
 * prison (tooltip `0CAR`); without it, the barracks if it has `.NUMREGENSOLDIERS` (`0GUA`) and the
 * house if not (`0CAS`). Its tick (FUN_004f07e0) lets the commandos use only the house, and the
 * prison with a prisoner in it.
 */
export const HOUSE_TYPE = { prison: 0x80, barracks: 0x100, house: 0x200 } as const

/** acCasa's habitáculo: FUN_00537b60(0x14), twenty seats. */
export const HOUSE_SEATS = 20

/**
 * The ticks a commando waits for the door, going in (acUsaHab's state 3, FUN_00538c00) and coming
 * out (state 4, FUN_00538c30): its count (`+0x64`) starts at 5 and goes in or out when it is
 * spent.
 */
export const HOUSE_DOOR = 5

/**
 * A house (`acCasa`): where one goes in and comes out (`.XYZENTRADA`, `.XYZSALIDA`). The patrols
 * go into any; the commandos, into the houses (`HOUSE_TYPE.house`).
 */
export interface HouseInit {
  id: string
  entry: readonly [number, number, number]
  exit: readonly [number, number, number]
  /** Its habitáculo's kind (`HOUSE_TYPE`); a house if absent. */
  type?: number
  /**
   * Its acCasaLogica's `.TOKENCASA`: the house or tree that, giving way, takes this one with it
   * (`houseFalls`). Null or absent: none.
   */
  falls?: string | null
}

/** Whether the house is standing: its acCasa is there (`houseFalls`). */
export function houseStands(w: Sim, id: string): boolean {
  return standingHouse(w, id) !== null
}

/** A house that is standing (`acCasa`), by id; null if there is none or it has fallen. */
export function standingHouse(w: Sim, id: string | null): HouseInit | null {
  if (id === null || w.fallenHouses.has(id)) return null
  return w.houses.find((h) => h.id === id) ?? null
}

/** Whether all of the house's seats are taken (FUN_00538b20: `+0xc` against `+0x8`). */
export function houseFull(w: Sim, h: HouseInit): boolean {
  return w.units.filter((x) => x.house === h.id).length >= HOUSE_SEATS
}

/**
 * A commando can go into the house (MSG_SOY_UNA_CASA → MSGA_ENTRAR_HABITACULO): it has acUsaHab
 * and is on foot, with auUsarVehiculo's bit 8, which acCasa's use mask has while it is a house
 * (FUN_004eed40, FUN_004f07e0: not the barracks, nor a prison without a prisoner, which the
 * world does not model); and a seat is free (FUN_00538b20, FUN_00536df0).
 */
export function canEnter(w: Sim, u: Unit, h: HouseInit): boolean {
  if (!u.rider || u.aboard || u.house || u.holder !== null || u.diving) return false
  if ((h.type ?? HOUSE_TYPE.house) !== HOUSE_TYPE.house) return false
  if ((u.masks.use & CRAFT_USE.seat) === 0) return false
  return !houseFull(w, h)
}

/**
 * auUsar on its way into a house: once the walk is over near its door (OURS, as `stepBoard`; the
 * game's acUsaHab acts when it touches the house, MSGA_COLISION_DINAMICA), it asks for the door
 * (MSGA_CASA_GET_IN, which opens it) and waits HOUSE_DOOR ticks (its state 3, FUN_00538c00);
 * then it goes in (`enterHouse`). If the walk ended elsewhere it gives up saying NM; if the house
 * can no longer be gone into (it fell, it is full), silently. Returns whether it is over.
 */
export function stepHouse(w: Sim, u: Unit, use: UseAction): boolean {
  const h = standingHouse(w, use.object)
  if (!h || !canEnter(w, u, h)) {
    endOrder(u)
    return true
  }
  if (use.state === 2) {
    if (u.path.length > 0) return false
    if (Math.hypot(h.entry[0] - u.x, h.entry[1] - u.y) > BOARD_REACH + u.radius) {
      say(w, u, 'NM')
      return true
    }
    use.state = 3
    use.ticks = HOUSE_DOOR
    return false
  }
  if (use.ticks > 0) {
    use.ticks--
    return false
  }
  enterHouse(u, h)
  return true
}

/**
 * Into the house (FUN_00538530, as into a vehicle; a patrol's link too, `linkEnter`): it stops,
 * is out of the world (not drawn, not seen, not solid: `bicho+0x138`, out of the lists of
 * collisions and of sight) where it stands, and a commando's stack shows only the verb that
 * takes it out (CASA, ours), standing.
 */
export function enterHouse(u: Unit, h: HouseInit): void {
  endOrder(u)
  u.arbiter?.release(gotoClaim(u))
  u.house = h.id
  u.unlisted = true
  u.running = false
  u.turnTo = null
  u.path = []
  u.destination = null
  if (u.kit) {
    u.crouched = false
    u.kit.aboard = { element: h.id, exit: 'CASA', allowed: [] }
    setPosture(u.kit, false)
  }
}

/**
 * Out of the house at (x, y, z) (FUN_005388a0; a patrol's link, `linkLeave`): back in the world
 * and shown, its stack back.
 */
export function leaveHouse(w: Sim, u: Unit, [x, y, z]: readonly [number, number, number]): void {
  Object.assign(u, { x, y, z, prevX: x, prevY: y, prevZ: z, house: null, unlisted: false })
  u.path = []
  u.destination = null
  updateSector(w, u)
  if (u.kit) u.kit.aboard = null
}

/**
 * CASA (ours), the verb that takes a commando out of its house: MSGA_PUEDO_BAJAR, which in a
 * house (FUN_0053a470 → FUN_005377f0) puts it where its seat's `.SALIDA` (the house's
 * `.XYZSALIDA`) lies in a sector, asks for the door (MSGA_CASA_GET_OUT) and waits HOUSE_DOOR
 * ticks, still in (its state 4, FUN_00538c30); then it is out (`leaveHouse`). Without a sector
 * there, the game does nothing: OURS, it says IM and stays in. Returns whether the verb is over.
 */
export function stepHouseExit(w: Sim, u: Unit, action: VerbAction): boolean {
  const h = standingHouse(w, u.house)
  if (!h) {
    endVerbAction(action, 'IM')
    return true
  }
  if (action.state === 0) {
    const [x, y, z] = h.exit
    const sector = locate(w.mesh, x, y, z)
    if (sector < 0) {
      endVerbAction(action, 'IM')
      say(w, u, 'IM')
      return true
    }
    Object.assign(u, { x, y, prevX: x, prevY: y, sector })
    u.z = u.prevZ = sectorZ(w.mesh.sectors[sector]!, x, y)
    action.state = 4
    action.ticks = HOUSE_DOOR
    return false
  }
  if (action.ticks > 0) {
    action.ticks--
    return false
  }
  leaveHouse(w, u, [u.x, u.y, u.z])
  endVerbAction(action)
  return true
}

/**
 * One that gives way (FUN_00500750) sends MSGA_EXPLOTA_AHORAEXPLOTO to the ones that asked it
 * to (MSGA_EXPLOTA_AVISAME_AL_EXPLOTAR, up to 5): the acCasaLogica of the houses whose
 * `.TOKENCASA` it is (FUN_004f0c00). Each one (FUN_004f0ce0) sends MSGA_ARGG to its house, whose
 * acCasa kills everyone inside (FUN_004eec60: `HOUSE_FALL_IMPACT`, from themselves) and lets no
 * more soldiers come out of it (`+0x78` = 0); then it tells the mission that the house is dead
 * (FUN_00465300, type 3); then MSG_DESACTUAR does away with the house's actions (ClassBicho,
 * FUN_0055b380), and it leaves the world's lists. OURS: at once; the game's message waits in the
 * queue for the end of the tick (FUN_006164c0). Either way it is before what gives way starts to
 * burn, on the next tick, and before those inside have finished dying.
 */
export function houseFalls(w: Sim, name: string): void {
  for (const h of w.houses) {
    if (h.falls !== name || w.fallenHouses.has(h.id)) continue
    w.fallenHouses.add(h.id)
    for (const u of w.units)
      if (u.house === h.id) impact(w, u, { ...HOUSE_FALL_IMPACT, from: u.id })
    emitEvent(w, { type: 'dead', who: h.id })
  }
}

// The commandos' verbs: a fixed catalog (ours, from the game's table of verbs), the state of each
// commando's verbs, its ammunition, kit and objects, and the stack the interface shows. Pure: the
// engine builds a kit from the mission and asks for the stack. See docs/motor/verbos.md.

/**
 * The verbs of the catalog: the game's `IT_…` names without the prefix, and ours (BARCA, CAMION,
 * NIDO and CASA: getting out of the raft, of the truck, of the machine-gun nest and of a house,
 * instead of the game's photos in their container).
 */
export const VERB_IDS = [
  'AGACHARSE',
  'LEVANTARSE',
  'PISTOLA',
  'MANO',
  'CUCHILLO',
  'JERINGUILLALETAL',
  'MIRILLA',
  'ARPON',
  'METRALLETA',
  'GRANADA',
  'SEGNUELO',
  'BALSA',
  'BOMBATIEMPO',
  'CARTUCHO',
  'BOTIQUIN',
  'UNIFORME',
  'ACTSENUELOOFF',
  'ACTSENUELOON',
  'ACTIVADOR',
  'CEPO',
  'CAMUFLARSE',
  'TRAJEBUZO',
  'INSIGNIA',
  'ALICATE',
  'PIOLET',
  'BARCA',
  'CAMION',
  'NIDO',
  'CASA',
] as const
export type VerbId = (typeof VERB_IDS)[number]

/**
 * How a verb is used on a touch screen: `immediate` acts when touched; `target` is armed and the
 * next tap on the map is its target; `drop` is armed too and leaves the object at the feet;
 * `held` starts when touched and, while it runs, every tap on the map is its target (the weapon
 * out: each tap a shot); touched again, it is undone.
 */
export type VerbUse = 'immediate' | 'target' | 'drop' | 'held'

/** The weapons of the game's table (0x7501e0, records of 0xa8). */
export type Weapon = 'PISTOLA' | 'MIRILLA' | 'METRALLETA' | 'BALLESTA' | 'GRANADA' | 'ARPON'

/** What a verb spends, and so what its counter shows. */
export type VerbResource =
  | { kind: 'none' }
  | { kind: 'ammo'; weapon: Weapon }
  /** The first-aid kit's doses. */
  | { kind: 'doses' }
  /** The objects it carries made from this macro (the decoy, the bombs, the trap). */
  | { kind: 'objects'; macro: string }
  /** `auInsignia .USOS`. */
  | { kind: 'uses' }

/** Verbs that share one slot of the stack: the first available one shows (FUN_005dcd20). */
export type SlotGroup = 'posture' | 'decoy'

export interface VerbDef {
  id: VerbId
  /** The game's id (`+0x20` of its record in the table at 0x7b1808). */
  gameId: number
  /** Its place in the stack, from the bottom: lower first, then the catalog's order. */
  rank: number
  use: VerbUse
  resource: VerbResource
  slotGroup: SlotGroup | null
  /** The MIS action that runs it: its `.CARISMA` is the verb's priority. Null: not known. */
  action: string | null
  /**
   * While its action runs, the stack shows only it (`+0x38` = 0 in the game's table): camouflage,
   * the diving suit, the decoy, the bombs, the trap, the raft. Its action is the bicho's current
   * one until it ends, and the taps on the map go to it.
   */
  exclusive: boolean
  /**
   * Its action says every frame whether it can run (`+0x44` of its record: the interface asks the
   * action's method 17, FUN_005def30): the diving suit only where it can dive. `VerbSlot.allowed`.
   */
  live: boolean
}

/** The verbs with `+0x38` = 0 in the game's table (FUN_006d36f0). */
const EXCLUSIVE: ReadonlySet<string> = new Set([
  'BALSA',
  'TRAJEBUZO',
  'BOMBATIEMPO',
  'CARTUCHO',
  'ACTIVADOR',
  'SEGNUELO',
  'CAMUFLARSE',
  'CEPO',
])
/** The verbs with `+0x44` = 1 in the game's table. */
const LIVE: ReadonlySet<string> = new Set([
  'TRAJEBUZO',
  'BOMBATIEMPO',
  'CARTUCHO',
  'ACTIVADOR',
  'UNIFORME',
  'CEPO',
])

const NONE: VerbResource = { kind: 'none' }
const ammo = (weapon: Weapon): VerbResource => ({ kind: 'ammo', weapon })
const objects = (macro: string): VerbResource => ({ kind: 'objects', macro })
const verb = (
  id: VerbId,
  gameId: number,
  rank: number,
  use: VerbUse,
  action: string | null,
  resource: VerbResource = NONE,
  slotGroup: SlotGroup | null = null,
): VerbDef => ({
  id,
  gameId,
  rank,
  use,
  resource,
  slotGroup,
  action,
  exclusive: EXCLUSIVE.has(id),
  live: LIVE.has(id),
})

/**
 * The catalog, in the order of the stack (OURS). The ranks keep the three every commando has at
 * the bottom (posture, pistol, hand), so they do not move from one commando to another.
 */
export const VERBS: readonly VerbDef[] = [
  // OURS, not in the game's table (id −1): getting out of the raft, what the game does when
  // the commando's photo is touched in the raft's container (auUsarVehiculo,
  // docs/motor/vehiculos.md). At the bottom of the stack, under the posture's place.
  verb('BARCA', -1, 0, 'immediate', 'auUsarVehiculo'),
  // OURS too (id −2): the same, out of the truck.
  verb('CAMION', -2, 0, 'immediate', 'auUsarVehiculo'),
  // OURS too (id −3): the same, out of a house (docs/motor/casas.md).
  verb('CASA', -3, 0, 'immediate', 'auUsarVehiculo'),
  // OURS too (id −4): the same, away from the machine-gun nest (docs/motor/nido.md).
  verb('NIDO', -4, 0, 'immediate', 'auUsarVehiculo'),
  verb('AGACHARSE', 70, 1, 'immediate', 'auAgacharse', NONE, 'posture'),
  verb('LEVANTARSE', 71, 1, 'immediate', 'auAgacharse', NONE, 'posture'),
  // Held (ClassAUDisparar starts when touched, and the taps on the map go to it while it runs).
  verb('PISTOLA', 1, 2, 'held', 'auDisparar', ammo('PISTOLA')),
  verb('MANO', 15, 3, 'target', 'auCoger'),
  verb('CUCHILLO', 7, 4, 'target', 'auAcuchillar'),
  verb('JERINGUILLALETAL', 35, 4, 'target', 'auJeringar'),
  // Held, as the pistol: the same ClassAUDisparar, with the rifle (`+0x30` = 2).
  verb('MIRILLA', 12, 5, 'held', 'auDisparar', ammo('MIRILLA')),
  verb('ARPON', 72, 5, 'target', 'auDisparar', ammo('ARPON')),
  // Held, as the pistol: the same ClassAUDisparar, with the submachine gun (`+0x30` = 3).
  verb('METRALLETA', 32, 5, 'held', 'auDisparar', ammo('METRALLETA')),
  verb('GRANADA', 6, 5, 'target', 'auDisparar', ammo('GRANADA')),
  // Immediate, as in the game (`+0x74` = 1): AuManejaSegnuelo puts it in front, wherever a tap is.
  verb('SEGNUELO', 37, 6, 'immediate', 'auManejaSegnuelo', objects('SEGNUELO')),
  // Immediate (OURS on a touch screen): ClassAUManejaItem puts it in front, wherever a tap is.
  verb('BALSA', 3, 6, 'immediate', 'auManejaBalsa'),
  // Immediate, as in the game (`+0x74` = 1): AuManejaBomba puts it in front, wherever a tap is.
  verb('BOMBATIEMPO', 73, 6, 'immediate', 'auManejaBomba', objects('BOMBARET')),
  verb('CARTUCHO', 4, 6, 'drop', 'auManejaBomba', objects('BOMBAACT')),
  verb('BOTIQUIN', 69, 6, 'target', 'AuBotiquin', { kind: 'doses' }),
  verb('UNIFORME', 30, 6, 'immediate', 'auDisfraz'),
  verb('ACTSENUELOOFF', 38, 7, 'immediate', 'auManejaSegnuelo', NONE, 'decoy'),
  verb('ACTSENUELOON', 39, 7, 'immediate', 'auManejaSegnuelo', NONE, 'decoy'),
  verb('ACTIVADOR', 13, 7, 'immediate', 'auManejaBomba'),
  // Immediate, as in the game (`+0x74` = 1): AuManejaCepo puts it in front, wherever a tap is.
  verb('CEPO', 5, 7, 'immediate', 'AuManejacepo', objects('CEPO')),
  verb('CAMUFLARSE', 33, 7, 'immediate', 'AuCamuflarse'),
  verb('TRAJEBUZO', 14, 7, 'immediate', 'AuBucear'),
  verb('INSIGNIA', 36, 7, 'target', 'auInsignia', { kind: 'uses' }),
  verb('ALICATE', 34, 7, 'target', 'auAlicate'),
  verb('PIOLET', 8, 7, 'immediate', null),
]

const BY_ID = new Map(VERBS.map((v, i) => [v.id, { def: v, index: i }]))

export function verbDef(id: VerbId): VerbDef {
  return BY_ID.get(id)!.def
}

export function isVerbId(id: string): id is VerbId {
  return BY_ID.has(id as VerbId)
}

export interface WeaponDef {
  /** Index in the table (`+0x7c` gives its verb's id). */
  index: number
  /** `+0x74`: ammunition when the MIS gives none. */
  defaultAmmo: number
  /** `+0x78`: what a shot spends, and the counter's divisor. */
  perShot: number
  /** Its verb in the catalog (the crossbow's, 28, is not in it). */
  verb: VerbId | null
  /** False: its shots spend nothing (the pistol's types 1 and 2, the harpoon's 7 and 8). */
  spends: boolean
}

/** The game's table of weapons (0x7501e0) and FUN_004273e0's rule for what spends. */
export const WEAPONS: Readonly<Record<Weapon, WeaponDef>> = {
  PISTOLA: { index: 1, defaultAmmo: 1, perShot: 1, verb: 'PISTOLA', spends: false },
  MIRILLA: { index: 2, defaultAmmo: 0, perShot: 1, verb: 'MIRILLA', spends: true },
  METRALLETA: { index: 3, defaultAmmo: 0, perShot: 5, verb: 'METRALLETA', spends: true },
  BALLESTA: { index: 4, defaultAmmo: 0, perShot: 1, verb: null, spends: true },
  GRANADA: { index: 5, defaultAmmo: 0, perShot: 1, verb: 'GRANADA', spends: true },
  ARPON: { index: 6, defaultAmmo: 1, perShot: 1, verb: 'ARPON', spends: false },
}
const WEAPON_NAMES = Object.keys(WEAPONS) as Weapon[]

/** ClassAUBotiquin's doses when `USOS` does not say (`0x421f09`). */
export const KIT_DOSES = 6
/** What a dose gives (FUN_004215f0, `0x22`). */
export const DOSE_ENERGY = 34

/** What the mission gives a commando for its verbs (formats/interface.ts, `CommandoLoadout`). */
export interface KitInput {
  /** Its subinterface's `.ITEMS`: `IT_…` tokens, and whether each starts available. */
  items: readonly { token: string; available: boolean }[]
  /** Its actions and their `.CARISMA`. */
  actions?: readonly { name: string; charisma: number }[]
  /** `auDisparar .ARMAS`. */
  weapons?: readonly string[]
  /** `auDisparar`'s ammunition keys, by weapon. */
  ammo?: Readonly<Record<string, number>>
  /** `auInsignia .USOS`. */
  uses?: number | null
  /** Its `.ELEMENTOS`. */
  carried?: readonly { token: string; macro: string | null }[]
  /** The objects its `auManeja*` actions handle (`.OBJETOS`, `.TOKENCEPO`), by token. */
  handles?: readonly string[]
  /** The bombs of its `auManejaBomba` with `.ACTIVABLE SI` (charges), by token. */
  activable?: readonly string[]
  /** `AuManejacepo .TOKENCEPO`: the start of its trap's name. */
  trap?: string | null
  /** Its ClassAUManejaItem (`auManejaBalsa`): `.OTOK`, `.ITTOK`, `.BICHOSOLTAR`. */
  item?: { object: string; verb: string; release: string } | null
  /** `auEscalar .ESCALAMUROS SI`: it climbs walls. */
  climbsWalls?: boolean
}

/** One verb of a commando: whether it shows, and the slot it shares. */
export interface VerbSlot {
  id: VerbId
  available: boolean
  /**
   * What its action says now, for a `live` verb (method 17, which the interface asks every frame):
   * the world keeps it. True for the others, and for the live ones it does not model yet.
   */
  allowed: boolean
  slotGroup: SlotGroup | null
}

/** A commando's verbs and what they spend. */
export interface Kit {
  /** In the catalog's order. */
  verbs: VerbSlot[]
  /** The weapons it can fire (`+0x98[i]`). */
  weapons: Weapon[]
  /** Ammunition by weapon (`+0x48[i]`), whether enabled or not. */
  ammo: Record<Weapon, number>
  /** The first-aid kit's doses (`+0x178`). */
  doses: number
  uses: number | null
  carried: { token: string; macro: string | null }[]
  /** The `.CARISMA` of each of its actions, by name in upper case. */
  charisma: Record<string, number>
  /**
   * The verb whose action is under way (the subinterface's `+0xdbc`, state 4): set when the action
   * starts (FUN_005de2b0), cleared once it says it is over (method 11, FUN_005e14b0). The world
   * keeps it. Null: none.
   */
  running: VerbId | null
  /**
   * AuEscalar under way, from the tap on the wall to the end of the climb. FUN_005de580 puts the
   * interface in its state 4 with IT_PIOLET as the verb under way, which the commando need not
   * have (the green beret has no ice axe in these missions); OURS, decided: the stack does not
   * change, and the ice axe's mark on the map says it climbs (the engine's tapMarks.ts). The world
   * keeps it.
   */
  climbing: boolean
  /**
   * The vehicle it sits in or the house it is in, as the stack shows it (`KitAboard`); null: on
   * foot. The world keeps it.
   */
  aboard: KitAboard | null
}

/**
 * A commando in a habitáculo, a vehicle or a house: the verb that gets it out (ours, with its
 * vehicle's or house's picture), and the
 * only others that show (the game's `+0x90` of its table, BPERMITIDOENVEHICULOS, read by
 * FUN_005dcf70: the rifle with the sight and the diving suit, and auUsarVehiculo's method 17,
 * FUN_00434c70, says whether this vehicle lets them).
 */
export interface KitAboard {
  /** The vehicle or the house, by id: several commandos share the verb only in the same one. */
  element: string
  exit: VerbId
  allowed: readonly VerbId[]
}

/**
 * A commando's kit at the start, as the game sets it up: the verbs of its `.ITEMS` with their
 * `.DISPONIBLE`, and the posture, which every commando has (agacharse available, levantarse not);
 * the ammunition of `+0x74`, overwritten by the `MUN*` keys; 6 doses. Unknown `IT_…` are left out.
 */
export function createKit(input: KitInput): Kit {
  const listed = new Map<VerbId, boolean>()
  for (const item of input.items) {
    const id = item.token.toUpperCase().replace(/^IT_/, '')
    if (isVerbId(id) && !listed.has(id)) listed.set(id, item.available)
  }
  if (!listed.has('AGACHARSE')) listed.set('AGACHARSE', true)
  if (!listed.has('LEVANTARSE')) listed.set('LEVANTARSE', false)
  const ammo = {} as Record<Weapon, number>
  for (const w of WEAPON_NAMES) ammo[w] = input.ammo?.[w] ?? WEAPONS[w].defaultAmmo
  const charisma: Record<string, number> = {}
  for (const a of input.actions ?? []) charisma[a.name.toUpperCase()] ??= a.charisma
  return {
    verbs: VERBS.filter((v) => listed.has(v.id)).map((v) => ({
      id: v.id,
      available: listed.get(v.id)!,
      allowed: true,
      slotGroup: v.slotGroup,
    })),
    weapons: WEAPON_NAMES.filter((w) => input.weapons?.some((x) => x.toUpperCase() === w)),
    ammo,
    doses: KIT_DOSES,
    uses: input.uses ?? null,
    carried: (input.carried ?? []).map((c) => ({ ...c })),
    charisma,
    running: null,
    climbing: false,
    aboard: null,
  }
}

/** The verb's slot in the kit, or undefined if the commando does not have it. */
export function slotOf(kit: Kit, id: VerbId): VerbSlot | undefined {
  return kit.verbs.find((v) => v.id === id)
}

/** FUN_005e0270 and its opposite: a verb hidden or shown again. Nothing if it does not have it. */
export function setAvailable(kit: Kit, id: VerbId, available: boolean): void {
  const slot = slotOf(kit, id)
  if (slot) slot.available = available
}

/** What a live verb's action says now (method 17). Nothing if it does not have it. */
export function setAllowed(kit: Kit, id: VerbId, allowed: boolean): void {
  const slot = slotOf(kit, id)
  if (slot) slot.allowed = allowed
}

/** The posture's slot after a change: agacharse while standing, levantarse while crouched. */
export function setPosture(kit: Kit, crouched: boolean): void {
  setAvailable(kit, 'AGACHARSE', !crouched)
  setAvailable(kit, 'LEVANTARSE', crouched)
}

/**
 * The verb's counter: ammunition over the shot (FUN_004264b0, whole), doses, objects, uses. Null
 * when there is no number to show: no resource, or one that never runs out (the pistol, the harpoon).
 */
export function verbCount(kit: Kit, id: VerbId): number | null {
  const r = verbDef(id).resource
  switch (r.kind) {
    case 'ammo': {
      const w = WEAPONS[r.weapon]
      return w.spends ? Math.trunc(kit.ammo[r.weapon] / w.perShot) : null
    }
    case 'doses':
      return kit.doses
    case 'objects':
      return kit.carried.filter((c) => c.macro?.toUpperCase() === r.macro).length
    case 'uses':
      return kit.uses
    case 'none':
      return null
  }
}

/**
 * Whether the verb shows: available and, unless it spends ammunition, with its counter, if it has
 * one, above 0. A weapon's verb shows while it is available (FUN_005def30 only asks that): the
 * submachine gun's with 4 rounds left shows 0 and still fires its last burst.
 */
export function verbVisible(kit: Kit, id: VerbId): boolean {
  if (kit.aboard) {
    if (id === kit.aboard.exit) return true
    if (!kit.aboard.allowed.includes(id)) return false
  }
  const slot = slotOf(kit, id)
  if (!slot?.available) return false
  if (verbDef(id).resource.kind === 'ammo') return true
  const count = verbCount(kit, id)
  return count === null || count > 0
}

/**
 * Whether the verb is in the stack now, as FUN_005def30 draws it: visible, allowed by its action,
 * and, while an exclusive verb runs, only that one.
 */
export function verbShown(kit: Kit, id: VerbId): boolean {
  if (!verbVisible(kit, id)) return false
  if (id !== kit.aboard?.exit && !slotOf(kit, id)!.allowed) return false
  const running = kit.running
  return running === null || !verbDef(running).exclusive || running === id
}

/** The priority of the verb's action: its `.CARISMA` in the MIS, or `fallback`. */
export function verbPriority(kit: Kit, id: VerbId, fallback: number): number {
  const action = verbDef(id).action
  return action === null ? fallback : (kit.charisma[action.toUpperCase()] ?? fallback)
}

/**
 * FUN_004273e0: `shots` shots of the weapon. The pistol and the harpoon spend nothing; the others
 * take `perShot` each. At 0 the verb is hidden (FUN_0055ef40 → FUN_005e0270).
 */
export function spend(kit: Kit, weapon: Weapon, shots = 1): void {
  const w = WEAPONS[weapon]
  if (!w.spends) return
  kit.ammo[weapon] = Math.max(0, kit.ammo[weapon] - w.perShot * shots)
  if (kit.ammo[weapon] <= 0 && w.verb) setAvailable(kit, w.verb, false)
}

/**
 * The submachine gun's burst spends round by round (FUN_00427bd0, state 5): `rounds` taken from
 * the weapon's ammunition, not `perShot` each; below 1 its verb is not available (FUN_0055ef40).
 */
export function spendRounds(kit: Kit, weapon: Weapon, rounds: number): void {
  kit.ammo[weapon] = Math.max(0, kit.ammo[weapon] - rounds)
  const verb = WEAPONS[weapon].verb
  if (kit.ammo[weapon] < 1 && verb) setAvailable(kit, verb, false)
}

/**
 * MSGA_RECARGA_ARMA (FUN_00427800): more ammunition for a weapon it can fire, and its verb back.
 * Returns whether it took it.
 */
export function refill(kit: Kit, weapon: Weapon, amount: number): boolean {
  if (!kit.weapons.includes(weapon)) return false
  kit.ammo[weapon] += amount
  const verb = WEAPONS[weapon].verb
  if (kit.ammo[weapon] > 0 && verb) setAvailable(kit, verb, true)
  return true
}

/**
 * MSGA_RECOGE_ARMA (FUN_00427800): a weapon it could not fire, enabled with this ammunition, and
 * its verb shown. Returns whether it took it (not if it already had it).
 */
export function pickWeapon(kit: Kit, weapon: Weapon, amount: number): boolean {
  if (kit.weapons.includes(weapon)) return false
  kit.weapons.push(weapon)
  kit.ammo[weapon] = amount
  const verb = WEAPONS[weapon].verb
  if (amount > 0 && verb) setAvailable(kit, verb, true)
  return true
}

/**
 * One dose of the first-aid kit on someone's energy (FUN_004215f0): with the energy below its most,
 * +34 without going over it, and a dose spent; with it full, nothing at all. With no doses left the
 * verb is hidden. Returns whether it spent one.
 */
export function applyDose(kit: Kit, energy: { current: number; max: number }): boolean {
  if (kit.doses <= 0 || energy.current >= energy.max) return false
  energy.current = Math.min(energy.max, energy.current + DOSE_ENERGY)
  kit.doses--
  if (kit.doses === 0) setAvailable(kit, 'BOTIQUIN', false)
  return true
}

/** One slot of the stack. */
export interface StackEntry {
  /** The verb a touch runs: in a shared slot, the one showing. */
  id: VerbId
  /** The counter, or null for none. */
  count: number | null
  use: VerbUse
}

/** The verbs that make sense for several commandos at once: what the game's multiple interface has. */
export const GROUP_VERBS: readonly VerbId[] = ['PISTOLA', 'MANO']

/**
 * The stack for the selected commandos' kits (the last one is the primary), from the bottom up.
 * One: its shown verbs (`verbShown`) by rank, a shared slot showing its first one. Several: the
 * posture of the last one, and the GROUP_VERBS that every one of them shows. In a vehicle, its
 * verb to get out first, also for several if they all sit in the same one (OURS).
 */
export function verbStack(kits: readonly Kit[]): StackEntry[] {
  const primary = kits[kits.length - 1]
  if (!primary) return []
  const groups = new Set<SlotGroup>()
  const out: StackEntry[] = []
  const aboard = primary.aboard
  if (
    aboard &&
    kits.every((k) => k.aboard?.element === aboard.element && k.aboard.exit === aboard.exit)
  )
    out.push({ id: aboard.exit, count: null, use: verbDef(aboard.exit).use })
  const ordered = [...primary.verbs].sort((a, b) => {
    const da = BY_ID.get(a.id)!
    const db = BY_ID.get(b.id)!
    return da.def.rank - db.def.rank || da.index - db.index
  })
  for (const slot of ordered) {
    if (!verbShown(primary, slot.id)) continue
    if (slot.slotGroup) {
      if (groups.has(slot.slotGroup)) continue
      groups.add(slot.slotGroup)
    }
    if (kits.length > 1 && slot.slotGroup !== 'posture') {
      if (!GROUP_VERBS.includes(slot.id)) continue
      if (!kits.every((k) => verbShown(k, slot.id))) continue
    }
    out.push({ id: slot.id, count: verbCount(primary, slot.id), use: verbDef(slot.id).use })
  }
  return out
}

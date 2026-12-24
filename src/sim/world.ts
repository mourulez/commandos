// State of the simulated world and its rules, one tick at a time. Deterministic: no clock, no
// shared randomness (each character has its own seeded generator, as in the game), no DOM.
// Orders are queued and applied at the start of the next tick.

import { type AlarmInit, createSiren, NO_ALARM, type Siren, stepSiren } from './alarm'
import { isCalm } from './brain'
import { climbableEdges, type WallFace } from './climb'
import type { Debris } from './debris'
import {
  createDestructible,
  type Destructible,
  type DestructibleInit,
  RUIN,
  type TileSwap,
} from './destructible'
import type { MissionNotice, MissionState } from './mission'
import type { EventConsumer, MissionEvent } from './missionEvents'
import { type FootprintGround, footprintSeed } from './footprints'
import { DEEP_WATER, locate, type NavMesh } from './nav/navMesh'
import { type Obstacle, ObstacleField } from './nav/obstacles'
import { ageNoises, type Noise, type OneShotNoise } from './noise'
import { createObject, type ObjectInit, stepObject, type WorldObject } from './objects'
import { type Shake, stepShake } from './shake'
import type { SightResult, SightTarget } from './sight'
import { SoldierBrains } from './soldiers'
import type { PlayedSound } from './sound'
import type { TrailPrint } from './trail'
import type { VerbTarget } from './verbAction'
import type { Place, WalkHost } from './walkOrder'
import { createWater, stepWater, type WaterParams, type WaterState } from './water'
import type { Said } from './world/actions'
import { bindActions, createUnit } from './world/createUnit'
import { followIn, freeByOrder, setCustody, stepCustody } from './world/custody'
import { WorldDoors } from './world/doors'
import { emitEvent } from './world/events'
import { meshOf } from './world/ground'
import { type HouseInit, houseStands } from './world/houses'
import { type BloodPool, stepDeath } from './world/impacts/death'
import { flyDebris } from './world/impacts/debris'
import { type Dust, stepDusts, touchDusts } from './world/impacts/dust'
import { blowUp, type Crater } from './world/impacts/explosions'
import { expireFlashes, type Flash } from './world/impacts/flashes'
import { type Impact, impact } from './world/impacts/impact'
import { burnOnContact, stepRuin, stepWreckOf } from './world/impacts/ruins'
import type { ShotReport } from './world/impacts/shots'
import type { Sim, WorldState } from './world/internals'
import { leaveFootprints, leaveTrails, makeWake, stepWakes } from './world/marks'
import { createMission, missingGoals, type MissionInit, stepWorldMission } from './world/mission'
import { apply, type Command } from './world/orders'
import { loadPhysics } from './world/physicsList'
import { placeObject } from './world/placing'
import { stepSensors } from './world/sensors'
import { atGun } from './world/soldiers/nests'
import { stepEars } from './world/soldiers/ears'
import { replaceCorporals } from './world/soldiers/patrols'
import { walkHost } from './world/soldiers/walkHost'
import { see, sightReport, sightTargets, turnHeads } from './world/soldiers/seeing'
import { dumpWorld, restoreWorld, type WorldSave } from './world/save/world'
import type { Unit, UnitInit } from './world/unit'
import { board, followCraft } from './world/vehicles/boarding'
import { driveCrafts } from './world/vehicles/driving'
import {
  arrivedAt,
  inside,
  linkEnter,
  linkEntry,
  linkLeave,
  linkStop,
} from './world/vehicles/links'
import { climbing, wallAt } from './world/verbs/climbing'
import { firing, weaponBlocked, weaponReady } from './world/verbs/guns'
import { askActions, cancelVerb, settle, takeOver } from './world/verbs/running'
import { canUse, usingElement } from './world/verbs/use'
import { touchOthers } from './world/walking/contacts'
import { baseSpeed, type MoveMode, moveMode } from './world/walking/motor'
import { PHYSICS_SEED, reseedPhysics } from './world/walking/physics'
import { destinationZ } from './world/walking/route'
import { closePhysics, update } from './world/walking/walkers'

// What the engine and the rest of the simulation take from here, wherever it lives.
export type { Said } from './world/actions'
export { HOUSE_DOOR, HOUSE_SEATS, HOUSE_TYPE, type HouseInit } from './world/houses'
export { BLOOD, type BloodPool, type DeathPhase, type DeathState } from './world/impacts/death'
export type { Dust } from './world/impacts/dust'
export type { Crater } from './world/impacts/explosions'
export type { Flash } from './world/impacts/flashes'
export { type Impact, KNIFE_IMPACT } from './world/impacts/impact'
export type { ShotReport } from './world/impacts/shots'
export type { MissionInit } from './world/mission'
export type { Command } from './world/orders'
export { SEQ } from './world/poses'
export { SAVE_VERSION, SaveError, type WorldSave } from './world/save/world'
export { TURRET_FLASH } from './world/soldiers/patrolBoat'
export {
  type Behaviour,
  type BehaviourMemory,
  type Energy,
  seeThrough,
  type Unit,
  type UnitInit,
} from './world/unit'
export type { Aboard } from './world/vehicles/boarding'
export { CRAFT_ARRIVAL } from './world/vehicles/driving'
export { LINK_REACH } from './world/vehicles/links'
export { BARREL, type BarrelCarry } from './world/verbs/barrel'
export type { BombEntry, BombHandler } from './world/verbs/bomb'
export type { ClimbAction } from './world/verbs/climbing'
export type { DecoyHandler } from './world/verbs/decoy'
export { GRAPPLE, type GrappleCarry } from './world/verbs/grapple'
export { aimableObject, aimableUnit } from './world/verbs/aimable'
export { GUN_STATE, type GunDef, GUNS, type GunVerb, isGunVerb, PISTOL } from './world/verbs/guns'
export type { ItemHandler } from './world/verbs/item'
export { KNIFE } from './world/verbs/knife'
export { MEDKIT } from './world/verbs/medkit'
export type { TrapHandler } from './world/verbs/trap'
export type { FollowerMemory, MoveMode } from './world/walking/motor'

export interface WorldOptions {
  /** Snow marks: where they go. Without it nobody leaves any. */
  footprints?: FootprintGround
  /** Solid obstacles off the SEC (CHOQxxxx.VOL): steps bounce off them, the follower gets round. */
  obstacles?: readonly Obstacle[]
  /** The mission's animated sea (`.WATER`). Without it there is none. */
  water?: WaterParams | null
  /** The objects the commandos carry, drop and pick up (the decoys). */
  objects?: readonly ObjectInit[]
  /**
   * World → map pixels (FUN_0051f4e0), for the wakes' emitters. Without it no wake comes out.
   */
  project?: (x: number, y: number, z: number) => readonly [number, number]
  /** What the soldiers' brains share (the smoking clock's waits and smokers). A new one if not. */
  brains?: SoldierBrains
  /** The houses a patrol may go into. */
  houses?: readonly HouseInit[]
  /** The houses and the trees an explosion destroys. */
  destructibles?: readonly DestructibleInit[]
  /** The sequences of each ANM a house's debris may use, in the ANM's order (FUN_00483bd0). */
  debrisSequences?: Readonly<Record<string, readonly string[]>>
  /**
   * The map's `.SNOW` (`.GESTORMAPDRAW`, `[mundo+0x1448]+0x20`): its dust's sparks on snow are
   * white, on sand sand-coloured. Default true, as the game's (FUN_0057c6a0) with no
   * `.GESTORMAPDRAW`: neither MAPA0000 nor MAPA0001 gives one.
   */
  snow?: boolean
  /**
   * Who takes the mission's events (`emitEvent`), in order. It is configuration, not state: whoever
   * makes the world again from a saved one gives them again.
   */
  eventConsumers?: readonly EventConsumer[]
  /**
   * What the mission asks for (`world/mission.ts`). Without it, or with a name in it that is nothing
   * in the world (`World.missingGoals`), nothing is won or lost.
   */
  mission?: MissionInit
  /** The alarm's sensors and who their codes are for (alarm.ts). None without it. */
  alarm?: AlarmInit
}

/**
 * The world: its units and objects, the orders they take and the tick that moves them. Its rules
 * are in the modules of src/sim/world/, functions that take it as their first parameter; here are
 * its state, its public face and the order of the tick.
 */
class WorldCore extends WorldDoors implements WorldState {
  protected get self(): Sim {
    return this
  }

  readonly units: Unit[]
  /** The objects: carried by a commando or on the map. */
  readonly objects: WorldObject[]
  readonly footprints: FootprintGround | null
  /** The CHOQ obstacles. */
  readonly obstacles: ObstacleField | null
  /** The sea's ripple clock, or null if the mission has no `.WATER`. */
  readonly water: WaterState | null
  /** Ticks run so far. */
  tick = 0
  /** The holes the explosions have left, in order. */
  readonly craters: Crater[] = []
  /** The pools of blood under the bodies, in order. */
  readonly bloodPools: BloodPool[] = []
  /**
   * The houses and trees an explosion destroys (ClassAcExplotaCasa, ClassAcExplotaEstatico), and
   * the other parts of the houses that pass their impacts on (AcTransmiteImpacto).
   */
  readonly destructibles: Destructible[]
  /** The tiles the ruins have swapped (`.CAMBIATILES`), in order: the engine redraws them. */
  readonly tileSwaps: TileSwap[] = []
  /** The effects of the shots still playing (`Flash`), in order. */
  readonly flashes: Flash[] = []
  /** The pieces the explosions have thrown (`Debris`), in order: the gone ones leave. */
  readonly debris: Debris[] = []
  /** The dust of the shots that missed (`Dust`), in order: the gone ones leave. */
  readonly dusts: Dust[] = []
  /** The screen's shake (the world's `+0x144`), or null before a bomb sets it off. */
  shake: Shake | null = null
  /** The last shot, fired or refused; null before the first. */
  lastShot: ShotReport | null = null
  /**
   * The noises made once that can still be heard (noise.ts), this tick's and the last one's.
   */
  readonly noises: OneShotNoise[] = []
  /** The noises that last until whoever makes them stops (noise.ts). */
  readonly lastingNoises: Noise[] = []
  /**
   * The mission's events of the last tick, in order: the next one empties it. They have already
   * been handed out (`emitEvent`); this is for whoever looks once the tick is over.
   */
  readonly events: MissionEvent[] = []
  /** What the mission asks for and how it goes (mission.ts), or null without one. */
  readonly mission: MissionState | null
  /** The mission's siren (alarm.ts): while it sounds, its indicator is lit. */
  readonly siren: Siren = createSiren()
  /** The logical footprints the commandos have left (AcDejarRastro), oldest first. */
  readonly trail: TrailPrint[] = []
  /** What the soldiers' brains share. */
  readonly brains: SoldierBrains
  // The state only src/sim/world/ sees (`WorldState`, where each one is explained).
  readonly houses: readonly HouseInit[]
  readonly fallenHouses = new Set<string>()
  queue: Command[] = []
  diveMesh: NavMesh | null = null
  said: Said[] = []
  sounds: PlayedSound[] = []
  readonly moves = new Map<string, readonly [number, number]>()
  dustSeed = footprintSeed('DISPFALL')
  dustMade = 0
  readonly snow: boolean
  debrisSeed = footprintSeed('PSTExpl')
  physicsSeed = PHYSICS_SEED
  physicsOrder: (string | null)[] = []
  debrisThrown = 0
  sparksMade = 0
  readonly debrisSequences: Readonly<Record<string, readonly string[]>>
  readonly noObstacles = new ObstacleField([])
  particlesMade = 0
  readonly project: WorldOptions['project'] | null
  readonly climbable: ReadonlySet<string>
  faces: WallFace[] | null = null
  readonly eventConsumers: readonly EventConsumer[]
  readonly alarm: AlarmInit
  readonly spentSensors = new Set<string>()

  constructor(
    readonly mesh: NavMesh,
    inits: readonly UnitInit[],
    options: WorldOptions = {},
  ) {
    super()
    // The follower remembers obstacles by id: `choq:<index>`, also for ones built without it.
    const obstacles = options.obstacles?.map((o, i) => ({ ...o, id: o.id ?? `choq:${i}` }))
    this.project = options.project ?? null
    this.snow = options.snow ?? true
    this.eventConsumers = options.eventConsumers ?? []
    this.alarm = options.alarm ?? NO_ALARM
    this.climbable = climbableEdges(mesh)
    this.brains = options.brains ?? new SoldierBrains()
    this.obstacles = obstacles?.length ? new ObstacleField(obstacles) : null
    this.units = inits.map((init) => createUnit(this, init))
    this.objects = (options.objects ?? []).map(createObject)
    for (const o of this.objects) placeObject(this, o)
    // `.AUTOMATICO`: nobody gets into it (FUN_005155d0 leaves its use mask without 0x10).
    for (const o of this.objects) if (o.nest && o.craft) o.craft.blocked = o.nest.automatic
    ;(options.objects ?? []).forEach((init, i) => {
      if (init.wake) this.objects[i]!.wake = makeWake(this, init.wake)
    })
    this.houses = options.houses ?? []
    this.destructibles = (options.destructibles ?? []).map((d) =>
      createDestructible(d, locate(mesh, d.x, d.y, d.z)),
    )
    this.debrisSequences = options.debrisSequences ?? {}
    // The pilots start in their vehicles.
    inits.forEach((init, i) => {
      const o = init.inside ? this.object(init.inside) : undefined
      if (o?.craft) board(this, this.units[i]!, o, o.craft)
    })
    loadPhysics(
      this,
      this.objects.map((_, i) => options.objects?.[i]?.unitsBefore ?? inits.length),
    )
    inits.forEach((init, i) => bindActions(this, this.units[i]!, init))
    for (const u of this.units) askActions(this, u)
    this.footprints = options.footprints ?? null
    this.water = options.water ? createWater(options.water) : null
    this.mission = options.mission ? createMission(this, options.mission) : null
  }

  unit(id: string): Unit | undefined {
    return this.units.find((u) => u.id === id)
  }

  object(id: string): WorldObject | undefined {
    return this.objects.find((o) => o.id === id)
  }

  /** The lines the commandos have to say since the last call, in order; it empties them. */
  takeSaid(): Said[] {
    const said = this.said
    this.said = []
    return said
  }

  /**
   * The sounds played once since the last call (the barrel's, the explosions', the traps'), in
   * order, and forgets them.
   */
  takeSounds(): PlayedSound[] {
    const sounds = this.sounds
    this.sounds = []
    return sounds
  }

  /** The names of these goals that are nothing here: with one, there is no mission. */
  missingGoals(goals: MissionInit['goals']): string[] {
    return missingGoals(this, goals)
  }

  /** The mission's ends and warnings since the last call, in order; it empties them. */
  takeNotices(): MissionNotice[] {
    return this.mission?.notices.splice(0) ?? []
  }

  /**
   * A plain tap on this object is an action of this commando, not a point to walk to
   * (`verbs/use.ts`).
   */
  canUse(unitId: string, objectId: string): boolean {
    return canUse(this, unitId, objectId)
  }

  /**
   * The wall a tap at map pixel (mx, my) finds for this commando to climb, or null
   * (`verbs/climbing.ts`).
   */
  wallAt(
    unitId: string,
    mx: number,
    my: number,
  ): { face: number; x: number; y: number; z: number } | null {
    return wallAt(this, unitId, mx, my)
  }

  /** Whether this commando is on a wall: a tap on the map is the climb's (`climbTurn`). */
  climbing(unitId: string): boolean {
    return climbing(this, unitId)
  }

  /** The element a commando is on its way to use, or null. */
  usingElement(unitId: string): string | null {
    return usingElement(this, unitId)
  }

  /** The graph the unit walks on: a diver's while it dives, the walkers' otherwise. */
  meshOf(u: Unit): NavMesh {
    return meshOf(this, u)
  }

  /** The height of the unit's destination, to draw it where it is. */
  destinationZ(u: Unit): number {
    return destinationZ(this, u)
  }

  /** Queues an order for the next tick. */
  command(command: Command): void {
    this.queue.push(command)
  }

  /** What the patrols' way of walking asks of it (walkOrder.ts). */
  walkHost(): WalkHost {
    return walkHost(this)
  }

  /** An order from a behaviour, during the tick: it takes effect at once. */
  order(command: Command): void {
    apply(this, command)
  }

  /** Sends an event to the mission, during the tick: it is handed out at once. */
  emitEvent(event: MissionEvent): void {
    emitEvent(this, event)
  }

  /**
   * Advances one tick. The order of these calls is part of the behaviour: what each one leaves,
   * the next ones find.
   */
  step(): void {
    this.startTick()
    // The first of the actions (FUN_005977f0): it sees what the last tick left.
    stepWorldMission(this)
    stepSiren(this.siren)
    expireFlashes(this)
    const queue = this.queue
    this.queue = []
    for (const command of queue) {
      freeByOrder(this, command)
      apply(this, command)
    }
    // ClassAcMuerte's tick: whoever was hit to death falls, the hurt get over it.
    for (const u of this.units) stepDeath(this, u)
    // The bicho's tick (FUN_0055c0a0) lowers its alert by 1.
    for (const u of this.units) if (u.alert > 0) u.alert--
    // The dead do nothing of their own; a brain out of its calm has paused its patrol
    // (MSGA_PATRULLA_PAUSE).
    // The boat's acclancha pauses its patrol while it attacks (MSGA_PATRULLA_PAUSE).
    for (const u of this.units)
      if (!u.death && !u.gone && (!u.brain || isCalm(u.brain)) && !u.crew?.paused)
        u.behaviour?.tick(u, this)
    for (const u of this.units) stepCustody(this, u)
    turnHeads(this)
    // The physics moves each character without looking at the others (FUN_00440430 with every
    // phase but 0x10), then checks the characters against each other where they ended up.
    reseedPhysics(this)
    const walkers: Unit[] = []
    for (const u of this.units) {
      if (update(this, u)) walkers.push(u)
      settle(this, u)
    }
    // The vehicles the commandos get into move with the characters (OURS: after them, so that
    // their pilots' orders of this tick reach them), and their passengers go with them.
    driveCrafts(this)
    for (const u of this.units) if (u.aboard) followCraft(this, u, u.aboard)
    touchOthers(this, walkers)
    touchDusts(this)
    closePhysics(this, walkers)
    burnOnContact(this)
    this.stepObjects()
    stepDusts(this)
    leaveFootprints(this)
    // The shake counts its ticks (FUN_0059bad0 → FUN_0062e520).
    if (this.shake?.on) stepShake(this.shake)
    leaveTrails(this)
    stepWakes(this)
    // Then the water (FUN_0059bad0 calls it right after the marks' manager).
    if (this.water) stepWater(this.water)
    see(this)
    // Who hears what (hearing.ts).
    stepEars(this)
    stepSensors(this)
    // The end of the actions (FUN_005977f0): after everyone has listened.
    ageNoises(this.noises)
    replaceCorporals(this)
    this.tick++
  }

  /**
   * Forgets the last tick's events, and keeps what each one moved in it (the burst follows it) and
   * where it is now.
   */
  private startTick(): void {
    this.events.length = 0
    this.moves.clear()
    for (const b of [...this.units, ...this.objects])
      if (b.x !== b.prevX || b.y !== b.prevY) this.moves.set(b.id, [b.x - b.prevX, b.y - b.prevY])
    for (const b of [...this.units, ...this.objects, ...this.debris]) {
      b.prevX = b.x
      b.prevY = b.y
      b.prevZ = b.z
    }
  }

  /**
   * The objects' tick, and what explodes and burns. The bombs and barrels that explode hit what is
   * around them once every object has had its tick, and the houses and trees being destroyed have
   * had theirs: what they reach explodes, or starts being destroyed, on the next one.
   */
  private stepObjects(): void {
    const exploded: WorldObject[] = []
    for (const o of this.objects) {
      const holder = o.holder === null ? null : (this.unit(o.holder) ?? null)
      const deep = this.mesh.sectors[o.sector]?.typeId === DEEP_WATER
      const event = stepObject(o, holder, deep)
      if (event === 'exploded') exploded.push(o)
    }
    // The pieces thrown in this tick fly from the next one (ASSUMED: their action is added to the
    // list after the ones that run now).
    const flying = this.debris.length
    const burning = this.destructibles.filter((d) => d.state === RUIN.burning)
    const wrecking = this.objects.filter((o) => o.wreck?.state === RUIN.burning)
    for (const o of exploded) blowUp(this, o)
    for (const d of burning) stepRuin(this, d)
    for (const o of wrecking) stepWreckOf(this, o)
    flyDebris(this, flying)
  }

  /**
   * All the simulation keeps, as plain JSON (`world/save/`, docs/motor/guardado.md). Between two
   * ticks: from there, the world restored goes on exactly as this one.
   */
  dump(): WorldSave {
    return dumpWorld(this)
  }

  /**
   * Puts back what `dump` gave, already parsed. In a world just created with the same mission: it
   * throws a `SaveError`, changing nothing, if the save is of another one, of another version of
   * the format, or damaged.
   */
  restore(save: unknown): void {
    restoreWorld(this, save)
  }

  /** The elements the vision can see, as it sees them (`soldiers/seeing.ts`). */
  sightTargets(): SightTarget[] {
    return sightTargets(this)
  }

  /** For the debug panel: whether the soldier sees each commando now, and if not why. */
  sightReport(id: string): { unit: string; result: SightResult | 'hidden' }[] {
    return sightReport(this, id)
  }

  /** How the unit moves now. */
  static mode(u: Unit): MoveMode {
    return moveMode(u)
  }

  /** World units per tick for the unit's posture and order, before the water factor. */
  static baseSpeed(u: Unit): number {
    return baseSpeed(u)
  }

  /** Whether the house is standing: its acCasa is there. */
  houseStands(id: string): boolean {
    return houseStands(this, id)
  }

  /**
   * MSGA_DETENIDO_SETMODE to a character: one of CUSTODY, and who it is of (`world/custody.ts`). A
   * patrol's corporal detains with it.
   */
  setCustody(id: string, mode: number, owner: string | null): void {
    const u = this.unit(id)
    if (u) setCustody(this, u, mode, owner)
  }

  follow(id: string, place: Place): void {
    const u = this.unit(id)
    if (u) followIn(this, u, place)
  }

  /** MSGA_IMPACTO on a character: it is hurt or dies (`impacts/impact.ts`). */
  impact(u: Unit, hit: Impact): void {
    return impact(this, u, hit)
  }

  /**
   * Whether the commando `id` could not shoot its weapon at `target` from where it is, and why;
   * null if it can, or has no weapon out (`verbs/guns.ts`).
   */
  weaponBlocked(id: string, target: VerbTarget): 'range' | 'line' | null {
    return weaponBlocked(this, id, target)
  }

  /** Whether a tap of the commando `id` on the map now would be a shot. */
  weaponReady(id: string): boolean {
    return weaponReady(this, id)
  }

  /** Whether the commando `id` is still on the shot it aimed. */
  firing(id: string): boolean {
    return firing(this, id)
  }

  /** See `WorldState.giveWay`. */
  giveWay(u: Unit): boolean {
    return cancelVerb(this, u) && takeOver(this, u)
  }

  /** Whether this commando sits at a machine-gun nest's gun: a tap on the map is a burst. */
  atGun(unitId: string): boolean {
    return atGun(this, unitId)
  }

  /** Whether the unit's motor has reported the point reached (`vehicles/links.ts`). */
  arrivedAt(u: Unit, x: number, y: number): boolean {
    return arrivedAt(this, u, x, y)
  }

  /** In a vehicle or a house (`bicho+0x138`), as acPatrulla asks. */
  inside(u: Unit): boolean {
    return inside(u)
  }

  /** acPatrulla's link to get into an element: where to go to get in, or null. */
  linkEntry(u: Unit, name: string): { point: [number, number]; house: boolean } | null {
    return linkEntry(this, u, name)
  }

  /** Getting into the element of a link once on its way. Returns whether it is in. */
  linkEnter(u: Unit, name: string, point: readonly [number, number]): boolean {
    return linkEnter(this, u, name, point)
  }

  /** acPatrulla's link out: the vehicle it is in stops, unless the point has `.CASA`. */
  linkStop(u: Unit, house: boolean): void {
    return linkStop(this, u, house)
  }

  /** Out of the vehicle or the house it is in. Returns whether it got out. */
  linkLeave(u: Unit): boolean {
    return linkLeave(this, u)
  }
}

/** The world as everybody but the modules of src/sim/world/ sees it: without their `WorldState`. */
export type World = Omit<WorldCore, keyof WorldState> & WorldDoors

export const World: {
  new (mesh: NavMesh, inits: readonly UnitInit[], options?: WorldOptions): World
  mode(u: Unit): MoveMode
  baseSpeed(u: Unit): number
} = WorldCore

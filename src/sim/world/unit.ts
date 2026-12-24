// What the simulation keeps of each character (`Unit`) and what it is made from (`UnitInit`).
// Each action's own state is a type of its module; here, only its field.

import type { SequenceInfo } from '../animation'
import { MotorArbiter, type MotorClaim } from '../arbiter'
import type { BrainParams, BrainState } from '../brain'
import type { Custody } from '../custody'
import type { FootprintWalker } from '../footprints'
import type { GotoMotor } from '../goRound'
import type { GunnerState } from '../gunner'
import type { Point } from '../nav/navMesh'
import type { Route } from '../nav/path'
import type { Noise } from '../noise'
import type { Masks } from '../objects'
import type { RouteMemory } from '../patrol'
import type { CrewState } from '../patrolBoat'
import type { Side, Sight } from '../sight'
import type { GunParams, GunState } from '../soldierGun'
import type { SmokerMemory } from '../soldiers'
import type { AttachedSound } from '../sound'
import type { CorporalMemory, PlaceMemory, Squad } from '../squad'
import type { TrailWalker } from '../trail'
import type { TurretParams, TurretState } from '../turret'
import type { VehicleParams, VehicleState } from '../vehicle'
import type { VerbAction } from '../verbAction'
import type { Kit, KitInput } from '../verbs'
import type { VisionParams, VisionState } from '../vision'
import type { WakeParams, WakeState } from '../wake'
import type { WalkerSim } from '../walker'
import type { LookoutState, WatchParams, WatchState } from '../watch'
import type { World } from '../world'
import type { DeathState } from './impacts/death'
import type { Aboard } from './vehicles/boarding'
import type { BarrelCarry } from './verbs/barrel'
import type { BombHandler } from './verbs/bomb'
import type { ClimbAction } from './verbs/climbing'
import type { DecoyHandler } from './verbs/decoy'
import type { GrappleCarry } from './verbs/grapple'
import type { ItemHandler } from './verbs/item'
import type { TrapHandler } from './verbs/trap'
import type { UseAction } from './verbs/use'
import type { FollowerMemory, MotorFailure } from './walking/motor'

/**
 * Whether the character is drawn half see-through: the parameter FUN_0055c370 gives its graphic
 * every tick (`bicho+0x21c` while camouflaged, 1), which the blitter turns into a 50 % blend with
 * what is behind from that row of the figure down (FUN_00636990 → FUN_0064a220), so the whole
 * figure. The water's value (the part of a figure under the surface) is not modelled.
 */
export const seeThrough = (u: Unit): boolean => u.camouflaged

export interface UnitInit {
  id: string
  /** ANM name: the graphic it is drawn with. */
  anim: string
  x: number
  y: number
  /** Degrees, 0 east, clockwise (`.ANGULO`). */
  angle: number
  sequences: Readonly<Record<string, SequenceInfo>>
  /** Collision cylinder (`.VOLCOLISION`); UNIT_RADIUS and UNIT_HEIGHT if not given. */
  radius?: number
  height?: number
  /** What drives it when nobody gives it orders (the game's actions). None: it stands. */
  behaviour?: Behaviour
  /**
   * Its simulator's priority (`sim+0xc`, the interface `sim+8` the route follower reads). A
   * pedestrian's is 1: SimPeaton's constructor passes 1 to the base one (FUN_00436310 →
   * FUN_00436130). Only a character above 1 is gone round (FUN_0048f250). Default 1.
   */
  priority?: number
  /**
   * The game's name (`bicho+0x14`): it seeds AcPisar's random numbers, and a commando's picks its
   * energy and running speed (COMMANDOS). The id if not given.
   */
  name?: string
  /** It carries AcPisar and leaves marks in the snow. Default true. */
  leavesFootprints?: boolean
  /** Its `.VISTA` organ (Vista01). None: it sees nothing (the allies, the objects). */
  vision?: VisionParams | null
  /** Its `AcVigilar`: sweeps the head of its vision. None: the head stays where it is. */
  watch?: WatchParams | null
  /** It has `acLVigilar` (the patrol boat): the head of its vision goes round. */
  lookout?: boolean
  /** A commando's verbs (the mission's interface and its loadout). None: it takes no verbs. */
  kit?: KitInput | null
  /**
   * A vehicle's motor (`.MOTOR`, `vehicleKind`): it drives with it instead of walking, on any
   * sector (the boat on deep water), and is drawn with its own sequence. None: it walks.
   */
  vehicle?: VehicleParams | null
  /** Its `AcPSTail`: the wake it leaves on deep water. None: no wake. */
  wake?: WakeParams | null
  /**
   * Its acMuerte, with its `.CARISMA`: it can die, and has energy (100 if it is not a commando).
   * None: it cannot die.
   */
  death?: { charisma: number } | null
  /** Its side (`.BANDO`): 0 neutral, 1 German, 2 allied. Default: 2 with a kit, 1 without. */
  side?: Side
  /** Its AcBap2 or AcBanpe2: it reacts to what it sees (brain.ts). None: it does not. */
  brain?: BrainParams | null
  /** Its AcDisparar: the brain fires with it. None: it does not fire. */
  gun?: GunParams | null
  /**
   * Its acMetrallero (gunner.ts): the nest it sits at (`inside`), its `.RANGOVISION` and its
   * `.CARISMA`. None: it is no gunner.
   */
  gunner?: { nest: string; range: number; charisma: number } | null
  /** It carries AcDejarRastro: it leaves logical footprints the soldiers see. Default false. */
  leavesTrail?: boolean
  /**
   * Its acUsaHab (`.HABILIDAD`, the kinds of vehicle it drives) and the bits its auUsarVehiculo
   * adds to its use mask (`.VEHICULOS`). None: it gets into no vehicle.
   */
  rider?: { skills: number; use: number } | null
  /**
   * The vehicle it starts in, by id (the truck's `.PILOTO`, whom the MIS gives the truck as
   * parent): it is put in at the start, as `board` does. Null: on foot.
   */
  inside?: string | null
  /** Its acTorreta (turret.ts): a gun drawn over it that turns and fires bursts. None: none. */
  turret?: TurretParams | null
  /** Its acclancha (patrolBoat.ts, the patrol boat): it attacks what its acLVigilar sees. */
  crew?: { charisma: number } | null
  /** It has an ear (`.OIDO`, Oido01): it hears the noises (hearing.ts). Default false. */
  ears?: boolean
}

export type BehaviourMemory = RouteMemory | CorporalMemory | PlaceMemory | SmokerMemory

/**
 * The actions that drive a character on their own (patrols, watching…). Called once per tick,
 * after the queued orders and before anyone moves; it gives its orders with `World.order`, which
 * take effect at once.
 */
export interface Behaviour {
  tick(unit: Unit, world: World): void
  /**
   * What it keeps between ticks: always the same object, plain data that a save takes and puts
   * back (docs/motor/guardado.md). Null: it keeps nothing. One that keeps something in a closure
   * would lose it, so one that does not say cannot be saved.
   */
  readonly memory?: BehaviourMemory | null
  /** A patrol's corporal: his patrol, which acts on what it sees after the vision (squadBrain.ts). */
  readonly squad?: Squad
  /**
   * MSGA_PATRULLA_GETNEXTPOINT: the point it walks to (acPatrulla's `+0x6c`, FUN_00517cd0); left
   * out by the ones that do not answer it.
   */
  nextPoint?(): [number, number, number]
  /**
   * MSGA_TRIGGER_REACT, in the middle of the tick, with a code of the mission it is given
   * (`dealCode`): to an element with it in `.REACTIVIDADES`, whose acPatrulla changes its route
   * (patrol.ts), or to the corporal of a patrol with it in `.REACT_EVENTS` (SOL-04.6). What it has
   * no use for at that moment is lost.
   */
  react?(code: string, unit: Unit, world: World): void
  /** MSGA_MOTOR_CRISIS and MSGA_MOTOR_DESTINOINALCANZABLE, in the middle of the physics. */
  motorFailed?(failure: MotorFailure): void
  /**
   * MSGA_PATRULLA_INVERT_ROUTE (FUN_00517cd0): the route it walks the other way, once a leg. Left
   * out by the ones without a route.
   */
  invert?(unit: Unit, world: World): void
  /** MSGA_ORDEN_PATROL_EXIT, to the corporal of a patrol: come out of its house (SOL-08). */
  exitHome?(unit: Unit, world: World): void
}

/** A character's energy (`bicho+0x1f0`) and its most (`bicho+0x1f4`), whole numbers. */
export interface Energy {
  current: number
  readonly max: number
}

export interface Unit {
  readonly id: string
  readonly anim: string
  /** The game's name (`bicho+0x14`). */
  readonly name: string
  readonly runSpeed: number
  /**
   * Its energy: a commando's from the game's table, full at the start (FUN_005ab7e0); 100 for
   * anyone else with acMuerte (the bicho's constructor, FUN_0055ca10). Null for those that cannot
   * die. Impacts take it away (`World.impact`).
   */
  readonly energy: Energy | null
  /** Its acMuerte's `.CARISMA`; null without one: it cannot die. */
  readonly deathCharisma: number | null
  /** ClassAcMuerte once it has been hit to death; null while it lives. */
  death: DeathState | null
  /** TOCADO: hurt and alive, playing HERIDO1 for this many ticks more; 0 while SANO. */
  hurt: number
  /**
   * The commando whose container it is in (`bicho+0x134`): a body carried with AuGarfio. Not
   * drawn, nobody bumps into it. Null: on the map.
   */
  holder: string | null
  /**
   * It has left the map (FUN_00547670), as a corporal left alone does: out of the lists of what
   * acts, of the physics, of what is seen and of what is picked. The game still draws it, where it
   * is: the ways out are outside the picture of the map.
   */
  gone: boolean
  /**
   * Speed of the current order (u/tick) when it gives one (a patrol leg, a soldier catching up
   * with its place in the formation); null: WALK_SPEED, or the running speed on a run order.
   */
  orderSpeed: number | null
  /**
   * The motor is stopped for this tick by an action (MSGO_MOTOR_PARAR from AcpSargento while its
   * soldiers catch up): the order stays, the unit does not move. Cleared after the tick.
   */
  held: boolean
  readonly sequences: Readonly<Record<string, SequenceInfo>>
  readonly radius: number
  /** `bicho+0x320`: its `.VOLCOLISION .H`, standing. */
  readonly fullHeight: number
  /** `bicho+0x58`: its height now, half with the rifle out (`setHeight`, deduced). */
  height: number
  readonly behaviour: Behaviour | null
  /** Simulator priority: 1 for a pedestrian (UnitInit.priority). */
  readonly priority: number
  x: number
  y: number
  z: number
  /** Facing, degrees in [0, 360). */
  angle: number
  /**
   * The facing the motor turns to (`+0x5c`): the direction to the route point, kept while the
   * unit is within √1.5 of its radius from it.
   */
  heading: number
  /** Position and angle at the start of the last tick, for the render to interpolate. */
  prevX: number
  prevY: number
  prevZ: number
  /** Sector under the unit (index in the nav mesh), -1 if none. */
  sector: number
  crouched: boolean
  /** The current order is a run (ignored while crouched, as in the game). */
  running: boolean
  /** Route of the last order: A* sectors and route points (one per crossed edge, then the goal). */
  route: Route | null
  /**
   * Where the current order goes, fixed when it is given: the point asked for, or where it had
   * to be moved to (`correctDestination`). Null without an order. Unlike the end of
   * `path`, it stays the same while the follower takes a local search.
   */
  destination: Point | null
  /** Points still to walk: the route's, or the cell centres of a local search. */
  path: Point[]
  /**
   * Index in `route.sectors` of the sector being crossed (the route follower's progress, the
   * game's `[0x19]` less one): its point is `route.points[routeIndex]`, the crossing into the next
   * sector, or the destination from the last sector.
   */
  routeIndex: number
  /** The route leg the motor has taken (method 22, FUN_00443d70), -1 for none. */
  leg: number
  /** Walking the cells of a local search started by bumping into this obstacle (its `id`). */
  grid: { obstacle: string | null } | null
  /** The route follower's memory between obstacle contacts (FUN_0048e1b0). */
  follower: FollowerMemory
  /** No attempt of the last step was valid: it stayed where it was (SimPeaton +0xa8). */
  blocked: boolean
  /**
   * Ticks it was stuck and ticks it was not, since the last reset (SimPeaton +0xac, +0xb0,
   * FUN_00435d80): more than STALL_TICKS stuck make the motor give up; more than FREE_TICKS free
   * start the count again.
   */
  stall: { stuck: number; free: number }
  /**
   * Its pedestrian's simulator (SimPeaton): the velocity it keeps between ticks (walker.ts). Only
   * the walking physics (`walkerStep`) and the contacts' pass (`touchOthers`) touch it.
   */
  sim: WalkerSim
  /** World units moved in the last tick. */
  stepDistance: number
  sequence: string
  frame: number
  /** Animation clocks: distance walked and ticks, within the current sequence. */
  distancePos: number
  timePos: number
  /** Where a `face` order turns the unit to while it stands (MotorAndante state 2); null: none. */
  turnTo: number | null
  /**
   * The soldiers' motor (MotorAndante) on an MSGO_MOTOR_GOTO, the direct orders (`gotoOrder`):
   * where it goes, and its go-round (goRound.ts).
   */
  goto: GotoMotor
  /** Getting down (AGACHARSE forwards) or up (backwards, ASSUMPTION): the unit does not move. */
  transition: { reverse: boolean } | null
  /**
   * A sequence an action asks the graphic to play while the unit stands (FUMAR…), instead of
   * REPOSO: the game's animation requests, a list on the bicho (`+0x190`) sorted by priority
   * (FUN_004da0a0). Null: REPOSO.
   */
  ambient: string | null
  /** AcPisar: where it last left a mark in the snow. Null without AcPisar. */
  footprints: FootprintWalker | null
  /** Its vision organ, null without one. Its cone: `visionCone(unit, unit.vision)`. */
  vision: VisionState | null
  /** AcVigilar, null without one. */
  watch: WatchState | null
  /** acLVigilar, null without one. */
  lookout: LookoutState | null
  /** A vehicle's motor and simulator (`stepVehicle`); null for the walkers. */
  vehicle: VehicleState | null
  /** A commando's verbs, ammunition and objects; null for the others. */
  kit: Kit | null
  /** Which of its actions drives the motor (a commando's); null for the others. */
  arbiter: MotorArbiter | null
  /** Its actions' claims on the motor, by action name: the same object every time. */
  claims: Map<string, MotorClaim>
  /** The verb under way, or the last one (`phase` 'end'); null before the first. */
  verb: VerbAction | null
  /**
   * Seen by a German in the last tick (`bicho+0x230`, the FL_VISTOAUX flag of the tick before,
   * FUN_0055c0a0): the soldiers' vision sets it (`World.step`).
   */
  seen: boolean
  /** Camouflaged (`bicho+0x21c`): buried in snow or sand, the end of ClassAUCamuflarse. */
  camouflaged: boolean
  /**
   * Out of the world's list the soldiers' eyes look in (`[0x7b72f0]+0x260`, bit `0x10` of
   * `entidad+0x38` clear, FUN_006199d0): the vision's box, rebuilt from that list every tick
   * (FUN_005fdff0), does not find it. Camouflage and diving take the commando out of it.
   */
  unlisted: boolean
  /**
   * Diving (the motor's `+0x98`, MSGO_MOTOR_SETBUCEAR): it walks the water's sectors only
   * (`World.meshOf`), and the water does not slow it down.
   */
  diving: boolean
  /**
   * An animation an action asks for (the bicho's request at `+0x3ac`, FUN_0055fde0): it is played
   * instead of the moving and standing ones, at `speed` ticks per tick (0 holds the frame).
   */
  pose: { name: string; speed: number } | null
  /**
   * A sound on it, played in a loop at the unit's place: the one an action keeps on it while it
   * lasts (the diver's), or a vehicle's motor's. Null: none.
   */
  sound: AttachedSound | null
  /** Its AuManejaSegnuelo, if it has one: the decoys it handles. */
  decoys: DecoyHandler | null
  /** Its ClassAUManejaItem (`auManejaBalsa`), if it has one: the object it deploys and folds. */
  items: ItemHandler | null
  /**
   * What it takes with the hand and uses with a tap (`comando+0x308`, `+0x304`): its actions'
   * masks (`commandoMasks`). 0 for the others.
   */
  masks: Masks
  /** Its AuCogeBarril, if its MIS gives it one: only the green beret's does. */
  barrel: BarrelCarry | null
  /** Its AuGarfio, if its MIS gives it one: only the green beret's does. */
  grapple: GrappleCarry | null
  /** auUsar on its way to an element (a plain tap on it), or null. */
  use: UseAction | null
  /** Its AuEscalar, if its MIS lets it climb walls (`.ESCALAMUROS SI`): only the green beret's. */
  climb: ClimbAction | null
  /** Its AuManejaBomba, if it has one: the bombs it drops and picks up. */
  bombs: BombHandler | null
  /** Its AuManejaCepo, if it has one: the start of its trap's name. */
  trap: TrapHandler | null
  /** AcPSTail's particles, null without one. */
  wake: WakeState | null
  /** Its side (FUN_00559320): 0 neutral, 1 German, 2 allied. */
  readonly side: Side
  /**
   * `bicho+0x11c`: the alert. The brain raises it at what it sees, an impact on it puts it at
   * NERVIOSISMO·20, and it goes down 1 a tick (FUN_0055c0a0).
   */
  alert: number
  /** Its AcBap2 / AcBanpe2, null without one. */
  brain: BrainState | null
  /** Its AcDisparar, null without one. */
  gun: GunState | null
  /** Its acMetrallero, null without one. */
  gunner: GunnerState | null
  /** What its vision saw in its last pass (a soldier's); null before the first, or without one. */
  sight: Sight | null
  /**
   * MSGA_PATRULLA_SETVEL from its brain: the speed its acPatrulla walks at instead of its leg's;
   * null: the leg's (MSGA_PATRULLA_VELNORMAL).
   */
  patrolSpeed: number | null
  /** Its AcDejarRastro, null without one. */
  trail: TrailWalker | null
  /** The vehicle it sits in, null: on foot. It goes with it, and is drawn on its seat. */
  aboard: Aboard | null
  /** Its acUsaHab: the kinds of vehicle it drives (CRAFT_TYPE bits); null: it gets into none. */
  rider: { skills: number } | null
  /**
   * The house it is in (`HouseInit`), null: none. Inside it is not drawn, not seen, not solid and
   * does nothing but its patrol.
   */
  house: string | null
  /** Its acTorreta, null without one. */
  turret: TurretState | null
  /** Its acclancha, null without one. */
  crew: CrewState | null
  /**
   * The sound of its turret's burst (`.SONIDOMETRALLETA`, the boat's METL), at its place in a loop
   * while the burst lasts; null: none. Apart from `sound`, which its motor keeps.
   */
  gunSound: AttachedSound | null
  /**
   * What its ear hears in the last tick (`hear`): the noises near enough, the ones made once
   * first and then the lasting ones; empty with nothing, or dead or carried. Null: it has no ear.
   * One made once is here two ticks running, a lasting one as long as it lasts.
   */
  heard: Noise[] | null
  /** Whether a patrol has it detained, or somebody has marked it hostile (world/custody.ts). */
  readonly custody: Custody
}

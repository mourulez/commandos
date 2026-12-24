// The door between the World and the modules of this folder. Only types.

import type { AlarmInit } from '../alarm'
import type { WallFace } from '../climb'
import type { EventConsumer } from '../missionEvents'
import type { NavMesh } from '../nav/navMesh'
import type { ObstacleField } from '../nav/obstacles'
import type { PlayedSound } from '../sound'
import type { Place } from '../walkOrder'
import type { World, WorldOptions } from '../world'
import type { Said } from './actions'
import type { HouseInit } from './houses'
import type { Command } from './orders'
import type { Unit } from './unit'

/**
 * What the World keeps to itself and only the modules of src/sim/world/ use. It is a mechanism of
 * ours for friends: the class (`WorldCore`, world.ts) has these members public, and the type it is
 * exported with (`World`) leaves out every key of this interface, so nobody else can touch them,
 * with no casts. A member added here is hidden by itself, and has to be given its place in a save
 * (save/world.ts). All the mutable state of the simulation is here, in the public fields of the
 * World, or in its units (with what their behaviours remember, `Behaviour.memory`) and objects;
 * none in the modules nor in closures.
 */
export interface WorldState {
  /** The orders for the next tick (`World.command`). */
  queue: Command[]
  /** Lines to say since the engine last took them. */
  said: Said[]
  /** The sounds played once in this tick (FUN_005d7290): the engine takes them. */
  sounds: PlayedSound[]
  /**
   * What each character or object moved in the last whole tick (OURS: the game moves everyone in
   * its physics before the actions; here each one moves in its own turn, so the burst takes the
   * move of the tick before, the same for all).
   */
  readonly moves: Map<string, readonly [number, number]>
  /** World → map pixels (`WorldOptions.project`); null without a projection. */
  readonly project: WorldOptions['project'] | null
  /** The map's `.SNOW` (`WorldOptions.snow`). */
  readonly snow: boolean
  /** The edges of the SEC that can be climbed (`climbableEdges`), `sector:edge`. */
  readonly climbable: ReadonlySet<string>
  /** The walls' faces a tap finds (`wallFaces`): built on the first look, with `project`. */
  faces: WallFace[] | null
  /** What the diving commandos walk on: the same map with a diver's rules (built when needed). */
  diveMesh: NavMesh | null
  /** The houses a patrol may go into. */
  readonly houses: readonly HouseInit[]
  /** The houses that have fallen (`houseFalls`): their acCasa is gone, nobody goes in or out. */
  readonly fallenHouses: Set<string>
  /** For a local search on a map without CHOQ obstacles. */
  readonly noObstacles: ObstacleField
  /**
   * The physics' random numbers (`0x7772c8`): seeded again with `"FISICA_SEED"` at the start of
   * every physics step (FUN_004367d0 → FUN_005c08f0). The orbit's tie-break on a centre
   * (FUN_0043cd70) and the shove's (FUN_004381b0) draw from it here; its other users,
   * FUN_0059a1d0 and FUN_0056c960, are not modelled.
   */
  physicsSeed: number
  /**
   * The physics' list (`[0x7b72f0]+0x218`), by id (`unit:`, `obj:`), with the gaps of those that
   * have left it: `world/physicsList.ts`.
   */
  physicsOrder: (string | null)[]
  /** The sequences of each ANM a house's debris may use (`WorldOptions.debrisSequences`). */
  readonly debrisSequences: Readonly<Record<string, readonly string[]>>
  /** The debris' random numbers (the game's `rand`; OURS: seeded with a name). */
  debrisSeed: number
  /** Pieces thrown so far: their ids. */
  debrisThrown: number
  /** The dust's random numbers, for its sparks (the game's `rand`; OURS: seeded with a name). */
  dustSeed: number
  /** Dust made so far: their ids. */
  dustMade: number
  /** Sparks made so far (`0x77c8e4`): their colour phases (OURS: from 0). */
  sparksMade: number
  /** Particles made so far: the game's counter that seeds their colour (`0x77c8e4`). */
  particlesMade: number
  /** Who takes the mission's events (`WorldOptions.eventConsumers`): configuration, not state. */
  readonly eventConsumers: readonly EventConsumer[]
  /** The alarm's sensors and who its codes are for (`WorldOptions.alarm`): the mission's data. */
  readonly alarm: AlarmInit
  /** The elements whose acBuscaAyuda has sent its code: it is set to 0. */
  readonly spentSensors: Set<string>

  /**
   * The commando's current action gives way to a new one (FUN_00560100, FUN_005de4d0: its methods
   * 10 and 13): the verb under way is cancelled, and what it is doing outside the verbs is called
   * off (`cancelVerb`, `takeOver`). False: it does not let itself, and the new one does not start.
   * Here, and not an import, because the actions that call it are among the ones it cancels.
   */
  giveWay(u: Unit): boolean
  /**
   * MSGA_ORDEN_MUEVETE to a detained commando: his place behind the corporal (`followIn`). Here for
   * the same reason: world/custody.ts imports the patrols.
   */
  follow(id: string, place: Place): void
}

/** The World as the modules of src/sim/world/ take it, always their first parameter `w`. */
export type Sim = World & WorldState

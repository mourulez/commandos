import mitt from 'mitt'

/** Debug layers of the map viewer that the UI can switch on and off. */
export const DEBUG_LAYERS = [
  'volOutlines',
  'secNavmesh',
  'choqObstacles',
  'hiddenTiles',
  'tilePicker',
  'entities',
  'entityMarkers',
  'navRoute',
  'footprints',
  'water',
  'noises',
] as const
export type DebugLayer = (typeof DEBUG_LAYERS)[number]

/** Every debug layer starts off, except the entities themselves, the snow marks and the sea. */
export const DEBUG_LAYER_DEFAULTS: Readonly<Record<DebugLayer, boolean>> = {
  volOutlines: false,
  secNavmesh: false,
  choqObstacles: false,
  hiddenTiles: false,
  tilePicker: false,
  entities: true,
  entityMarkers: false,
  navRoute: false,
  footprints: true,
  water: true,
  noises: false,
}

/** The tile under a tap, as the engine reports it to the UI. Plain data, nothing from Pixi. */
export interface PickedTile {
  polyName: string
  sprite: string
  x: number
  y: number
  width: number
  height: number
  offsetX: number
  offsetY: number
  hidden: boolean
  transform: string
}

/** The entity under a tap (with the marker layer on). Plain data, nothing from Pixi. */
export interface PickedEntity {
  token: string
  class: string
  macro: string | null
  side: string | null
  /** World coordinates (`.XYZ`). */
  position: [number, number, number]
  angle: number
  angleSource: string
  collisionRadius: number
  /** True when the data does not give the position (patrol soldiers). */
  positionAssumed: boolean
  graphics: { anim: string; sequence: string; dir: number; directions: number }[]
}

/** How the selected character moves (the original's three speeds). */
export type MoveMode = 'walk' | 'run' | 'crawl'

/** Simulation speeds the debug panel offers. */
export const SIM_SPEEDS = [1, 2, 4] as const

/**
 * How long a press must last to be a long press (ms): on a portrait or on a commando's body, it
 * adds the commando to the selection instead of selecting only that one.
 */
export const LONG_PRESS_MS = 500

/** A commando the player controls, as the engine reports it to the portraits. Plain data. */
export interface SquadMember {
  /** Entity token: what `ui:select` names. */
  token: string
  /** The game's name (`COMANDO`, `LANCHERO`, `CONDUC`…): picks the portrait. */
  name: string
  /** Energy and its most, whole numbers (the game's `bicho+0x1f0`, `+0x1f4`). */
  energy: number
  maxEnergy: number
  selected: boolean
  crouched: boolean
}

/**
 * How a verb is used: `immediate` acts when touched; `target` and `drop` are armed by a touch and
 * the next tap on the map is their order; `held` starts when touched and, while it runs, every tap
 * on the map is its order (the pistol out: each tap a shot), until it is touched again.
 */
export type VerbKind = 'immediate' | 'target' | 'drop' | 'held'

/** One slot of the verb stack, as the engine reports it for the selection. Plain data. */
export interface VerbEntry {
  /** The verb a touch runs (`PISTOLA`, `AGACHARSE`…): what `ui:verb` names. */
  id: string
  /** Its icon: the game's item name (`IT_PISTOLA`), a key of `ui.json`'s `verbs.icons`. */
  icon: string
  /** The counter: ammunition, doses, objects or uses. Null: no number. */
  count: number | null
  /** Armed: the next tap on the map is its order. A `held` one, while it runs. */
  armed: boolean
  kind: VerbKind
}

/**
 * How the last verb went: under way, lasting until something cancels it (`held`: camouflaged,
 * diving), done, done as a stub that does nothing yet (`pending`), or failed (`NM`: it cannot get
 * there; `IM`: it cannot do it).
 */
export type VerbOutcome = 'running' | 'held' | 'done' | 'pending' | 'NM' | 'IM'

/** The last verb of the selected character, for the debug panel. Plain data. */
export interface VerbReport {
  verb: string
  /** World point it was aimed at, and the character there; null for an immediate verb. */
  target: [number, number] | null
  targetUnit: string | null
  /** Simulation tick it started in. */
  tick: number
  outcome: VerbOutcome
}

/**
 * The simulation, for the debug panel: what belongs to the world and not to any character, so it
 * goes on its own event (`engine:sim-status`) whatever is selected. Plain data.
 */
export interface SimStatus {
  /** Simulation tick. */
  tick: number
  paused: boolean
  /** Ticks per real second (debug multiplier × 20). */
  ticksPerSecond: number
  /** The last shot fired or refused, whoever fired it; null before the first. */
  lastShot: ShotReport | null
  /** The last code sent to the mission; null before the first. */
  lastCode: CodeReport | null
}

/** A code of the MIS sent to the mission, for the debug panel. Plain data. */
export interface CodeReport {
  tick: number
  code: string
  /** The zone or the element it comes from. */
  from: string | null
  /** From a zone's sensor: the ones that sound the siren. */
  alarm: boolean
}

/** An objective of the mission, in the order of the MIS. Plain data. */
export interface ObjectiveStatus {
  /** Its name in the MIS (`RADIOEXP`, `DEPOSITO`). */
  name: string
  /** It has started to burn, or has died: it does not go back. */
  met: boolean
}

/**
 * Where to mark things on the mission's minimap. In map pixels, of a map `width` × `height`: the
 * interface only has to scale them.
 */
export interface MapPositions {
  width: number
  height: number
  /** The living commandos, in the order of their portraits. */
  commandos: { token: string; at: [number, number] }[]
  /** The objectives that are somewhere, by their name in the MIS. */
  objectives: { name: string; at: [number, number] }[]
  /** The way out; null in a mission without one. */
  exit: [number, number] | null
}

/** What is counted for the score, of each class. */
export interface DestroyedCount {
  soldiers: number
  vehicles: number
  buildings: number
}

/** An end of the mission or a warning, as the engine reports it. Plain data. */
export interface MissionReport {
  /**
   * The game's number: 1 won; 2 all is done, but somebody has died; 3 all are at the way out with
   * objectives left; 4 all have died; 5 the vehicle is lost, with objectives left; 6 the same, with
   * none left; 7 the objectives are met after the 5; 8 the first commando has died.
   */
  code: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
  /** `won` and `lost` are ends, and nothing comes after them; after a `warning` it goes on. */
  result: 'won' | 'lost' | 'warning'
  /** What it had counted then. */
  score: {
    /** Simulation ticks (20 a second), and the ones the mission is measured against. */
    ticks: number
    parTicks: number
    /** Energy the allies have lost, and how many commandos there were at the start. */
    lost: number
    commandos: number
    destroyed: DestroyedCount
    /** How many there were at the start. */
    total: DestroyedCount
  }
  /** What that gives, 0 to 3 each. The merits are the mission's only if it is won. */
  stars: { time: number; damage: number; merits: number }
}

/** State of the selected character, as the engine reports it. Plain data. */
export interface UnitStatus {
  token: string
  mode: MoveMode
  moving: boolean
  crouched: boolean
  /** Speed of the last tick in world units per game second (u/tick × 20). */
  speed: number
  /** World coordinates. */
  position: [number, number, number]
  /** Sector under the character (index in the SEC), -1 if none, and its type. */
  sector: number
  sectorType: string | null
  /** Sectors in the current route (0 when standing still). */
  routeSectors: number
  /** Its last verb, or null before the first. */
  verb: VerbReport | null
  /** The body it carries on its back (AuGarfio), or null. */
  carrying: string | null
  /** Its weapon out (ClassAUDisparar's state), or null. */
  weapon: WeaponState | null
}

/**
 * ClassAUDisparar's state: drawing it, out, aiming (the shot pending), in the submachine gun's
 * burst or cooling down.
 */
export type WeaponState = 'drawing' | 'out' | 'aiming' | 'burst' | 'cooling'

/** A shot, for the debug panel. Plain data. */
export interface ShotReport {
  tick: number
  shooter: string
  /** The element aimed at; null for a point. */
  target: string | null
  /**
   * It reached the element, it missed, it started a burst (its bullets only raise dust), or it
   * was not fired: out of range, or no free line.
   */
  outcome: 'hit' | 'miss' | 'burst' | 'range' | 'line'
}

/**
 * The soldier the eye shows, for the debug panel. Plain data. Like the game's DialogDebugInfo,
 * which is bound to one element by its id and asks it (MSG_GETDEBUGINFO) whatever is selected, it
 * goes on its own event (`engine:watched`), not with the selected commando's status.
 */
export interface WatchedReport {
  token: string
  energy: number
  /** Its acMuerte's state once hit to death (`dying`, `falling`, `dead`, `body`); null alive. */
  death: string | null
  /** Its brain (AcBap2, AcBanpe2): state and event (the game's numbers), alert and NERVIOSISMO. */
  brain: { state: number; event: number; alert: number; nerv: number } | null
  /** What its vision saw in the last tick, nearest first. */
  sees: string[]
  /** Each live commando: seen (`ok`), or the first test it fails; `hidden`: camouflaged. */
  commandos: { token: string; result: 'ok' | 'mask' | 'range' | 'angle' | 'line' | 'hidden' }[]
  /** Its weapon (AcDisparar): mode (0 none, 1 aim, 2 fire), phase and ticks to the next shot. */
  gun: { mode: number; phase: number; count: number } | null
}

/**
 * Every event that crosses the canvas ⇄ UI boundary, with its payload type.
 * `ui:*` events are emitted by the Vue side, `engine:*` events by the engine.
 */
export type BridgeEvents = {
  'ui:pause': void
  'ui:resume': void
  /** Freeze the camera only behind the menu. Debug pause still allows inspecting the map. */
  'ui:pause-menu': boolean
  /** The map screen is opening: answered at once with `engine:map-positions`. */
  'ui:map-positions': void
  /** Master switch for voices and effects, including loops already playing. */
  'ui:sounds': boolean
  'ui:debug-layer': { layer: DebugLayer; visible: boolean }
  /** Forces every entity to one of 8 directions (0 east, clockwise); `null` uses its angle. */
  'ui:entity-direction': { dir: number | null }
  /**
   * A touch on a verb of the stack: an immediate one runs for the selected commandos; one with a
   * target is armed, or disarmed if it already was.
   */
  'ui:verb': { id: string }
  /**
   * Select a commando: only that one (a short press on its portrait), or add it to the selection
   * (a long press). The camera travels to it.
   */
  'ui:select': { token: string; add: boolean }
  /** Debug: simulation speed multiplier (one of SIM_SPEEDS). */
  'ui:sim-speed': { multiplier: number }
  /** Debug: run exactly one tick (meant for while paused). */
  'ui:sim-step': void
  'engine:ready': void
  /** Register UI assets synchronously after the initial squad and verbs, before the first tick. */
  'engine:prepare': (waitFor: Promise<void>) => void
  'engine:map-loaded': { mission: string; tiles: number; entities: number }
  'engine:map-error': { message: string }
  /** `null` when the tap hit no tile or the picker was switched off. */
  'engine:tile-picked': PickedTile | null
  /** `null` when the tap hit no entity marker or the markers were switched off. */
  'engine:entity-picked': PickedEntity | null
  /** A few times per second, and at once when something changes. Of the last one selected. */
  /** The last selected commando; null with none selected (none alive). */
  'engine:unit-status': UnitStatus | null
  'engine:sim-status': SimStatus
  /** The answer to `ui:map-positions`. */
  'engine:map-positions': MapPositions
  /** The mission's objectives, at the start and whenever one is met; none in a map without them. */
  'engine:objectives': ObjectiveStatus[]
  /** The mission is won or lost, or has a warning to give: once each, when it happens. */
  'engine:mission': MissionReport
  /**
   * The alarm's indicator is lit (`true`) or not: with the siren, once a mission, for 25 s. At the
   * start, and again whenever it changes.
   */
  'engine:alarm': boolean
  /** The soldier the eye shows, while it exists, with or without a commando selected; or null. */
  'engine:watched': WatchedReport | null
  /** The commandos, in the order of their portraits; again whenever one of them changes. */
  'engine:squad': SquadMember[]
  /**
   * The verb stack of the selection, from the bottom up: filtered, intersected for several and
   * ordered. Again whenever it changes.
   */
  'engine:verbs': VerbEntry[]
}

export function createBus() {
  return mitt<BridgeEvents>()
}

export type Bus = ReturnType<typeof createBus>

/** App-wide bus. Neither side imports the other; both talk through this. */
export const bus: Bus = createBus()

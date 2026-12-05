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

/** State of the selected character, as the engine reports it. Plain data. */
export interface UnitStatus {
  token: string
  mode: MoveMode
  moving: boolean
  crouched: boolean
  /** Simulation tick. */
  tick: number
  paused: boolean
  /** Ticks per real second (debug multiplier × 20). */
  ticksPerSecond: number
  /** Speed of the last tick in world units per game second (u/tick × 20). */
  speed: number
  /** World coordinates. */
  position: [number, number, number]
  /** Sector under the character (index in the SEC), -1 if none, and its type. */
  sector: number
  sectorType: string | null
  /** Sectors in the current route (0 when standing still). */
  routeSectors: number
}

/**
 * Every event that crosses the canvas ⇄ UI boundary, with its payload type.
 * `ui:*` events are emitted by the Vue side, `engine:*` events by the engine.
 */
export type BridgeEvents = {
  'ui:pause': void
  'ui:resume': void
  'ui:debug-layer': { layer: DebugLayer; visible: boolean }
  /** Forces every entity to one of 8 directions (0 east, clockwise); `null` uses its angle. */
  'ui:entity-direction': { dir: number | null }
  /** Crawl (true) or stand up (false). */
  'ui:crouch': { crouched: boolean }
  /** Debug: simulation speed multiplier (one of SIM_SPEEDS). */
  'ui:sim-speed': { multiplier: number }
  /** Debug: run exactly one tick (meant for while paused). */
  'ui:sim-step': void
  'engine:ready': void
  'engine:map-loaded': { mission: string; tiles: number; entities: number }
  'engine:map-error': { message: string }
  /** `null` when the tap hit no tile or the picker was switched off. */
  'engine:tile-picked': PickedTile | null
  /** `null` when the tap hit no entity marker or the markers were switched off. */
  'engine:entity-picked': PickedEntity | null
  /** A few times per second, and at once when something changes. */
  'engine:unit-status': UnitStatus
}

export function createBus() {
  return mitt<BridgeEvents>()
}

export type Bus = ReturnType<typeof createBus>

/** App-wide bus. Neither side imports the other; both talk through this. */
export const bus: Bus = createBus()

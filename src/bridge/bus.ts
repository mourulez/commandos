import mitt from 'mitt'

/** Debug layers of the map viewer that the UI can switch on and off. */
export const DEBUG_LAYERS = [
  'volOutlines',
  'secNavmesh',
  'choqObstacles',
  'hiddenTiles',
  'tilePicker',
] as const
export type DebugLayer = (typeof DEBUG_LAYERS)[number]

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

/**
 * Every event that crosses the canvas ⇄ UI boundary, with its payload type.
 * `ui:*` events are emitted by the Vue side, `engine:*` events by the engine.
 */
export type BridgeEvents = {
  'ui:pause': void
  'ui:resume': void
  'ui:debug-layer': { layer: DebugLayer; visible: boolean }
  'engine:ready': void
  'engine:map-loaded': { mission: string; tiles: number }
  'engine:map-error': { message: string }
  /** `null` when the tap hit no tile or the picker was switched off. */
  'engine:tile-picked': PickedTile | null
}

export function createBus() {
  return mitt<BridgeEvents>()
}

export type Bus = ReturnType<typeof createBus>

/** App-wide bus. Neither side imports the other; both talk through this. */
export const bus: Bus = createBus()

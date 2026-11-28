import mitt from 'mitt'

/**
 * Every event that crosses the canvas ⇄ UI boundary, with its payload type.
 * `ui:*` events are emitted by the Vue side, `engine:*` events by the engine.
 */
export type BridgeEvents = {
  'ui:pause': void
  'ui:resume': void
  'engine:ready': void
}

export function createBus() {
  return mitt<BridgeEvents>()
}

export type Bus = ReturnType<typeof createBus>

/** App-wide bus. Neither side imports the other; both talk through this. */
export const bus: Bus = createBus()

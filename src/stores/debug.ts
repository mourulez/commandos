import { reactive, ref } from 'vue'
import { defineStore } from 'pinia'

import { bus, DEBUG_LAYERS, type DebugLayer, type PickedTile } from '@/bridge/bus'

export const useDebugStore = defineStore('debug', () => {
  const layers = reactive(
    Object.fromEntries(DEBUG_LAYERS.map((layer) => [layer, false])) as Record<DebugLayer, boolean>,
  )
  const pickedTile = ref<PickedTile | null>(null)
  const mapStatus = ref<'loading' | 'loaded' | 'error'>('loading')
  const mapError = ref<string | null>(null)

  function setLayer(layer: DebugLayer, visible: boolean) {
    layers[layer] = visible
    bus.emit('ui:debug-layer', { layer, visible })
  }

  function toggleLayer(layer: DebugLayer) {
    setLayer(layer, !layers[layer])
  }

  // A new engine (first mount, HMR) starts with every layer off: send it the current state.
  bus.on('engine:ready', () => {
    mapStatus.value = 'loading'
    mapError.value = null
    pickedTile.value = null
    for (const layer of DEBUG_LAYERS) bus.emit('ui:debug-layer', { layer, visible: layers[layer] })
  })
  bus.on('engine:map-loaded', () => {
    mapStatus.value = 'loaded'
  })
  bus.on('engine:map-error', ({ message }) => {
    mapStatus.value = 'error'
    mapError.value = message
  })
  bus.on('engine:tile-picked', (tile) => {
    pickedTile.value = tile
  })

  return { layers, pickedTile, mapStatus, mapError, setLayer, toggleLayer }
})

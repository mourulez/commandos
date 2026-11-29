import { reactive, ref } from 'vue'
import { defineStore } from 'pinia'

import {
  bus,
  DEBUG_LAYER_DEFAULTS,
  DEBUG_LAYERS,
  type DebugLayer,
  type PickedEntity,
  type PickedTile,
} from '@/bridge/bus'

export const useDebugStore = defineStore('debug', () => {
  const layers = reactive<Record<DebugLayer, boolean>>({ ...DEBUG_LAYER_DEFAULTS })
  const pickedTile = ref<PickedTile | null>(null)
  const pickedEntity = ref<PickedEntity | null>(null)
  /** One of 8 directions forced on every entity, or null to use each one's angle. */
  const entityDirection = ref<number | null>(null)
  const mapStatus = ref<'loading' | 'loaded' | 'error'>('loading')
  const mapError = ref<string | null>(null)

  function setLayer(layer: DebugLayer, visible: boolean) {
    layers[layer] = visible
    bus.emit('ui:debug-layer', { layer, visible })
  }

  function toggleLayer(layer: DebugLayer) {
    setLayer(layer, !layers[layer])
  }

  function setEntityDirection(dir: number | null) {
    entityDirection.value = dir
    bus.emit('ui:entity-direction', { dir })
  }

  // A new engine (first mount, HMR) starts with every layer off: send it the current state.
  bus.on('engine:ready', () => {
    mapStatus.value = 'loading'
    mapError.value = null
    pickedTile.value = null
    pickedEntity.value = null
    for (const layer of DEBUG_LAYERS) bus.emit('ui:debug-layer', { layer, visible: layers[layer] })
    bus.emit('ui:entity-direction', { dir: entityDirection.value })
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
  bus.on('engine:entity-picked', (entity) => {
    pickedEntity.value = entity
  })

  return {
    layers,
    pickedTile,
    pickedEntity,
    entityDirection,
    mapStatus,
    mapError,
    setLayer,
    toggleLayer,
    setEntityDirection,
  }
})

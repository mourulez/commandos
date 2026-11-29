import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { bus, DEBUG_LAYERS, type BridgeEvents } from '@/bridge/bus'
import { useDebugStore } from '../debug'

describe('debug store', () => {
  const sent: BridgeEvents['ui:debug-layer'][] = []
  const record = (e: BridgeEvents['ui:debug-layer']) => sent.push(e)

  beforeEach(() => {
    setActivePinia(createPinia())
    sent.length = 0
    bus.on('ui:debug-layer', record)
  })

  afterEach(() => {
    bus.all.clear()
  })

  it('emits a ui:debug-layer event for every switch', () => {
    const debug = useDebugStore()
    debug.toggleLayer('secNavmesh')
    debug.setLayer('hiddenTiles', true)
    debug.toggleLayer('secNavmesh')

    expect(sent).toEqual([
      { layer: 'secNavmesh', visible: true },
      { layer: 'hiddenTiles', visible: true },
      { layer: 'secNavmesh', visible: false },
    ])
    expect(debug.layers).toMatchObject({ secNavmesh: false, hiddenTiles: true, volOutlines: false })
  })

  it('re-sends every layer when a new engine is ready', () => {
    const debug = useDebugStore()
    debug.setLayer('volOutlines', true)
    sent.length = 0

    bus.emit('engine:ready')

    expect(sent).toHaveLength(DEBUG_LAYERS.length)
    expect(sent).toContainEqual({ layer: 'volOutlines', visible: true })
    expect(sent).toContainEqual({ layer: 'choqObstacles', visible: false })
    // Entities start visible.
    expect(sent).toContainEqual({ layer: 'entities', visible: true })
  })

  it('sends the forced entity direction, and again to a new engine', () => {
    const debug = useDebugStore()
    const dirs: BridgeEvents['ui:entity-direction'][] = []
    bus.on('ui:entity-direction', (e) => dirs.push(e))

    debug.setEntityDirection(3)
    bus.emit('engine:ready')
    debug.setEntityDirection(null)

    expect(dirs).toEqual([{ dir: 3 }, { dir: 3 }, { dir: null }])
    expect(debug.entityDirection).toBeNull()
  })

  it('tracks the map status and the picked tile', () => {
    const debug = useDebugStore()
    expect(debug.mapStatus).toBe('loading')
    bus.emit('engine:map-loaded', { mission: '0000', tiles: 3, entities: 0 })
    expect(debug.mapStatus).toBe('loaded')

    const tile = {
      polyName: 'P',
      sprite: 'S.RLE',
      x: 1,
      y: 2,
      width: 3,
      height: 4,
      offsetX: 0,
      offsetY: 0,
      hidden: false,
      transform: '   ',
    }
    bus.emit('engine:tile-picked', tile)
    expect(debug.pickedTile).toEqual(tile)

    bus.emit('engine:map-error', { message: 'boom' })
    expect(debug).toMatchObject({ mapStatus: 'error', mapError: 'boom' })
    vi.restoreAllMocks()
  })
})

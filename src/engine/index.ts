import { Application, GlProgram } from 'pixi.js'

import { bus } from '@/bridge/bus'
import { MISSION_0000 } from './map/missionAssets'
import { createMapViewer } from './scenes/mapViewer'

export interface Engine {
  /** Canvas to attach to the DOM. Not attached by `createEngine`. */
  readonly canvas: HTMLCanvasElement
  /** Tears everything down. Safe to call more than once. */
  destroy(): void
}

const liveEngines = new Set<Engine>()

// Pixi compiles fragment shaders as `mediump` by default. Desktop GPUs run that as 32-bit, but
// mobile GPUs use 16-bit floats, so texture coordinates into our 2048 px atlas can be off by half
// a texel at a frame edge and linear filtering picks up the neighbouring frame: thin lines along
// tile borders, on mobile only. `highp` is mandatory in WebGL2 fragment shaders, and Pixi caps
// the request at what the device supports. Programs are cached when created, so set it before
// any renderer exists.
GlProgram.defaultOptions.preferredFragmentPrecision = 'highp'

/**
 * Creates and initialises the Pixi application, sized to `host`.
 * The caller decides whether to attach `engine.canvas` (it may have gone away while this awaited).
 */
export async function createEngine(host: HTMLElement): Promise<Engine> {
  const app = new Application()
  await app.init({
    resizeTo: host,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio, 2),
    background: '#16181d',
    antialias: true,
  })

  const viewer = createMapViewer(app, bus, MISSION_0000)

  // `resizeTo` only listens to window resizes; an element can change size on its own.
  const resizeObserver = new ResizeObserver(() => app.queueResize())
  resizeObserver.observe(host)

  const pause = () => app.ticker.stop()
  const resume = () => app.ticker.start()
  bus.on('ui:pause', pause)
  bus.on('ui:resume', resume)

  let destroyed = false
  const engine: Engine = {
    canvas: app.canvas,
    destroy() {
      if (destroyed) return
      destroyed = true
      liveEngines.delete(engine)
      bus.off('ui:pause', pause)
      bus.off('ui:resume', resume)
      resizeObserver.disconnect()
      // Before app.destroy: the viewer frees its atlas through Assets, which app.destroy cannot.
      viewer.destroy()
      app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true })
    },
  }
  liveEngines.add(engine)
  bus.emit('engine:ready')
  return engine
}

if (import.meta.hot) {
  // Vite only runs `dispose` on the module that accepts the update, so this module accepts
  // its own (and its imports') changes, cleans up, then hands the update on to its importers
  // so PixiCanvas remounts with the new code.
  import.meta.hot.dispose(() => {
    for (const engine of liveEngines) engine.destroy()
  })
  import.meta.hot.accept(() => import.meta.hot?.invalidate())
}

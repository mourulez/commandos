import { Application, GlProgram, TextureStyle } from 'pixi.js'

import { bus } from '@/bridge/bus'
import { missionAssets, missionFromQuery } from './map/missionAssets'
import { createMapViewer } from './scenes/mapViewer'

export interface Engine {
  /** Canvas to attach to the DOM. Not attached by `createEngine`. */
  readonly canvas: HTMLCanvasElement
  /** Tears everything down. Safe to call more than once. */
  destroy(): void
}

const liveEngines = new Set<Engine>()

// Pixi compiles fragment shaders as `mediump` by default. Desktop GPUs run that as 32-bit, but
// mobile GPUs use 16-bit floats, so texture coordinates into our atlases (2048 px wide, up to
// 4096 tall) can be off by half a texel or more at a frame edge and linear filtering picks up the
// neighbouring frame: thin lines along tile borders, on mobile only. `highp` (32-bit) places them
// within a small fraction of a texel. It is mandatory in WebGL2 fragment shaders, and Pixi caps
// the request at what the device supports. Programs are cached when created, so set it before
// any renderer exists.
GlProgram.defaultOptions.preferredFragmentPrecision = 'highp'

// Nearest filtering: every map pixel is drawn as a sharp block. The camera keeps a whole number of
// canvas pixels per map pixel (see map/camera.ts), so all blocks are the same size. Set before any
// texture exists, since each copies the default when created.
TextureStyle.defaultOptions.scaleMode = 'nearest'

/**
 * Creates and initialises the Pixi application, sized to `host`.
 * The caller decides whether to attach `engine.canvas` (it may have gone away while this awaited).
 */
export async function createEngine(host: HTMLElement): Promise<Engine> {
  const app = new Application()
  await app.init({
    resizeTo: host,
    autoDensity: true,
    // Full device resolution: one canvas pixel per screen pixel, so the browser does not stretch
    // the canvas and blur the blocks. The viewer raises it on a touch screen, where the map scale
    // is fractional and the browser shrinks a bigger canvas on purpose (see map/camera.ts).
    resolution: window.devicePixelRatio,
    // Snaps sprites to whole device pixels, so no block edge falls halfway across a pixel.
    roundPixels: true,
    background: '#16181d',
    antialias: true,
  })

  // The viewer also runs the game: `ui:pause` stops the simulation, not the ticker, so the map
  // still draws (camera, single steps) while paused. The mission, from the URL (`?nivel=2`).
  const viewer = createMapViewer(app, bus, missionAssets(missionFromQuery(window.location.search)))

  // `resizeTo` only listens to window resizes; an element can change size on its own.
  const resizeObserver = new ResizeObserver(() => app.queueResize())
  resizeObserver.observe(host)

  let destroyed = false
  const engine: Engine = {
    canvas: app.canvas,
    destroy() {
      if (destroyed) return
      destroyed = true
      liveEngines.delete(engine)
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

// Gameplay on top of the map viewer: the simulation of the selected character, driven by the
// Pixi ticker, the bus and taps on the map. The simulation never sees Pixi or the clock: this
// module feeds it real time and orders, and draws what it says.

import type { Application, Container, Spritesheet, Ticker } from 'pixi.js'

import { SIM_SPEEDS, type Bus, type UnitStatus } from '@/bridge/bus'
import type { AnmFile } from '@/formats/anm'
import type { MissionEntity } from '@/formats/entities'
import type { VolPoly } from '@/formats/vol'
import { SECTOR_TYPES, type SecFile } from '@/formats/sec'
import { sequenceTable } from '@/sim/animation'
import { TICKS_PER_SECOND } from '@/sim/constants'
import { DEFAULT_FOOTPRINT_CAPACITY, footprintGround, type GroundPolygon } from '@/sim/footprints'
import { FixedStepLoop } from '@/sim/loop'
import { buildNavMesh, locate, sectorZ, type NavMesh } from '@/sim/nav/navMesh'
import { obstaclesFromVol } from '@/sim/nav/obstacles'
import { waterDrift, type WaterParams } from '@/sim/water'
import { World, type Unit } from '@/sim/world'
import type { Camera } from '../map/camera'
import { screenToWorld, worldToScreen } from '../map/projection'
import { FootprintLayer } from './footprintLayer'
import { LiveUnitView, type OccluderSource } from './liveUnitView'
import { RouteOverlay } from './routeOverlay'

/** A second tap within this time and distance (CSS px) of the first is a double tap: run. */
const DOUBLE_TAP_MS = 350
const DOUBLE_TAP_PX = 40
/** How often the UI gets the unit's status when nothing important changed. */
const STATUS_INTERVAL_MS = 100

/**
 * The green beret: the character whose ANM can camouflage and carry a barrel (COMANDO). The
 * spec picks it this way because the MIS gives no class for it.
 */
export function isGreenBeret(entity: MissionEntity, anims: Readonly<Record<string, AnmFile>>) {
  return entity.graphics.some(({ anim }) => {
    const names = anims[anim]?.sequences.map((s) => s.name) ?? []
    return names.includes('CAMUFLARSE') && names.includes('LLEVABARRIL')
  })
}

export interface GameSessionContext {
  camera: Camera
  sec: SecFile
  /** VOL polygons: the `BASE*` ones hold the snow marks. */
  polygons: readonly GroundPolygon[]
  /** CHOQ volumes: solid obstacles off the SEC. */
  obstacles: readonly VolPoly[]
  anims: Readonly<Record<string, AnmFile>>
  elemSheet: Spritesheet
  /** The character to simulate and draw live (left out of the baked map). */
  entity: MissionEntity
  /** The mission's `.WATER`, and what redraws its texture after a tick. Null if it has none. */
  water: {
    params: WaterParams
    layer: { draw(phase: number, driftX: number, driftY: number): void }
  } | null
  occluders: OccluderSource
  /** Where the live layer goes (in map pixels): just above the baked map. */
  addToMap(layer: Container): void
  /** Where the snow marks go: over the ground, under the objects. */
  addToGround(layer: Container): void
}

export interface GameSession {
  /** Starts the simulation once the map is built. */
  attach(context: GameSessionContext): void
  /** A tap on the map (CSS px relative to the canvas): an order for the selected character. */
  tap(x: number, y: number): void
  /** The baked map changed: the occluders must be cloned again. */
  invalidateOccluders(): void
  setRouteVisible(visible: boolean): void
  setFootprintsVisible(visible: boolean): void
  destroy(): void
}

export function createGameSession(app: Application, bus: Bus): GameSession {
  // Settings can arrive before the map: kept here, applied on attach.
  const settings = {
    paused: false,
    speed: 1,
    crouched: false,
    routeVisible: false,
    footprintsVisible: true,
  }
  let state: {
    context: GameSessionContext
    mesh: NavMesh
    sim: World
    loop: FixedStepLoop
    unit: Unit
    view: LiveUnitView
    route: RouteOverlay
    footprints: FootprintLayer
  } | null = null
  let lastTap: { time: number; x: number; y: number } | null = null
  let lastStatus = 0
  let lastStatusKey = ''

  const onPause = () => {
    settings.paused = true
    if (state) state.loop.paused = true
    sendStatus(true)
  }
  const onResume = () => {
    settings.paused = false
    if (state) state.loop.paused = false
    sendStatus(true)
  }
  const onSpeed = ({ multiplier }: { multiplier: number }) => {
    settings.speed = (SIM_SPEEDS as readonly number[]).includes(multiplier) ? multiplier : 1
    if (state) state.loop.speed = settings.speed
    sendStatus(true)
  }
  const onStep = () => {
    if (!state) return
    state.loop.stepOnce()
    sendStatus(true)
  }
  const onCrouch = ({ crouched }: { crouched: boolean }) => {
    settings.crouched = crouched
    state?.sim.command({ type: 'crouch', unit: state.unit.id, crouched })
  }
  bus.on('ui:pause', onPause)
  bus.on('ui:resume', onResume)
  bus.on('ui:sim-speed', onSpeed)
  bus.on('ui:sim-step', onStep)
  bus.on('ui:crouch', onCrouch)

  const onTick = (ticker: Ticker) => {
    if (!state) return
    state.loop.advance(ticker.deltaMS)
    const water = state.sim.water
    // The game shows the texture as it is in the WAD until the first tick redraws it.
    if (water && state.context.water && state.loop.tick > 0) {
      const drift = waterDrift(water)
      state.context.water.layer.draw(water.phase, drift.x, drift.y)
    }
    state.view.update(state.unit, state.loop.alpha)
    state.route.update(state.unit)
    state.footprints.update(state.sim.footprints?.pools ?? [])
    sendStatus(false)
  }

  function sendStatus(force: boolean) {
    if (!state) return
    const { unit, loop, mesh } = state
    const now = performance.now()
    const mode = World.mode(unit)
    const moving = unit.path.length > 0 || unit.transition !== null
    const key = `${mode}|${moving}|${unit.crouched}|${loop.paused}|${loop.speed}|${unit.sector}`
    if (!force && key === lastStatusKey && now - lastStatus < STATUS_INTERVAL_MS) return
    lastStatus = now
    lastStatusKey = key
    const sector = mesh.sectors[unit.sector]
    const status: UnitStatus = {
      token: unit.id,
      mode,
      moving,
      crouched: unit.crouched,
      tick: loop.tick,
      paused: loop.paused,
      ticksPerSecond: TICKS_PER_SECOND * loop.speed,
      speed: unit.stepDistance * TICKS_PER_SECOND,
      position: [unit.x, unit.y, unit.z],
      sector: unit.sector,
      sectorType: sector ? (SECTOR_TYPES[sector.typeId] ?? 'unknown') : null,
      routeSectors: moving && unit.route ? unit.route.sectors.length : 0,
    }
    bus.emit('engine:unit-status', status)
  }

  return {
    attach(context) {
      if (state) return
      const { entity, anims } = context
      const anim = entity.graphics.find((g) => anims[g.anim])?.anim ?? entity.graphics[0]!.anim
      const mesh = buildNavMesh(context.sec)
      // MAPA0000 has no `.GESTORMAPDRAW` block: the game's default capacity.
      const ground = footprintGround(
        mesh,
        context.polygons,
        DEFAULT_FOOTPRINT_CAPACITY,
        worldToScreen,
      )
      const sim = new World(
        mesh,
        [
          {
            id: entity.token,
            anim,
            x: entity.position![0],
            y: entity.position![1],
            angle: entity.angle,
            sequences: anims[anim] ? sequenceTable(anims[anim]) : {},
            radius: entity.collisionRadius,
            height: entity.collision?.h,
          },
        ],
        {
          footprints: ground,
          obstacles: obstaclesFromVol(context.obstacles),
          water: context.water?.params,
        },
      )
      const unit = sim.units[0]!
      if (settings.crouched) {
        // Already crouched in the UI (remount, HMR): no getting-down animation.
        unit.crouched = true
        unit.sequence = 'ARRASTRARSE'
      }
      const loop = new FixedStepLoop(() => sim.step())
      loop.paused = settings.paused
      loop.speed = settings.speed
      const view = new LiveUnitView(
        anim,
        anims[anim],
        context.elemSheet,
        context.occluders,
        entity.collisionRadius,
      )
      const route = new RouteOverlay(mesh)
      route.setVisible(settings.routeVisible)
      const footprints = new FootprintLayer()
      footprints.setVisible(settings.footprintsVisible)
      context.addToGround(footprints.view)
      context.addToMap(route.view)
      context.addToMap(view.root)
      state = { context, mesh, sim, loop, unit, view, route, footprints }
      view.update(unit, 1)
      app.ticker.add(onTick)
      sendStatus(true)
    },

    tap(x, y) {
      if (!state) return
      const { camera } = state.context
      const now = performance.now()
      const run =
        lastTap !== null &&
        now - lastTap.time <= DOUBLE_TAP_MS &&
        Math.hypot(x - lastTap.x, y - lastTap.y) <= DOUBLE_TAP_PX
      lastTap = run ? null : { time: now, x, y }

      // Map pixel → world: first on the ground (z = 0), then once more at the height of the
      // sector found there.
      const [mx, my] = camera.screenToWorld(x, y)
      let [wx, wy] = screenToWorld(mx, my)
      const sector = locate(state.mesh, wx, wy)
      if (sector >= 0) {
        const z = sectorZ(state.mesh.sectors[sector]!, wx, wy)
        if (z !== 0) [wx, wy] = screenToWorld(mx, my, z)
      }
      state.sim.command({ type: 'moveTo', unit: state.unit.id, x: wx, y: wy, run })
    },

    invalidateOccluders() {
      state?.view.invalidate()
    },

    setRouteVisible(visible) {
      settings.routeVisible = visible
      state?.route.setVisible(visible)
    },

    setFootprintsVisible(visible) {
      settings.footprintsVisible = visible
      state?.footprints.setVisible(visible)
    },

    destroy() {
      bus.off('ui:pause', onPause)
      bus.off('ui:resume', onResume)
      bus.off('ui:sim-speed', onSpeed)
      bus.off('ui:sim-step', onStep)
      bus.off('ui:crouch', onCrouch)
      if (!state) return
      app.ticker.remove(onTick)
      state.view.destroy()
      state.route.view.destroy()
      state.footprints.destroy()
      state = null
    },
  }
}

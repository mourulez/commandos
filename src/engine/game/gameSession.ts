// Gameplay on top of the map viewer: the simulation, driven by the Pixi ticker, the bus and taps on
// the map; the commandos the player selects and gives orders to. The simulation never sees Pixi or
// the clock: this module feeds it real time and orders, and draws what it says.

import { Container, type Application, type Spritesheet, type Ticker } from 'pixi.js'

import type { Speech } from '@/audio/speech'
import {
  SIM_SPEEDS,
  type Bus,
  type SquadMember,
  type UnitStatus,
  type VerbEntry,
  type VerbReport,
} from '@/bridge/bus'
import type { AnmFile } from '@/formats/anm'
import { carriesAcPisar, entityVision, entityWatch, type MissionEntity } from '@/formats/entities'
import { commandoLoadout, type MissionInterface } from '@/formats/interface'
import type { VolPoly } from '@/formats/vol'
import { SECTOR_TYPES, type SecFile } from '@/formats/sec'
import { sequenceTable } from '@/sim/animation'
import { COMMANDOS, TICKS_PER_SECOND } from '@/sim/constants'
import { DEFAULT_FOOTPRINT_CAPACITY, footprintGround, type GroundPolygon } from '@/sim/footprints'
import { FixedStepLoop } from '@/sim/loop'
import { buildNavMesh, locate, sectorZ, type NavMesh } from '@/sim/nav/navMesh'
import { objectKind, type ObjectInit } from '@/sim/objects'
import { obstaclesFromVol } from '@/sim/nav/obstacles'
import { patrolRoute } from '@/sim/patrol'
import { squadBehaviours } from '@/sim/squad'
import { banpe2Calm, SoldierBrains } from '@/sim/soldiers'
import type { VerbAction } from '@/sim/verbAction'
import { isVerbId, verbStack, type KitInput, type VerbId } from '@/sim/verbs'
import { SOLDIER_EYES, type VisionParams } from '@/sim/vision'
import { waterDrift, type WaterParams } from '@/sim/water'
import { World, type Behaviour, type Unit } from '@/sim/world'
import type { Camera } from '../map/camera'
import { liveOrder } from '../map/liveOrder'
import { screenToWorld, worldToScreen } from '../map/projection'
import { FootprintLayer } from './footprintLayer'
import { LiveUnitView, type OccluderSource } from './liveUnitView'
import { RouteOverlay } from './routeOverlay'
import { nextSelection, squadOrder } from './selection'
import { OBJECT_PICK_HEIGHT, unitAt } from './unitPick'
import { VisionLayer } from './visionLayer'

/** A second tap within this time and distance (CSS px) of the first is a double tap: run. */
const DOUBLE_TAP_MS = 350
const DOUBLE_TAP_PX = 40
/** How often the UI gets the unit's status when nothing important changed. */
const STATUS_INTERVAL_MS = 100
/** How far above the feet the camera centres a commando (map pixels): about the middle of it. */
const FOCUS_HEIGHT = 20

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

/**
 * A character: an entity that walks (an `ANDAR` of 8 directions with more than one frame), standing
 * on the map on its own. Characters are simulated and drawn live, not baked. The gunner of the
 * machine-gun nest is part of the nest (it has a parent) and stays baked.
 */
export function isCharacter(entity: MissionEntity, anims: Readonly<Record<string, AnmFile>>) {
  if (entity.carried || entity.parent || !entity.position) return false
  return entity.graphics.some(({ anim }) => {
    const walk = anims[anim]?.sequences.find((s) => s.name === 'ANDAR')
    return walk !== undefined && walk.frames.length > 1 && walk.frames[0]?.length === 8
  })
}

/**
 * A commando the player controls: a character of the `BICHOALIADO` class (the allies; in MAPA0000
 * the green beret, the marine and the driver).
 */
export function isCommando(entity: MissionEntity, anims: Readonly<Record<string, AnmFile>>) {
  return entity.class.toUpperCase() === 'BICHOALIADO' && isCharacter(entity, anims)
}

/**
 * The commandos in the order of their portraits: the mission's `.INFOCARAS` (`faces`, their tokens),
 * then the game's table (COMMANDOS). That the faces' order is the one on screen is INFERRED.
 */
export function commandosOf(
  entities: readonly MissionEntity[],
  anims: Readonly<Record<string, AnmFile>>,
  faces: readonly string[] = [],
): MissionEntity[] {
  return squadOrder(
    entities.filter((e) => isCommando(e, anims)),
    (e) => e.name.toUpperCase(),
    [...faces.map((f) => f.toUpperCase()), ...Object.keys(COMMANDOS)],
  )
}

/**
 * What the mission gives a commando for its verbs: the `.ITEMS` of its subinterface (none if it
 * has no subinterface) and its loadout (actions, weapons, ammunition, objects).
 */
export function commandoKit(
  commando: MissionEntity,
  entities: readonly MissionEntity[],
  missionInterface: MissionInterface | null,
): KitInput {
  const ally = missionInterface?.allies.find(
    (a) => a.token.toUpperCase() === commando.token.toUpperCase(),
  )
  return { items: ally?.items ?? [], ...commandoLoadout(commando, entities) }
}

/**
 * The objects the world models (`objectKind`: the decoys, the rafts): the ones a commando carries
 * (its `.ELEMENTOS`, in its container) and the ones standing on the map. They are drawn live, not
 * baked. Without their sequences: `attach` adds them from the ANM.
 */
export function missionObjects(
  entities: readonly MissionEntity[],
  commandos: readonly MissionEntity[],
): ObjectInit[] {
  const tokens = new Set(commandos.map((c) => c.token))
  return entities.flatMap((e) => {
    const kind = objectKind(e.actions.map((a) => a.name))
    const graphic = e.graphics[0]
    if (!kind || !graphic) return []
    const carried = e.carried && e.parent !== null && tokens.has(e.parent)
    const onMap = !e.carried && !e.parent && e.position !== null
    if (!carried && !onMap) return []
    return [
      {
        id: e.token,
        name: e.name,
        kind,
        macro: e.macro ?? e.token,
        anim: graphic.anim,
        radius: e.collisionRadius,
        height: e.collision?.h,
        holder: carried ? e.parent : null,
        x: e.position?.[0],
        y: e.position?.[1],
        angle: e.angle,
      },
    ]
  })
}

/** The key of the interface a verb is armed in when several are selected. */
const MULTIPLE = 'MULTIPLE'

/** The last verb, as the debug panel shows it. */
function verbReport(action: VerbAction | null): VerbReport | null {
  if (!action) return null
  return {
    verb: action.verb,
    target: action.target && [action.target.x, action.target.y],
    targetUnit: action.target?.unit ?? null,
    tick: action.tick,
    outcome:
      action.phase === 'hold'
        ? 'held'
        : action.phase !== 'end'
          ? 'running'
          : action.stub
            ? 'pending'
            : (action.result ?? 'done'),
  }
}

/** What drives a character on its own, from the actions the MIS gives it. */
function behaviourOf(entity: MissionEntity, brains: SoldierBrains): Behaviour | undefined {
  const has = (name: string) => entity.actions.some((a) => a.name.toUpperCase() === name)
  if (has('ACBANPE2')) return banpe2Calm(brains)
  // acPatrulla walks its first route (`+0x28` starts at 0).
  if (has('ACPATRULLA') && entity.routes[0]) return patrolRoute(entity.routes[0])
  return undefined
}

/**
 * The behaviours of the `.PATRULLAS` patrols, by token: their members (`TOKEN#n`) in formation
 * order, the corporal first with the patrol's route.
 */
function squads(characters: readonly MissionEntity[]): Map<string, Behaviour> {
  const byPatrol = new Map<string, MissionEntity[]>()
  for (const c of characters) {
    if (!c.formation) continue
    const patrol = c.token.slice(0, c.token.lastIndexOf('#'))
    byPatrol.set(patrol, [...(byPatrol.get(patrol) ?? []), c])
  }
  const out = new Map<string, Behaviour>()
  for (const members of byPatrol.values()) {
    members.sort((a, b) => a.formation!.index - b.formation!.index)
    const corporal = members[0]!
    const behaviours = squadBehaviours(
      members.map((m) => m.token),
      corporal.routes[0],
      corporal.formation!,
    )
    members.forEach((m, i) => out.set(m.token, behaviours[i]!))
  }
  return out
}

/** Its vision organ, with the eyes at its height (`bicho+0x58`, the `.H` of `.VOLCOLISION`). */
function visionOf(entity: MissionEntity): VisionParams | null {
  const vision = entityVision(entity)
  return vision && { ...vision, turn: vision.step, eyes: entity.collision?.h ?? SOLDIER_EYES }
}

/** The ANM a character is drawn with: its first graphic that has one. */
function characterAnim(entity: MissionEntity, anims: Readonly<Record<string, AnmFile>>) {
  return entity.graphics.find((g) => anims[g.anim])?.anim ?? entity.graphics[0]!.anim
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
  /** The commandos, in the order of their portraits: the ones the player selects. */
  commandos: readonly MissionEntity[]
  /** What the mission gives each commando for its verbs, by token (`commandoKit`). */
  kits: ReadonlyMap<string, KitInput>
  /** The objects the world models (`missionObjects`). */
  objects: readonly ObjectInit[]
  /** The commando selected at the start. */
  initial: MissionEntity
  /** Every character, the commandos too: simulated and drawn live (left out of the baked map). */
  characters: readonly MissionEntity[]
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
  /** Takes the camera to centre this map pixel, keeping the zoom. */
  focus(x: number, y: number): void
}

export interface GameSession {
  /** Starts the simulation once the map is built. */
  attach(context: GameSessionContext): void
  /**
   * A tap on the map (CSS px relative to the canvas). With a verb armed, it is the verb's order,
   * wherever it lands. Otherwise: on a commando, selects only that one; on a soldier that sees,
   * shows or hides its vision cone (the game's eye); anywhere else, a walking order for the
   * selected commandos.
   */
  tap(x: number, y: number): void
  /** A long press on the map: on a commando, adds it to the selection. */
  longPress(x: number, y: number): void
  /** The baked map changed: the occluders must be cloned again. */
  invalidateOccluders(): void
  setRouteVisible(visible: boolean): void
  setFootprintsVisible(visible: boolean): void
  /** Shows or hides the characters other than the commandos (the "Entities" layer). */
  setOthersVisible(visible: boolean): void
  destroy(): void
}

/**
 * `speech`: the commandos' voices (null: silent). A commando says its SE line when it is selected
 * alone and its MV line when it is sent walking, as in the game (docs/motor/voces.md).
 */
export function createGameSession(
  app: Application,
  bus: Bus,
  speech: Speech | null = null,
): GameSession {
  // Settings can arrive before the map: kept here, applied on attach.
  const settings = {
    paused: false,
    speed: 1,
    routeVisible: false,
    footprintsVisible: true,
    othersVisible: true,
  }
  let state: {
    context: GameSessionContext
    mesh: NavMesh
    sim: World
    loop: FixedStepLoop
    /** The commandos, in the order of their portraits. */
    commandos: Unit[]
    /** The selected commandos' ids; the last one is the one the status and the camera follow. */
    selected: string[]
    /** Every character's view, in the order of `sim.units`. */
    views: LiveUnitView[]
    /** Every object's view, in the order of `sim.objects`. */
    objectViews: LiveUnitView[]
    /** The characters' views, in draw order. */
    live: Container
    route: RouteOverlay
    footprints: FootprintLayer
    vision: VisionLayer
    /**
     * Whose cone is shown: one soldier at most, as the game's ClassVisionVista keeps a single
     * bicho (`+0x20`). Null: none.
     */
    watched: Unit | null
  } | null = null
  let lastTap: { time: number; x: number; y: number } | null = null
  let lastStatus = 0
  let lastStatusKey = ''
  let lastSquadKey = ''
  let lastVerbsKey = ''
  /**
   * The verb armed in each interface (the game's `ACTUALILUMINADO`): a commando's, by its token,
   * or the multiple one's (MULTIPLE). Changing the selection disarms it.
   */
  const armed = new Map<string, VerbId>()

  /** The one the status and the route overlay follow: the last selected. */
  const primary = (): Unit | null => {
    if (!state) return null
    return state.sim.unit(state.selected[state.selected.length - 1] ?? '') ?? null
  }
  const selectedUnits = (): Unit[] =>
    state ? state.selected.flatMap((id) => state!.sim.unit(id) ?? []) : []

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
  const onSelect = ({ token, add }: { token: string; add: boolean }) => select(token, add)
  bus.on('ui:pause', onPause)
  bus.on('ui:resume', onResume)
  bus.on('ui:sim-speed', onSpeed)
  bus.on('ui:sim-step', onStep)
  bus.on('ui:verb', onVerb)
  bus.on('ui:select', onSelect)

  /** The interface the selection is in: the commando's, or the multiple one. */
  const interfaceKey = () => (state?.selected.length === 1 ? state.selected[0]! : MULTIPLE)

  /** The selection's stack, from the bottom up. */
  const stack = () => verbStack(selectedUnits().flatMap((u) => u.kit ?? []))

  /**
   * A touch on a verb of the stack. An immediate one goes to every selected commando, which runs
   * it if it has it showing: with several, the posture of the last one is for all of them. One with
   * a target is armed, or disarmed if it was.
   */
  function onVerb({ id }: { id: string }) {
    if (!state || !isVerbId(id)) return
    const entry = stack().find((e) => e.id === id)
    if (!entry) return
    const key = interfaceKey()
    if (entry.use === 'immediate') {
      armed.delete(key)
      for (const unit of selectedUnits())
        state.sim.command({ type: 'verb', unit: unit.id, verb: id })
    } else if (armed.get(key) === id) armed.delete(key)
    else armed.set(key, id)
    sendVerbs(true)
  }

  /**
   * A press on a commando, on its portrait or its body: only it (short) or it added (long). The
   * camera travels to it.
   */
  function select(token: string, add: boolean) {
    if (!state) return
    const unit = state.commandos.find((u) => u.id === token)
    if (!unit) return
    const selected = nextSelection(state.selected, token, add)
    // A new selection starts with nothing armed.
    armed.clear()
    state.selected = selected
    state.sim.units.forEach((u, i) => state!.views[i]!.setSelected(selected.includes(u.id)))
    const [x, y] = worldToScreen(unit.x, unit.y, unit.z)
    state.context.focus(x, y - FOCUS_HEIGHT)
    sendSquad(true)
    sendVerbs(true)
    sendStatus(true)
    // The game activates the interface of a lone commando (FUN_005e70a0), whose method 6 says
    // the SE line; with several, the multiple interface's says nothing.
    if (selected.length === 1) speech?.say(unit.id, unit.name, 'SE')
  }

  const onTick = (ticker: Ticker) => {
    if (!state) return
    state.loop.advance(ticker.deltaMS)
    // The lines the commandos said in those ticks (walking, camouflage, the diving suit…).
    for (const { unit, line } of state.sim.takeSaid()) {
      const said = state.sim.unit(unit)
      if (said) speech?.say(said.id, said.name, line)
    }
    // The attached sounds (the diver's), heard from the middle of the screen.
    if (speech) {
      const { camera } = state.context
      const [lx, ly] = screenToWorld(
        ...camera.screenToWorld(camera.viewWidth / 2, camera.viewHeight / 2),
      )
      speech.attach(
        [...state.sim.units, ...state.sim.objects].flatMap((u) =>
          u.sound ? [{ id: u.id, effect: u.sound, dx: u.x - lx, dy: u.y - ly }] : [],
        ),
      )
    }
    const water = state.sim.water
    // The game shows the texture as it is in the WAD until the first tick redraws it.
    if (water && state.context.water && state.loop.tick > 0) {
      const drift = waterDrift(water)
      state.context.water.layer.draw(water.phase, drift.x, drift.y)
    }
    const { sim, views, objectViews, live, loop } = state
    sim.units.forEach((unit, i) => views[i]!.update(unit, loop.alpha))
    updateObjects(sim, objectViews, loop.alpha)
    sortLive([...views, ...objectViews], live)
    const unit = primary()
    if (unit) state.route.update(unit)
    state.footprints.update(state.sim.footprints?.pools ?? [])
    state.vision.update(state.watched)
    sendStatus(false)
    sendSquad(false)
    sendVerbs(false)
  }

  /** The selection's verb stack: sent when it changes (selection, posture, counters, armed). */
  function sendVerbs(force: boolean) {
    if (!state) return
    const current = armed.get(interfaceKey())
    const verbs: VerbEntry[] = stack().map((e) => ({
      id: e.id,
      icon: `IT_${e.id}`,
      count: e.count,
      armed: e.id === current,
      kind: e.use,
    }))
    const key = JSON.stringify(verbs)
    if (!force && key === lastVerbsKey) return
    lastVerbsKey = key
    bus.emit('engine:verbs', verbs)
  }

  /** The commandos' portraits: sent when one of them changes (selection, energy, posture). */
  function sendSquad(force: boolean) {
    if (!state) return
    const { selected } = state
    const squad: SquadMember[] = state.commandos.map((u) => ({
      token: u.id,
      name: u.name.toUpperCase(),
      energy: u.energy?.current ?? 0,
      maxEnergy: u.energy?.max ?? 0,
      selected: selected.includes(u.id),
      crouched: u.crouched,
    }))
    const key = JSON.stringify(squad)
    if (!force && key === lastSquadKey) return
    lastSquadKey = key
    bus.emit('engine:squad', squad)
  }

  /**
   * Map pixel → world: first on the ground (z = 0), then once more at the height of the sector
   * found there.
   */
  function groundPoint(mx: number, my: number): [number, number] {
    let [wx, wy] = screenToWorld(mx, my)
    const sector = state ? locate(state.mesh, wx, wy) : -1
    if (state && sector >= 0) {
      const z = sectorZ(state.mesh.sectors[sector]!, wx, wy)
      if (z !== 0) [wx, wy] = screenToWorld(mx, my, z)
    }
    return [wx, wy]
  }

  /** The objects on the map are drawn; the carried ones, and the ones not shown yet, are not. */
  function updateObjects(sim: World, objectViews: readonly LiveUnitView[], alpha: number) {
    sim.objects.forEach((o, i) => {
      const view = objectViews[i]!
      view.root.visible = o.shown && o.holder === null
      if (view.root.visible) view.update(o, alpha)
    })
  }

  /**
   * Puts the views shown in draw order, the hidden ones after them (only touches the container if
   * it changed).
   */
  function sortLive(all: readonly LiveUnitView[], live: Container) {
    const views = all.filter((v) => v.root.visible)
    const volumes = views.map((v) => v.sortable)
    if (volumes.some((v) => v === null)) return
    const order = liveOrder(volumes as NonNullable<(typeof volumes)[number]>[])
    order.forEach((index, at) => {
      const root = views[index]!.root
      if (live.getChildIndex(root) !== at) live.setChildIndex(root, at)
    })
  }

  function sendStatus(force: boolean) {
    const unit = primary()
    if (!state || !unit) return
    const { loop, mesh } = state
    const now = performance.now()
    const mode = World.mode(unit)
    const moving = unit.path.length > 0 || unit.transition !== null
    const verb = verbReport(unit.verb)
    const key = `${unit.id}|${mode}|${moving}|${unit.crouched}|${loop.paused}|${loop.speed}|${unit.sector}|${JSON.stringify(verb)}`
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
      verb,
    }
    bus.emit('engine:unit-status', status)
  }

  return {
    attach(context) {
      if (state) return
      const { anims } = context
      const characters = [
        ...context.characters,
        ...context.commandos.filter((c) => !context.characters.includes(c)),
      ]
      const mesh = buildNavMesh(context.sec)
      // MAPA0000 has no `.GESTORMAPDRAW` block: the game's default capacity.
      const ground = footprintGround(
        mesh,
        context.polygons,
        DEFAULT_FOOTPRINT_CAPACITY,
        worldToScreen,
      )
      // Shared by every soldier's brain, as the game's object of the world.
      const brains = new SoldierBrains()
      const patrols = squads(characters)
      const sim = new World(
        mesh,
        characters.map((character) => {
          const anim = characterAnim(character, anims)
          return {
            id: character.token,
            anim,
            x: character.position![0],
            y: character.position![1],
            angle: character.angle,
            sequences: anims[anim] ? sequenceTable(anims[anim]) : {},
            radius: character.collisionRadius,
            height: character.collision?.h,
            behaviour: patrols.get(character.token) ?? behaviourOf(character, brains),
            name: character.name,
            leavesFootprints: carriesAcPisar(character),
            vision: visionOf(character),
            watch: entityWatch(character),
            kit: context.kits.get(character.token) ?? null,
          }
        }),
        {
          footprints: ground,
          obstacles: obstaclesFromVol(context.obstacles),
          water: context.water?.params,
          objects: context.objects.map((o) => {
            const anm = anims[o.anim]
            return { ...o, sequences: anm ? sequenceTable(anm) : {} }
          }),
        },
      )
      const commandos = context.commandos.map((c) => sim.units[characters.indexOf(c)]!)
      const selected = [context.initial.token]
      speech?.prepare(commandos.map((u) => u.name))
      const loop = new FixedStepLoop(() => sim.step())
      loop.paused = settings.paused
      loop.speed = settings.speed
      const views = characters.map((character, i) => {
        const anim = characterAnim(character, anims)
        const view = new LiveUnitView(
          anim,
          anims[anim],
          context.elemSheet,
          context.occluders,
          character.collisionRadius,
          selected.includes(character.token),
        )
        if (!commandos.includes(sim.units[i]!)) view.root.visible = settings.othersVisible
        return view
      })
      const objectViews = sim.objects.map(
        (o) =>
          new LiveUnitView(o.anim, anims[o.anim], context.elemSheet, context.occluders, o.radius, false),
      )
      const live = new Container({ label: 'characters' })
      live.addChild(...views.map((v) => v.root), ...objectViews.map((v) => v.root))
      const route = new RouteOverlay(mesh)
      route.setVisible(settings.routeVisible)
      const footprints = new FootprintLayer()
      footprints.setVisible(settings.footprintsVisible)
      // Over the whole baked map, under the characters; it draws again the map items in front.
      const vision = new VisionLayer(app.renderer, mesh, context.occluders)
      vision.setVisible(settings.othersVisible)
      context.addToGround(footprints.view)
      context.addToMap(route.view)
      context.addToMap(live)
      // Each layer goes right over the baked map, under the ones added before.
      context.addToMap(vision.view)
      state = {
        context,
        mesh,
        sim,
        loop,
        commandos,
        selected,
        views,
        objectViews,
        live,
        route,
        footprints,
        vision,
        watched: null,
      }
      sim.units.forEach((u, i) => views[i]!.update(u, 1))
      updateObjects(sim, objectViews, 1)
      sortLive([...views, ...objectViews], live)
      app.ticker.add(onTick)
      sendSquad(true)
      sendVerbs(true)
      sendStatus(true)
    },

    tap(x, y) {
      if (!state) return
      const { camera } = state.context
      const [mx, my] = camera.screenToWorld(x, y)
      const { commandos } = state

      // A verb armed: this tap is its order, for every selected commando, and it is disarmed. It
      // aims at the point, and at the character there if any (the first-aid kit on a commando),
      // or at the object on the map there (the hand on the decoy).
      const verb = armed.get(interfaceKey())
      if (verb) {
        lastTap = null
        armed.delete(interfaceKey())
        const [wx, wy] = groundPoint(mx, my)
        const hit = unitAt(
          state.sim.units,
          mx,
          my,
          (u) => commandos.includes(u) || settings.othersVisible,
        )
        const object = unitAt(
          state.sim.objects,
          mx,
          my,
          (o) => o.shown && o.holder === null,
          OBJECT_PICK_HEIGHT,
        )
        const target = { x: wx, y: wy, unit: hit?.id ?? null, object: object?.id ?? null }
        for (const unit of selectedUnits())
          state.sim.command({ type: 'verb', unit: unit.id, verb, target })
        sendVerbs(true)
        return
      }

      // A commando: selects only that one. Not an order, nor half a double tap.
      const commando = unitAt(commandos, mx, my)
      if (commando) {
        lastTap = null
        select(commando.id, false)
        return
      }

      // The eye: a soldier that sees, shown on the map. The same one again hides its cone,
      // another one takes its place (the game keeps one). Not an order, nor half a double tap.
      const seer = settings.othersVisible
        ? unitAt(state.sim.units, mx, my, (u) => u.vision !== null && !commandos.includes(u))
        : null
      if (seer) {
        state.watched = state.watched === seer ? null : seer
        lastTap = null
        return
      }

      const now = performance.now()
      const run =
        lastTap !== null &&
        now - lastTap.time <= DOUBLE_TAP_MS &&
        Math.hypot(x - lastTap.x, y - lastTap.y) <= DOUBLE_TAP_PX
      lastTap = run ? null : { time: now, x, y }

      const [wx, wy] = groundPoint(mx, my)
      // Every selected commando to the same point, as the game's multiple selection does
      // (ClassSubInterfaceMultiple sends each one the same MSGA_MULTIPLEACTUASOBREPUNTO).
      // Each one that starts to walk says its MV line (the world asks for it); as only one voice
      // sounds at a time, the first one talks for all.
      for (const unit of selectedUnits())
        state.sim.command({ type: 'moveTo', unit: unit.id, x: wx, y: wy, run })
    },

    longPress(x, y) {
      if (!state) return
      const [mx, my] = state.context.camera.screenToWorld(x, y)
      const commando = unitAt(state.commandos, mx, my)
      if (!commando) return
      lastTap = null
      select(commando.id, true)
    },

    invalidateOccluders() {
      for (const view of [...(state?.views ?? []), ...(state?.objectViews ?? [])]) view.invalidate()
      state?.vision.invalidate()
    },

    setOthersVisible(visible) {
      settings.othersVisible = visible
      state?.views.forEach((view, i) => {
        if (!state!.commandos.includes(state!.sim.units[i]!)) view.root.visible = visible
      })
      state?.vision.setVisible(visible)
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
      bus.off('ui:verb', onVerb)
      bus.off('ui:select', onSelect)
      if (!state) return
      app.ticker.remove(onTick)
      for (const view of [...state.views, ...state.objectViews]) view.destroy()
      state.live.destroy()
      state.route.view.destroy()
      state.footprints.destroy()
      state.vision.destroy()
      state = null
    },
  }
}

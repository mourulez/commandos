// Gameplay on top of the map viewer: the simulation, driven by the Pixi ticker, the bus and taps on
// the map; the commandos the player selects and gives orders to. The simulation never sees Pixi or
// the clock: this module feeds it real time and orders, and draws what it says.

import { Container, type Application, type Spritesheet, type Ticker } from 'pixi.js'

import type { Speech } from '@/audio/speech'
import {
  SIM_SPEEDS,
  type Bus,
  type CodeReport,
  type SimStatus,
  type SquadMember,
  type UnitStatus,
  type VerbEntry,
  type VerbReport,
  type WatchedReport,
  type WeaponState,
} from '@/bridge/bus'
import type { AnmFile } from '@/formats/anm'
import { BODY_ON_BACK, type MissionEntity } from '@/formats/entities'
import type { MissionSensors } from '@/formats/alarm'
import type { MissionGoals } from '@/formats/mission'
import type { VolPoly } from '@/formats/vol'
import { SECTOR_TYPES, type SecFile } from '@/formats/sec'
import { TICKS_PER_SECOND } from '@/sim/constants'
import type { GroundPolygon } from '@/sim/footprints'
import { FixedStepLoop } from '@/sim/loop'
import type { NavMesh } from '@/sim/nav/navMesh'
import { seatPose, type SeatParams } from '@/sim/craft'
import { FLAME, type DestructibleInit, type TileSwap } from '@/sim/destructible'
import { LADDER_DRAW_RADIUS } from '@/sim/ladder'
import { CRATER, explosionSort, type ObjectInit, type WorldObject } from '@/sim/objects'
import { SIREN_SOUND } from '@/sim/sound'
import { shakeAmplitude, shakeOffset } from '@/sim/shake'
import { turretFacing } from '@/sim/turret'
import type { VerbAction } from '@/sim/verbAction'
import { isVerbId, verbStack, type KitInput, type VerbId } from '@/sim/verbs'
import type { WakeState } from '@/sim/wake'
import { waterDrift, type WaterParams } from '@/sim/water'
import {
  BLOOD,
  GRAPPLE,
  GUN_STATE,
  isGunVerb,
  World,
  type Command,
  type HouseInit,
  type Unit,
} from '@/sim/world'
import type { Camera } from '../map/camera'
import { entitySortable } from '../map/entityPose'
import { liveOrder } from '../map/liveOrder'
import { screenToWorld, worldToScreen } from '../map/projection'
import type { SortablePoly } from '../map/sortPolys'
import { FlameLayer } from './flameLayer'
import { FlashLayer } from './flashLayer'
import { FootprintLayer } from './footprintLayer'
import { GroundMarkLayer } from './groundMarkLayer'
import { groundPick } from './groundPick'
import { LiveEffects } from './liveEffects'
import { LiveUnitView, type LiveScenery, type OccluderSource } from './liveUnitView'
import { mapPositions, missionReport, objectiveStatus } from './missionReport'
import { characterAnim, createMissionWorld, sceneryFrame } from './missionWorld'
import { NoiseOverlay } from './noiseOverlay'
import { RouteOverlay } from './routeOverlay'
import { nextSelection, withoutHeld } from './selection'
import { TapMarkLayer } from './tapMarkLayer'
import { Scope, scopeOut } from './scope'
import { ScopeLayer } from './scopeLayer'
import { gunMarkHolds, shotMarks, type TapCursor } from './tapMarks'
import {
  elementAt,
  eyeAt,
  hasWeaponOut,
  housePicks,
  ladderPick,
  objectAt,
  weaponOut,
  selectionBoxOf,
  shotOrders,
  targetAt,
  unitAt,
  type BoxOf,
  type HousePick,
} from './unitPick'
import { VisionLayer } from './visionLayer'
import { WakeLayer } from './wakeLayer'

/** A second tap within this time and distance (CSS px) of the first is a double tap: run. */
const DOUBLE_TAP_MS = 350
const DOUBLE_TAP_PX = 40
/** How often the UI gets the unit's status when nothing important changed. */
const STATUS_INTERVAL_MS = 100
/** How far above the feet the camera centres a commando (map pixels): about the middle of it. */
const FOCUS_HEIGHT = 20

/**
 * The raft's `.RENDERVOL` height (ZODIAC.MAC: a cylinder R 30, H 0.01): what it is sorted with,
 * and how far over it its passengers are drawn, so that they go in front.
 */
const RAFT_DRAW_HEIGHT = 0.01
/** The key of the interface a verb is armed in when several are selected. */
const MULTIPLE = 'MULTIPLE'

/** ClassAUDisparar's state, as the debug panel shows it; null without the weapon out. */
function weaponState(unit: Unit): WeaponState | null {
  const action = unit.verb
  if (!action?.weapon || !hasWeaponOut(unit)) return null
  if (action.weapon.drawing > 0) return 'drawing'
  if (action.state === GUN_STATE.aiming) return 'aiming'
  if (action.state === GUN_STATE.burst) return 'burst'
  if (action.state === GUN_STATE.cooling) return 'cooling'
  return 'out'
}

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
  /** The houses (`missionHouses`): a patrol goes into any; a commando, into the houses. */
  houses: readonly HouseInit[]
  /** What an explosion destroys (`missionRuins`). */
  destructibles: readonly DestructibleInit[]
  /** What the mission asks for (`mission.json`). Without it, nothing wins or loses it. */
  goals?: MissionGoals
  /** The zones' sensors of the alarm (`entities.json`). */
  sensors?: MissionSensors
  /** The VOL polygons: where the flames of what burns are. */
  volPolys: readonly VolPoly[]
  /** Swaps the map's tiles for the ruins' (`.CAMBIATILES`) and bakes the map again. */
  swapTiles(swaps: readonly TileSwap[]): void
  /** The commando selected at the start. */
  initial: MissionEntity
  /** Every character, the commandos too: simulated and drawn live (left out of the baked map). */
  characters: readonly MissionEntity[]
  /** Every entity of the mission: the objects' `.BOXSELECCIONREL` is read from theirs. */
  entities: readonly MissionEntity[]
  /** The scenery that plays a loop (`animatedScenery`): drawn live, left out of the baked map. */
  scenery: readonly MissionEntity[]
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
  /** Everything drawn in map pixels, the live layers too: what the sniper's lens shows. */
  map: Container
  /** Where what is drawn in screen pixels, over the map, goes (the sniper's lens). */
  addToScreen(layer: Container): void
  /** Takes the camera to centre this map pixel, keeping the zoom. */
  focus(x: number, y: number): void
  /** Moves the whole map by these map pixels (the shake; 0, 0 puts it back). */
  shake?(dx: number, dy: number): void
}

export interface GameSession {
  /** Builds the world, reports the initial UI state and prepares sounds and cursors. */
  attach(context: GameSessionContext): Promise<void>
  /** Called once the whole mission, including the interface, is ready. */
  start(): void
  /**
   * A tap on the map (CSS px relative to the canvas). With a verb armed, it is the verb's order,
   * wherever it lands. With the pistol out (any selected commando), it is a shot from each of them
   * at whoever or whatever is under it, or at the ground. Otherwise: on a commando, selects only that one; on a soldier that sees,
   * shows or hides its vision cone (the game's eye); anywhere else, a walking order for the
   * selected commandos. With the sniper's rifle out, the taps are all its lens' (scope.ts).
   */
  tap(x: number, y: number): void
  /** A long press on the map: on a commando, adds it to the selection. */
  longPress(x: number, y: number): void
  /** A finger goes down there (CSS px relative to the canvas): whether it takes the sniper's lens. */
  takeScope(x: number, y: number): boolean
  /** The finger that took the lens has moved (CSS px). */
  dragScope(dx: number, dy: number): void
  /** The baked map changed: the occluders must be cloned again. */
  invalidateOccluders(): void
  setRouteVisible(visible: boolean): void
  /** Shows or hides the noises of the last ticks and who hears them (the "noises" layer). */
  setNoisesVisible(visible: boolean): void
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
    noisesVisible: false,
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
    /** The animated scenery: what it is, where it stands and its frame, and its view. */
    scenery: { entity: MissionEntity; drawn: LiveScenery; view: LiveUnitView }[]
    /** The characters' views, in draw order. */
    live: Container
    route: RouteOverlay
    noises: NoiseOverlay
    footprints: FootprintLayer
    /** The holes the explosions leave. */
    craters: GroundMarkLayer
    /** The pools of blood under the bodies. */
    blood: GroundMarkLayer
    /** The shots' muzzle flashes and dust. */
    flashes: FlashLayer
    /** The flames of what burns. */
    flames: FlameLayer
    /** The debris and the vehicles' flames, sorted with the characters. */
    effects: LiveEffects
    /** The shake's move on the last frame drawn. */
    shaken: [number, number]
    /** How many of the world's tile swaps the map has had. */
    swapped: number
    /** The boats' wakes, and the systems it draws. */
    wakes: { layer: WakeLayer; systems: WakeState[] }
    /** The marks of the taps that climb, use something or cannot shoot there (tapMarks.ts). */
    tapMark: TapMarkLayer
    /** The box a tap takes each character and object with, as it is drawn (unitPick.ts). */
    boxes: { units: BoxOf<Unit>; objects: BoxOf<WorldObject> }
    /** The houses a tap finds (`housePicks`). */
    houses: readonly HousePick[]
    vision: VisionLayer
    /** The sniper's lens, on the screen while the rifle is out. */
    scope: ScopeLayer
    /**
     * Whose cone is shown: one soldier at most, as the game's ClassVisionVista keeps a single
     * bicho (`+0x20`). Null: none.
     */
    watched: Unit | null
  } | null = null
  const scope = new Scope()
  let lastTap: { time: number; x: number; y: number } | null = null
  let lastStatus = 0
  let lastStatusKey = ''
  let lastWatched = 0
  let lastSim = 0
  let lastSimKey = ''
  let lastWatchedKey = ''
  let lastSquadKey = ''
  let lastVerbsKey = ''
  let lastObjectivesKey = ''
  let lastCode: CodeReport | null = null
  let lastAlarm: boolean | null = null
  /**
   * The verb armed in each interface (the game's `ACTUALILUMINADO`): a commando's, by its token,
   * or the multiple one's (MULTIPLE). Changing the selection disarms it.
   */
  const armed = new Map<string, VerbId>()
  /** The simulation tick in which the last armed verb got its target: it runs in the next one. */
  let orderedAt = -1
  /** The commandos a patrol held in the last tick. */
  let heldBefore: string[] = []

  /** The one the status and the route overlay follow: the last selected. */
  const primary = (): Unit | null => {
    if (!state) return null
    return state.sim.unit(state.selected[state.selected.length - 1] ?? '') ?? null
  }
  const selectedUnits = (): Unit[] =>
    state ? state.selected.flatMap((id) => state!.sim.unit(id) ?? []) : []

  /** Marks a tap at map pixel (`mx`, `my`) that starts `units`' action on `target` (tapMarks.ts). */
  const markTap = (
    cursor: TapCursor,
    mx: number,
    my: number,
    units: readonly string[],
    target: string | null,
  ) => state?.tapMark.marks.add(cursor, mx, my, units, target, performance.now(), state.loop.tick)

  const onPause = () => {
    settings.paused = true
    if (state) state.loop.paused = true
    sendSim(true)
  }
  const onResume = () => {
    settings.paused = false
    if (state) state.loop.paused = false
    sendSim(true)
  }
  const onSpeed = ({ multiplier }: { multiplier: number }) => {
    settings.speed = (SIM_SPEEDS as readonly number[]).includes(multiplier) ? multiplier : 1
    if (state) state.loop.speed = settings.speed
    sendSim(true)
  }
  const onStep = () => {
    if (!state) return
    state.loop.stepOnce()
    sendSim(true)
    sendStatus(true)
  }
  const onSelect = ({ token, add }: { token: string; add: boolean }) => select(token, add)
  bus.on('ui:pause', onPause)
  bus.on('ui:resume', onResume)
  bus.on('ui:sim-speed', onSpeed)
  bus.on('ui:sim-step', onStep)
  bus.on('ui:verb', onVerb)
  bus.on('ui:select', onSelect)
  const onMapPositions = () => {
    if (!state) return
    const { sim, commandos, context } = state
    const { mapWidth, mapHeight } = context.camera
    const ids = commandos.map((u) => u.id)
    bus.emit('engine:map-positions', mapPositions(sim, ids, context.goals, mapWidth, mapHeight))
  }
  bus.on('ui:map-positions', onMapPositions)

  /** The interface the selection is in: the commando's, or the multiple one. */
  const interfaceKey = () => (state?.selected.length === 1 ? state.selected[0]! : MULTIPLE)

  /** The selection's stack, from the bottom up. */
  const stack = () => verbStack(selectedUnits().flatMap((u) => u.kit ?? []))

  /**
   * A touch on a verb of the stack. An immediate one goes to every selected commando, which runs
   * it if it has it showing: with several, the posture of the last one is for all of them; so
   * does a held one (the pistol: drawn, or put away if it was out). One with a target is armed,
   * or disarmed if it was.
   */
  function onVerb({ id }: { id: string }) {
    if (!state || !isVerbId(id)) return
    const entry = stack().find((e) => e.id === id)
    if (!entry) return
    const key = interfaceKey()
    if (entry.use === 'immediate' || entry.use === 'held') {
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
    // A dead commando cannot be selected.
    if (!unit || unit.death) return
    const selected = withoutHeld(nextSelection(state.selected, token, add), isHeld)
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
    if (selected.length === 1 && selected[0] === token) speech?.say(unit.id, unit.name, 'SE')
  }

  const onTick = (ticker: Ticker) => {
    if (!state) return
    state.loop.advance(ticker.deltaMS)
    // The lines the commandos said in those ticks (walking, camouflage, the diving suit…).
    for (const { unit, line } of state.sim.takeSaid()) {
      const said = state.sim.unit(unit)
      if (said) speech?.say(said.id, said.name, line)
    }
    // The sounds the world plays (the barrel's, with no place; an explosion, a trap, at theirs)
    // and the attached ones (the diver's, the decoy's, a bomb's tick-tock, the vehicles' motors),
    // heard from the middle of the screen.
    const played = state.sim.takeSounds()
    if (speech) {
      const { camera } = state.context
      const [lx, ly] = screenToWorld(
        ...camera.screenToWorld(camera.viewWidth / 2, camera.viewHeight / 2),
      )
      for (const { effect, volume, at } of played)
        speech.effect(effect, volume, at && { dx: at[0] - lx, dy: at[1] - ly })
      const { siren } = state.sim
      speech.attach([
        ...[...state.sim.units, ...state.sim.objects, ...state.sim.destructibles].flatMap((u) => [
          ...(u.sound ? [{ id: u.id, ...u.sound, dx: u.x - lx, dy: u.y - ly }] : []),
          // A turret's burst (the boat's METL), apart from its motor.
          ...('gunSound' in u && u.gunSound
            ? [{ id: `${u.id}:gun`, ...u.gunSound, dx: u.x - lx, dy: u.y - ly }]
            : []),
        ]),
        // The siren has no place: as loud wherever the camera is.
        ...(siren.sounding
          ? [{ id: SIREN_SOUND, effect: SIREN_SOUND, volume: siren.volume, dx: 0, dy: 0 }]
          : []),
      ])
    }
    const water = state.sim.water
    // The game shows the texture as it is in the WAD until the first tick redraws it.
    if (water && state.context.water && state.loop.tick > 0) {
      const drift = waterDrift(water)
      state.context.water.layer.draw(water.phase, drift.x, drift.y)
    }
    const { sim, views, objectViews, scenery, live, loop } = state
    dropTheDead()
    noticeTheHeld()
    // The ruins the world has swapped in since the last frame.
    if (sim.tileSwaps.length > state.swapped) {
      state.context.swapTiles(sim.tileSwaps.slice(state.swapped))
      state.swapped = sim.tileSwaps.length
    }
    const lit = state.flames.update(sim.destructibles)
    // A flash comes out of a character or, the machine-gun nest's, out of an object.
    state.flashes.update(
      sim.flashes,
      loop.tick,
      (id) => sim.unit(id)?.anim ?? sim.object(id)?.anim ?? null,
      sim.dusts,
    )
    const effects = state.effects.update(sim.debris, sim.flashes, loop.tick, loop.alpha)
    // The marks first: a commando with one shows no destination marker.
    state.tapMark.update(performance.now(), loop.tick, (id, mark) => {
      const unit = sim.unit(id)
      if (!unit || unit.death) return false
      const gun = gunMarkHolds(
        mark.cursor,
        weaponOut(unit),
        state!.selected.includes(id),
        sim.firing(id),
      )
      if (gun !== null) return gun
      return mark.cursor === 'USAR' ? sim.usingElement(id) === mark.target : !!unit.kit?.climbing
    })
    updateUnits(sim, views, loop.alpha)
    updateObjects(sim, objectViews, loop.alpha, state.context.anims)
    state.craters.update(sim.craters, loop.tick)
    state.blood.update(sim.bloodPools, loop.tick)
    updateScenery(scenery, loop.tick, state.context.anims)
    // A house's debris go into the order after the rest (FUN_00622c50 → FUN_006220a0).
    sortLive(
      [
        ...views,
        ...objectViews,
        ...scenery.map((s) => s.view),
        ...effects.shown,
        ...lit,
        ...effects.late,
      ],
      live,
    )
    // The shake: a new random move on every frame drawn while it runs (OURS: the whole map, the
    // game moves each piece by its own; and none while paused).
    const amplitude = loop.paused ? 0 : shakeAmplitude(sim.shake)
    const [dx, dy] = shakeOffset(amplitude, Math.random)
    if (dx !== state.shaken[0] || dy !== state.shaken[1]) {
      state.shaken = [dx, dy]
      state.context.shake?.(dx, dy)
    }
    const unit = primary()
    if (unit) state.route.update(unit)
    state.noises.update(sim)
    state.footprints.update(state.sim.footprints?.pools ?? [])
    state.wakes.layer.update(state.wakes.systems)
    // The cone in the alert colours while its soldier sees a commando (OURS).
    const watched = state.watched
    const alert =
      watched?.sight?.seen.some((id) => {
        const seen = sim.unit(id)
        return seen?.side === 2 && !seen.death
      }) ?? false
    state.vision.update(watched, alert)
    updateScope()
    sendSim(false)
    sendStatus(false)
    sendWatched(false)
    sendSquad(false)
    sendVerbs(false)
    sendObjectives(false)
    sendAlarm(false)
    // The last thing: whoever hears it may stop the game.
    for (const notice of sim.takeNotices()) bus.emit('engine:mission', missionReport(notice))
  }

  /** Those of the selected whose rifle is out: the lens is theirs. */
  const snipers = (): Unit[] => selectedUnits().filter(scopeOut)

  /**
   * Whether a verb with a target hides the lens: while it is armed and, once its order is given,
   * until the tick that runs it, which puts the rifle away.
   */
  const scopeHidden = () => armed.has(interfaceKey()) || (state?.loop.tick ?? 0) <= orderedAt

  /** A shot of `shooters`' weapons at map pixel (`mx`, `my`): at whoever or whatever is there. */
  function shotsAt(shooters: readonly Unit[], mx: number, my: number): Command[] {
    if (!state || shooters.length === 0) return []
    return shotOrders(
      shooters,
      state.sim.units,
      state.sim.objects,
      mx,
      my,
      groundPoint(mx, my),
      state.boxes,
      (u) => state!.commandos.includes(u) || settings.othersVisible,
    )
  }

  /**
   * The lens on this frame: whether it is there, and red if what is under its centre cannot be
   * shot from where the sniper is. It orders nothing. The last thing: it draws the map again.
   */
  function updateScope() {
    if (!state) return
    const { sim, context } = state
    const { camera } = context
    const shooters = scopeHidden() ? [] : snipers()
    scope.update(shooters.length > 0, {
      width: camera.viewWidth,
      height: camera.viewHeight,
      zoom: camera.zoom,
    })
    if (scope.shown)
      scope.blocked = shotsAt(shooters, ...camera.screenToWorld(scope.x, scope.y)).every(
        (o) => o.type === 'verb' && o.target && sim.weaponBlocked(o.unit, o.target) !== null,
      )
    state.scope.update(scope, camera, state.shaken)
  }

  /**
   * A tap with the lens out (OURS, scope.ts): off it, the lens goes there; twice on it, a shot at
   * what its centre shows, chosen now. A red one does not shoot (decided by the user), even if
   * the target would come into line while he turns: he says his IM, as in the game on a click
   * where he cannot. Cooling down, the click is lost there without a word; in a vehicle, always.
   */
  function tapScope(shooters: readonly Unit[], x: number, y: number) {
    if (!state) return
    const { sim, context } = state
    const did = scope.tap(x, y, performance.now())
    if (did === 'refused') {
      const unit = shooters.find((u) => sim.weaponReady(u.id) && !u.aboard)
      if (unit) speech?.say(unit.id, unit.name, 'IM')
    }
    if (did !== 'fire') return
    const [mx, my] = context.camera.screenToWorld(scope.x, scope.y)
    for (const order of shotsAt(shooters, mx, my)) sim.command(order)
  }

  /**
   * The commandos that have started to die leave the selection; a dead commando gets no orders,
   * and its verbs go with it.
   */
  function dropTheDead() {
    if (!state) return
    keepSelected(state.selected.filter((id) => !state!.sim.unit(id)?.death))
  }

  /** What is left of the selection. */
  function keepSelected(left: string[]) {
    if (!state || left.length === state.selected.length) return
    state.selected = left
    armed.clear()
    state.sim.units.forEach((u, i) => state!.views[i]!.setSelected(left.includes(u.id)))
    sendSquad(true)
    sendVerbs(true)
  }

  /** Whether a patrol holds the commando, for the interface (`Custody.held`). */
  const isHeld = (id: string) => state?.sim.unit(id)?.custody.held ?? false

  /**
   * A commando just detained lets go of the verb it was asking a target for (FUN_005dff80, once),
   * and is in no group.
   */
  function noticeTheHeld() {
    if (!state) return
    const held = state.commandos.filter((u) => u.custody.held).map((u) => u.id)
    for (const id of held) if (!heldBefore.includes(id)) armed.delete(id)
    heldBefore = held
    keepSelected(withoutHeld(state.selected, isHeld))
  }

  /**
   * The characters: a body carried on a back is not drawn by itself (it is in its holder's
   * container); the one carrying it draws it on its back.
   */
  function updateUnits(sim: World, views: readonly LiveUnitView[], alpha: number) {
    sim.units.forEach((unit, i) => {
      const view = views[i]!
      // Carried on a back, or in a house.
      if (unit.holder !== null || unit.house !== null) {
        view.root.visible = false
        return
      }
      // In a vehicle: drawn on its seat, if the seat is drawn (acVehDescubierto, FUN_0053b800).
      if (unit.aboard) {
        const o = sim.object(unit.aboard.craft)
        const seat = o?.craft?.seats[unit.aboard.seat]
        view.root.visible = !!(o && seat?.drawn)
        if (!o || !seat?.drawn) return
        view.setRiding(false)
        view.update(seated(unit, o, seat), alpha)
        return
      }
      if (!view.root.visible && (state!.commandos.includes(unit) || settings.othersVisible))
        view.root.visible = true
      view.setRiding(unit.grapple?.state === GRAPPLE.carrying)
      const turret = unit.turret
      view.setTurret(
        turret && {
          sequence: turret.sequence,
          angle: turretFacing(turret),
          position: turret.position,
        },
      )
      view.update(unit, alpha, sim.destinationZ(unit), !state!.tapMark.marks.has(unit.id))
    })
  }

  /**
   * A passenger as it is drawn: on its seat of the vehicle (`seatPose`), facing as the seat does,
   * just over the raft's flat volume (so that it is sorted in front of it), with its own frame.
   */
  function seated(unit: Unit, o: WorldObject, seat: SeatParams): LiveScenery {
    const now = seatPose(seat, o.x, o.y, o.angle)
    const before = seatPose(seat, o.prevX, o.prevY, o.angle)
    const lift = seat.entry[2] + RAFT_DRAW_HEIGHT
    return {
      id: unit.id,
      x: now.x,
      y: now.y,
      z: o.z + lift,
      prevX: before.x,
      prevY: before.y,
      prevZ: o.prevZ + lift,
      angle: now.angle,
      sequence: unit.sequence,
      frame: unit.frame,
      height: unit.height,
    }
  }

  /** The selection's verb stack: sent when it changes (selection, posture, counters, armed). */
  function sendVerbs(force: boolean) {
    if (!state) return
    const current = armed.get(interfaceKey())
    const lead = primary()
    const verbs: VerbEntry[] = stack().map((e) => ({
      id: e.id,
      icon: `IT_${e.id}`,
      count: e.count,
      // A held verb shows while it runs (the pistol out), as an armed one.
      armed: e.use === 'held' ? lead?.kit?.running === e.id : e.id === current,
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

  /** Map pixel → world: the ground drawn there (`groundPick`). */
  function groundPoint(mx: number, my: number): [number, number] {
    if (!state) return screenToWorld(mx, my)
    const { x, y } = groundPick(state.mesh, mx, my)
    return [x, y]
  }

  /**
   * The objects on the map are drawn; the carried ones, the ones not shown yet and the bombs whose
   * explosion is over are not. An exploding bomb or barrel is drawn with its explosion's ANM and
   * sorted with the volume its explosion gives it (`explosionSort`).
   */
  function updateObjects(
    sim: World,
    objectViews: readonly LiveUnitView[],
    alpha: number,
    anims: GameSessionContext['anims'],
  ) {
    sim.objects.forEach((o: WorldObject, i) => {
      const view = objectViews[i]!
      // A ladder without a graphic (the macro ESCALA) is painted on the map.
      view.root.visible = o.shown && o.holder === null && !o.removed && o.anim !== ''
      if (!view.root.visible) return
      if (view.animName !== o.anim) view.setAnim(o.anim, anims[o.anim])
      const sort = explosionSort(o)
      if (sort) {
        view.sortHeight = sort.height
        view.sortRadius = sort.radius
      }
      view.update(o, alpha)
    })
  }

  /** The animated scenery on the frame of its loop at the simulation's `tick`: it stops with it. */
  function updateScenery(
    scenery: NonNullable<typeof state>['scenery'],
    tick: number,
    anims: GameSessionContext['anims'],
  ) {
    for (const { entity, drawn, view } of scenery) {
      drawn.frame = sceneryFrame(entity, anims, tick)
      if (view.root.visible) view.update(drawn, 1)
    }
  }

  /**
   * Puts the views shown in draw order, the hidden ones after them (only touches the container if
   * it changed).
   */
  function sortLive(
    all: readonly { root: Container; sortable: SortablePoly | null }[],
    live: Container,
  ) {
    const views = all.filter((v) => v.root.visible)
    const volumes = views.map((v) => v.sortable)
    if (volumes.some((v) => v === null)) return
    const order = liveOrder(volumes as NonNullable<(typeof volumes)[number]>[])
    order.forEach((index, at) => {
      const root = views[index]!.root
      if (live.getChildIndex(root) !== at) live.setChildIndex(root, at)
    })
  }

  /**
   * The last selected commando, for the interface and the debug panel; null once none is
   * selected (the dead leave the selection), so that nothing stale is shown.
   */
  function sendStatus(force: boolean) {
    if (!state) return
    const unit = primary()
    const now = performance.now()
    if (!unit) {
      if (!force && lastStatusKey === '') return
      lastStatusKey = ''
      bus.emit('engine:unit-status', null)
      return
    }
    const { mesh } = state
    const mode = World.mode(unit)
    const moving = unit.path.length > 0 || unit.transition !== null
    const verb = verbReport(unit.verb)
    const carrying = unit.grapple?.state === GRAPPLE.carrying ? unit.grapple.body : null
    const weapon = weaponState(unit)
    const key = `${unit.id}|${mode}|${moving}|${unit.crouched}|${unit.sector}|${JSON.stringify(verb)}|${carrying}|${weapon}`
    if (!force && key === lastStatusKey && now - lastStatus < STATUS_INTERVAL_MS) return
    lastStatus = now
    lastStatusKey = key
    const sector = mesh.sectors[unit.sector]
    const status: UnitStatus = {
      token: unit.id,
      mode,
      moving,
      crouched: unit.crouched,
      speed: unit.stepDistance * TICKS_PER_SECOND,
      position: [unit.x, unit.y, unit.z],
      sector: unit.sector,
      sectorType: sector ? (SECTOR_TYPES[sector.typeId] ?? 'unknown') : null,
      routeSectors: moving && unit.route ? unit.route.sectors.length : 0,
      verb,
      carrying,
      weapon,
    }
    bus.emit('engine:unit-status', status)
  }

  /**
   * The simulation (tick, pause, speed and the last shot): the world's, not any
   * character's, so it goes whatever is selected. The tick waits for the interval.
   */
  function sendSim(force: boolean) {
    if (!state) return
    const { loop, sim } = state
    const now = performance.now()
    const key = `${loop.paused}|${loop.speed}|${sim.lastShot?.tick}|${lastCode?.tick}`
    if (!force && key === lastSimKey && now - lastSim < STATUS_INTERVAL_MS) return
    lastSim = now
    lastSimKey = key
    const status: SimStatus = {
      tick: loop.tick,
      paused: loop.paused,
      ticksPerSecond: TICKS_PER_SECOND * loop.speed,
      lastShot: sim.lastShot && { ...sim.lastShot },
      lastCode: lastCode && { ...lastCode },
    }
    bus.emit('engine:sim-status', status)
  }

  /** The alarm's indicator: at the start, and again whenever it is lit or goes out. */
  function sendAlarm(force: boolean) {
    if (!state) return
    const on = state.sim.siren.sounding
    if (!force && on === lastAlarm) return
    lastAlarm = on
    bus.emit('engine:alarm', on)
  }

  /** The mission's objectives: at the start, and again whenever one is met. */
  function sendObjectives(force: boolean) {
    if (!state) return
    const objectives = objectiveStatus(state.sim.mission, state.context.goals)
    const key = JSON.stringify(objectives)
    if (!force && key === lastObjectivesKey) return
    lastObjectivesKey = key
    bus.emit('engine:objectives', objectives)
  }

  /**
   * The soldier the eye shows, for the debug panel: on its own, with or without a commando
   * selected, as the game's DialogDebugInfo (FUN_005ff5c0) is bound to one element by its id and
   * asks it for its state (MSG_GETDEBUGINFO, FUN_005ffd90) whatever the selection. A dead soldier
   * is still there (its body), so it goes on reporting; null with no soldier watched.
   */
  function sendWatched(force: boolean) {
    if (!state) return
    const seen = state.watched
    const now = performance.now()
    const watched: WatchedReport | null = seen && {
      token: seen.id,
      energy: seen.energy?.current ?? 0,
      death: seen.death?.phase ?? null,
      brain: seen.brain && {
        state: seen.brain.state,
        event: seen.brain.event,
        alert: seen.alert,
        nerv: seen.brain.nerv,
      },
      sees: seen.sight ? [...seen.sight.seen] : [],
      commandos: state.sim
        .sightReport(seen.id)
        .map(({ unit: token, result }) => ({ token, result })),
      gun: seen.gun && { mode: seen.gun.mode, phase: seen.gun.phase, count: seen.gun.count },
    }
    // What changes every tick (the alert, the weapon's count) waits for the interval.
    const key = JSON.stringify(
      watched && {
        ...watched,
        brain: watched.brain && { ...watched.brain, alert: 0 },
        gun: watched.gun && { ...watched.gun, count: 0 },
      },
    )
    if (!force && key === lastWatchedKey && now - lastWatched < STATUS_INTERVAL_MS) return
    lastWatched = now
    lastWatchedKey = key
    bus.emit('engine:watched', watched)
  }

  return {
    async attach(context) {
      if (state) return
      const { anims } = context
      const { mesh, sim, characters, commandos } = createMissionWorld({
        ...context,
        water: context.water?.params,
      })
      const selected = [context.initial.token]
      const noises = new NoiseOverlay()
      noises.setVisible(settings.noisesVisible)
      const loop = new FixedStepLoop(() => {
        sim.step()
        noises.record(sim)
        for (const e of sim.events)
          if (e.type === 'code')
            lastCode = { tick: sim.tick, code: e.code, from: e.from, alarm: e.alarm }
      })
      loop.paused = settings.paused
      loop.speed = settings.speed
      const views = characters.map((character, i) => {
        const anim = characterAnim(character, anims)
        // The body it carries on its back, by its graphic (the game's table at 0x750898).
        const rider = BODY_ON_BACK[anim]
        // A vehicle's turret, drawn over it with its own graphic (the patrol boat's TLANC).
        const turretAnim = sim.units[i]!.turret?.anim
        const view = new LiveUnitView(
          anim,
          anims[anim],
          context.elemSheet,
          context.occluders,
          character.collisionRadius,
          selected.includes(character.token),
          // A vehicle's hull is sorted as the polygon it is (the boat's is 300 long).
          sim.units[i]!.vehicle && character.collision?.kind === 'poly'
            ? character.collision.vertices
            : [],
          rider && anims[rider] ? { anim: rider, anm: anims[rider] } : null,
          selectionBoxOf(character),
          turretAnim && anims[turretAnim] ? { anim: turretAnim, anm: anims[turretAnim] } : null,
        )
        if (!commandos.includes(sim.units[i]!)) view.root.visible = settings.othersVisible
        return view
      })
      const entityOf = new Map(context.entities.map((e) => [e.token, e]))
      const objectViews = sim.objects.map((o) => {
        const entity = entityOf.get(o.id)
        const view = new LiveUnitView(
          o.anim,
          anims[o.anim],
          context.elemSheet,
          context.occluders,
          o.radius,
          false,
          // The truck is sorted as its hull, turned by its facing (the raft is round).
          o.kind === 'vehicle' ? (o.craft?.vehicle.hull ?? []) : [],
          null,
          entity ? selectionBoxOf(entity) : null,
        )
        if (o.kind === 'raft') view.sortHeight = RAFT_DRAW_HEIGHT
        if (o.ladder) view.sortRadius = LADDER_DRAW_RADIUS
        return view
      })
      const scenery = context.scenery.map((entity) => {
        const { anim, sequence } = entity.graphics[0]!
        const [x, y, z] = entity.position!
        const drawn: LiveScenery = {
          id: entity.token,
          x,
          y,
          z,
          prevX: x,
          prevY: y,
          prevZ: z,
          angle: entity.angle,
          sequence: sequence ?? '',
          frame: 0,
          // The height the baked map sorted it with.
          height: entitySortable(entity, []).height,
        }
        const view = new LiveUnitView(
          anim,
          anims[anim],
          context.elemSheet,
          context.occluders,
          entity.collisionRadius,
          false,
        )
        view.root.visible = settings.othersVisible
        return { entity, drawn, view }
      })
      const live = new Container({ label: 'characters' })
      live.addChild(
        ...views.map((v) => v.root),
        ...objectViews.map((v) => v.root),
        ...scenery.map((s) => s.view.root),
      )
      const route = new RouteOverlay(mesh)
      route.setVisible(settings.routeVisible)
      const footprints = new FootprintLayer()
      footprints.setVisible(settings.footprintsVisible)
      // Over the whole baked map, under the characters; it draws again the map items in front.
      const vision = new VisionLayer(app.renderer, mesh, context.occluders)
      vision.setVisible(settings.othersVisible)
      context.addToGround(footprints.view)
      const craters = new GroundMarkLayer(CRATER.anim, anims[CRATER.anim], context.elemSheet)
      context.addToGround(craters.view)
      const blood = new GroundMarkLayer(BLOOD.anim, anims[BLOOD.anim], context.elemSheet)
      context.addToGround(blood.view)
      const wakeSystems = [
        ...sim.units.flatMap((u) => (u.wake ? [u.wake] : [])),
        ...sim.objects.flatMap((o) => (o.wake ? [o.wake] : [])),
      ]
      const wakes = { layer: new WakeLayer(wakeSystems), systems: wakeSystems }
      context.addToGround(wakes.layer.view)
      // Over everything of the game's.
      const tapMark = new TapMarkLayer()
      context.addToMap(tapMark.view)
      context.addToMap(route.view)
      context.addToMap(noises.view)
      // Over the characters, unsorted with them (OURS).
      const flashes = new FlashLayer(anims, context.elemSheet)
      context.addToMap(flashes.view)
      context.addToMap(live)
      // Sorted with the characters.
      const flames = new FlameLayer(
        sim.destructibles,
        context.volPolys,
        anims[FLAME.anim],
        context.elemSheet,
        context.occluders,
        live,
      )
      const effects = new LiveEffects(anims, context.elemSheet, context.occluders, live)
      // Each layer goes right over the baked map, under the ones added before.
      context.addToMap(vision.view)
      const scopeLayer = new ScopeLayer(app.renderer, context.map)
      context.addToScreen(scopeLayer.view)
      state = {
        context,
        mesh,
        sim,
        loop,
        commandos,
        selected,
        views,
        objectViews,
        scenery,
        live,
        route,
        noises,
        footprints,
        craters,
        blood,
        flashes,
        flames,
        effects,
        shaken: [0, 0],
        swapped: 0,
        wakes,
        tapMark,
        boxes: {
          units: (u) => views[sim.units.indexOf(u)]?.pickBox() ?? null,
          objects: (o) => ladderPick(o) ?? objectViews[sim.objects.indexOf(o)]?.pickBox() ?? null,
        },
        houses: housePicks(context.houses, context.entities),
        vision,
        scope: scopeLayer,
        watched: null,
      }
      updateUnits(sim, views, 1)
      updateObjects(sim, objectViews, 1, anims)
      updateScenery(scenery, loop.tick, anims)
      sortLive([...views, ...objectViews, ...scenery.map((s) => s.view)], live)
      sendSquad(true)
      sendVerbs(true)
      sendObjectives(true)
      sendAlarm(true)
      sendSim(true)
      sendStatus(true)
      sendWatched(true)
      await Promise.all([
        tapMark.ready,
        scopeLayer.ready,
        speech?.prepare(commandos.map((u) => u.name)),
      ])
    },

    start() {
      if (state) app.ticker.add(onTick)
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
        orderedAt = state.loop.tick
        const [wx, wy] = groundPoint(mx, my)
        const hit = targetAt(
          state.sim.units,
          mx,
          my,
          state.boxes.units,
          (u) => commandos.includes(u) || settings.othersVisible,
        )
        const object = objectAt(state.sim.objects, mx, my, state.boxes.objects)
        const target = { x: wx, y: wy, unit: hit?.id ?? null, object: object?.id ?? null }
        for (const unit of selectedUnits())
          state.sim.command({ type: 'verb', unit: unit.id, verb, target })
        sendVerbs(true)
        return
      }

      // The sniper's rifle out: the tap is its lens'.
      const shooters = snipers()
      if (shooters.length > 0) {
        lastTap = null
        tapScope(shooters, x, y)
        return
      }

      // A weapon out: the tap is a shot from every selected commando that has one out, before
      // anything else (the original has no "ir a" with the weapon out), at the character or
      // object there or at the ground. Not half a double tap.
      const shots = shotsAt(selectedUnits(), mx, my)
      if (shots.length > 0) {
        lastTap = null
        // Each one's weapon's cursor stays where the tap landed (tapMarks.ts): its "no"
        // (CUR_NPISTOLA, CUR_NPTOMIRA) for those that cannot shoot there, out of range or with
        // the line cut; its "yes" (CUR_PISTOLA, CUR_PTOMIRA) for those whose tap is a shot. A
        // new mark takes the place of a shooter's earlier one; a tap while it cools down or
        // fires its burst leaves none and takes none away.
        const sim = state.sim
        const targets = new Map(
          shots.flatMap((o) =>
            o.type === 'verb' && o.target && isGunVerb(o.verb)
              ? [[o.unit, { verb: o.verb, target: o.target }] as const]
              : [],
          ),
        )
        const marks = shotMarks(
          [...targets].map(([unit, { verb }]) => ({ unit, verb })),
          (unit) => sim.weaponBlocked(unit, targets.get(unit)!.target) !== null,
          (unit) => sim.weaponReady(unit),
        )
        for (const [cursor, units] of marks) markTap(cursor, mx, my, units, null)
        for (const order of shots) sim.command(order)
        return
      }

      // A commando: selects only that one. Not an order, nor half a double tap. A dead one is
      // not a commando any more: the tap goes on.
      // One in a vehicle is selected by its portrait: a tap on the vehicle is for it.
      const commando = unitAt(commandos, mx, my, state.boxes.units, (u) => !u.death && !u.aboard)
      if (commando) {
        lastTap = null
        select(commando.id, false)
        return
      }

      // A commando at a machine-gun nest: each tap is auUsarVehiculo's MSGA_TORRETA_APUNTA, at the
      // character or the object there (its feet) or at the ground (FUN_004340c0): the nest turns
      // there and fires a burst. Not the eye, nor half a double tap. The others walk there.
      const gunners = selectedUnits().filter((u) => state!.sim.atGun(u.id))
      if (gunners.length > 0) {
        lastTap = null
        const hit = targetAt(
          state.sim.units,
          mx,
          my,
          state.boxes.units,
          (u) => !gunners.includes(u) && (commandos.includes(u) || settings.othersVisible),
        )
        const thing = hit ?? objectAt(state.sim.objects, mx, my, state.boxes.objects)
        const [px, py] = thing ? [thing.x, thing.y] : groundPoint(mx, my)
        for (const u of gunners)
          state.sim.command({ type: 'moveTo', unit: u.id, x: px, y: py, run: false })
        if (gunners.length === selectedUnits().length) return
      }

      // The eye: a soldier that sees, shown on the map. The same one again hides its cone,
      // another one takes its place (the game keeps one). Not an order, nor half a double tap.
      const seer = settings.othersVisible
        ? eyeAt(state.sim.units, commandos, mx, my, state.boxes.units)
        : null
      if (seer) {
        state.watched = state.watched === seer ? null : seer
        sendWatched(true)
        lastTap = null
        return
      }

      // A commando on a wall: the tap is the climb's (FUN_005e0570 gives it to the action that
      // runs), which sends him up or down; never a point, a wall or an element. The ice axe
      // marks it. With several selected, the others walk there.
      const selection = selectedUnits().filter((u) => !state!.sim.atGun(u.id))
      const climbers = selection.filter((u) => state!.sim.climbing(u.id))
      for (const unit of climbers) state.sim.command({ type: 'climbTurn', unit: unit.id, my })
      if (climbers.length > 0) {
        markTap(
          'PIOLET',
          mx,
          my,
          climbers.map((u) => u.id),
          null,
        )
        if (climbers.length === selection.length) {
          lastTap = null
          return
        }
      }
      const walkers = selection.filter((u) => !climbers.includes(u))

      // An element that the commandos can use (FUN_005e0570), an object or a house: for each one
      // that can, the tap is not a point but its action on it (auUsar walks to it and acts on it:
      // the vehicle or the house is got into, the barrel lifted); the others walk to it. What it
      // is depends on the commando: the marine walks to the barrel's foot. The game does it only
      // for one selected: with several, MSGA_MULTIPLEACTUASOBREPUNTO looks for no element and each
      // one walks to the point. OURS, decided: several selected get into the vehicle or the house
      // together. The hand on the lever marks it until they have got in, as the game's cursor
      // over what he uses (CUR_USAR, FUN_005e0f10).
      const sim = state.sim
      const object = elementAt(sim.objects, state.houses, mx, my, state.boxes.objects, (h) =>
        sim.houseStands(h.id),
      )
      const users = object ? walkers.filter((u) => state!.sim.canUse(u.id, object.id)) : []
      if (object && users.length > 0) {
        lastTap = null
        for (const unit of users)
          state.sim.command({ type: 'use', unit: unit.id, object: object.id })
        markTap(
          'USAR',
          mx,
          my,
          users.map((u) => u.id),
          object.id,
        )
        sendVerbs(true)
        if (users.length === walkers.length) return
      }

      // A wall that the lone commando climbs (`.ESCALAMUROS SI`, FUN_005de580): the tap on its
      // face is not a point but AuEscalar's, which goes to climb it, up or down. The ice axe
      // marks it until the climb is over, as the game's cursor over the wall (FUN_005e0f10).
      const wall =
        users.length === 0 && selection.length === 1
          ? state.sim.wallAt(selection[0]!.id, mx, my)
          : null
      if (wall) {
        lastTap = null
        markTap('PIOLET', mx, my, [selection[0]!.id], null)
        state.sim.command({ type: 'climb', unit: selection[0]!.id, ...wall })
        return
      }

      const now = performance.now()
      const run =
        lastTap !== null &&
        now - lastTap.time <= DOUBLE_TAP_MS &&
        Math.hypot(x - lastTap.x, y - lastTap.y) <= DOUBLE_TAP_PX
      lastTap = run ? null : { time: now, x, y }

      // The point and its sector: the top of a wall where it is drawn, not the ground behind it.
      const ground = groundPick(state.mesh, mx, my)
      const sector = ground.sector >= 0 ? ground.sector : undefined
      // Every selected commando to the same point, as the game's multiple selection does
      // (ClassSubInterfaceMultiple sends each one the same MSGA_MULTIPLEACTUASOBREPUNTO).
      // Each one that starts to walk says its MV line (the world asks for it); as only one voice
      // sounds at a time, the first one talks for all.
      for (const unit of walkers) {
        if (users.includes(unit)) continue
        state.sim.command({ type: 'moveTo', unit: unit.id, x: ground.x, y: ground.y, run, sector })
      }
    },

    longPress(x, y) {
      if (!state) return
      const [mx, my] = state.context.camera.screenToWorld(x, y)
      const commando = unitAt(
        state.commandos,
        mx,
        my,
        state.boxes.units,
        (u) => !u.death && !u.aboard,
      )
      if (!commando) return
      lastTap = null
      select(commando.id, true)
    },

    takeScope: (x, y) => scope.take(x, y),
    dragScope: (dx, dy) => scope.dragBy(dx, dy),

    invalidateOccluders() {
      const views = [
        ...(state?.views ?? []),
        ...(state?.objectViews ?? []),
        ...(state?.scenery ?? []).map((s) => s.view),
      ]
      for (const view of views) view.invalidate()
      state?.effects.invalidate()
      state?.flames.invalidate()
      state?.vision.invalidate()
    },

    setOthersVisible(visible) {
      settings.othersVisible = visible
      state?.views.forEach((view, i) => {
        const unit = state!.sim.units[i]!
        if (!state!.commandos.includes(unit)) view.root.visible = visible && unit.holder === null
      })
      // The scenery is an entity too: it goes with the baked ones.
      state?.scenery.forEach(({ drawn, view }) => {
        view.root.visible = visible
        if (visible) view.update(drawn, 1)
      })
      state?.vision.setVisible(visible)
    },

    setRouteVisible(visible) {
      settings.routeVisible = visible
      state?.route.setVisible(visible)
    },

    setNoisesVisible(visible) {
      settings.noisesVisible = visible
      state?.noises.setVisible(visible)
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
      bus.off('ui:map-positions', onMapPositions)
      if (!state) return
      app.ticker.remove(onTick)
      for (const view of [
        ...state.views,
        ...state.objectViews,
        ...state.scenery.map((s) => s.view),
      ])
        view.destroy()
      state.live.destroy()
      state.route.view.destroy()
      state.noises.destroy()
      state.footprints.destroy()
      state.craters.destroy()
      state.blood.destroy()
      state.flashes.destroy()
      state.flames.destroy()
      state.effects.destroy()
      state.context.shake?.(0, 0)
      state.wakes.layer.destroy()
      state.tapMark.destroy()
      state.vision.destroy()
      state.scope.destroy()
      state = null
    },
  }
}

// Static viewer of a mission map: tiles in draw order, camera, and debug layers driven by the bus.

import {
  Assets,
  ColorMatrixFilter,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Spritesheet,
  Text,
  Texture,
  type Application,
  type SpritesheetData,
  type Ticker,
} from 'pixi.js'

import {
  DEBUG_LAYER_DEFAULTS,
  type Bus,
  type DebugLayer,
  type PickedEntity,
  type PickedTile,
} from '@/bridge/bus'
import { createSpeech } from '@/audio/speech'
import type { AnmFile } from '@/formats/anm'
import type { MissionSensors } from '@/formats/alarm'
import type { EntitiesFile, MissionEntity } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { MissionHouseExplosions, MissionWater } from '@/formats/mis'
import type { MissionGoals } from '@/formats/mission'
import type { SecFile } from '@/formats/sec'
import type { VolFile, VolPoly, VolTile } from '@/formats/vol'
import { createGameSession } from '../game/gameSession'
import { missionCast } from '../game/missionWorld'
import { missionRuins } from '../game/missionRuins'
import type { TileSwap } from '@/sim/destructible'
import { Camera, TOUCH_MIN_PIXEL_SIZE } from '../map/camera'
import { bakeLayer } from '../map/bakedLayer'
import { CameraGlide } from '../map/cameraGlide'
import { attachCameraInput, type CameraInputOptions } from '../map/cameraInput'
import {
  createChoqOutlines,
  createEntityMarkers,
  createSecNavmesh,
  createVolOutlines,
} from '../map/debugOverlays'
import {
  entityAnchor,
  entityPoses,
  entitySortable,
  isDrawable,
  type GraphicPose,
} from '../map/entityPose'
import type { MissionAssetUrls } from '../map/missionAssets'
import { PROJECTION_Y_SCALE, tileScreenY } from '../map/projection'
import { insertVolumes, isGroundPoly, sortPolys, type SortablePoly } from '../map/sortPolys'
import { placePiece, tilePieces } from '../map/tileLayout'
import { WaterLayer } from '../map/waterLayer'

export interface MapViewer {
  destroy(): void
}

/** What the viewer reads from `mission.json`. */
interface MissionManifest {
  water?: MissionWater | null
  houseExplosions?: MissionHouseExplosions
  goals?: MissionGoals
}

interface TileRecord {
  poly: VolPoly
  tile: VolTile
  /** The sprite it shows now: the VOL's, until a ruin swaps it (`swapTiles`). */
  current: string
  sprites: Sprite[]
}

/** A drawn entity: one sprite per graphic (the machine-gun nest's gun and gunner are two). */
interface EntityRecord {
  entity: MissionEntity
  anchor: [number, number]
  poses: GraphicPose[]
  sprites: Sprite[]
  /** Kept as the same object when the pose changes: it is the key in `entityBySortable`. */
  sortable: SortablePoly
}

/** How close to an entity's point a tap must land to pick it, at least (map pixels). */
const ENTITY_PICK_RADIUS = 12

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return (await response.json()) as T
}

/**
 * Brightness: 0 normal, +20 white, −20 black. Not used in MAPA0000. ASSUMPTION: the value is a
 * percentage, so ±20 moves 20 % towards white or black. Darkening is a tint (batches); lightening
 * needs a filter, which is expensive, so it is only created when needed.
 */
function applyBrightness(sprite: Sprite, brightness: number): void {
  if (brightness < 0) {
    const level = Math.round(255 * Math.max(0, 1 + brightness / 100))
    sprite.tint = (level << 16) | (level << 8) | level
  } else if (brightness > 0) {
    const filter = new ColorMatrixFilter()
    filter.brightness(1 + brightness / 100, false)
    sprite.filters = [filter]
  }
}

/**
 * Creates the viewer and starts loading `urls`. Returns at once; the map appears when loaded
 * (`engine:map-loaded` or `engine:map-error` on the bus). `destroy()` is safe at any time.
 */
export function createMapViewer(app: Application, bus: Bus, urls: MissionAssetUrls): MapViewer {
  let destroyed = false
  const cleanups: (() => void)[] = []
  const layerVisible: Record<DebugLayer, boolean> = { ...DEBUG_LAYER_DEFAULTS }
  let forcedDir: number | null = null

  // Layer switches can arrive before the map has loaded: remember them and apply on load.
  let applyLayer: (layer: DebugLayer) => void = () => {}
  const onDebugLayer = ({ layer, visible }: { layer: DebugLayer; visible: boolean }) => {
    layerVisible[layer] = visible
    applyLayer(layer)
  }
  bus.on('ui:debug-layer', onDebugLayer)
  cleanups.push(() => bus.off('ui:debug-layer', onDebugLayer))
  let applyDirection: () => void = () => {}
  const onEntityDirection = ({ dir }: { dir: number | null }) => {
    forcedDir = dir
    applyDirection()
  }
  bus.on('ui:entity-direction', onEntityDirection)
  cleanups.push(() => bus.off('ui:entity-direction', onEntityDirection))
  // Listens to the bus from now on (the UI sends its state when the engine starts); starts
  // simulating once the map is built.
  // The commandos' voices: the game session says when, the speech plays them.
  const speech = createSpeech(bus)
  cleanups.push(() => speech.destroy())
  const game = createGameSession(app, bus, speech)
  cleanups.push(() => game.destroy())

  async function load() {
    // Until the sheets own these textures, even a partial load needs cleanup.
    const unloadAtlases = () => {
      void Assets.unload(urls.atlasPng)
      void Assets.unload(urls.elemAtlasPng)
    }
    const [
      manifest,
      atlasData,
      vol,
      choq,
      sec,
      entitiesFile,
      missionInterface,
      anims,
      elemData,
      atlasTexture,
      elemTexture,
    ] = await Promise.all([
      fetchJson<MissionManifest>(urls.mission),
      fetchJson<SpritesheetData>(urls.atlasJson),
      fetchJson<VolFile>(urls.vol),
      fetchJson<VolFile>(urls.choq),
      fetchJson<SecFile>(urls.sec),
      fetchJson<EntitiesFile>(urls.entities),
      fetchJson<MissionInterface>(urls.interface),
      fetchJson<Record<string, AnmFile>>(urls.anims),
      fetchJson<SpritesheetData>(urls.elemAtlasJson),
      Assets.load<Texture>(urls.atlasPng),
      Assets.load<Texture>(urls.elemAtlasPng),
    ]).catch((error: unknown) => {
      unloadAtlases()
      throw error
    })
    // Hand-built sheets: the JSON's meta.image is not used, Vite gives us the PNG URL.
    const sheet = new Spritesheet({ texture: atlasTexture, data: atlasData })
    const elemSheet = new Spritesheet({ texture: elemTexture, data: elemData })
    const release = () => {
      sheet.destroy()
      elemSheet.destroy()
      unloadAtlases()
    }
    await Promise.all([sheet.parse(), elemSheet.parse()]).catch((error: unknown) => {
      release()
      throw error
    })
    // Destroyed while loading (unmount, HMR): nothing was built, just free the atlases.
    if (destroyed) return release()
    cleanups.push(release)
    await build(
      vol,
      choq,
      sec,
      sheet,
      entitiesFile.entities,
      missionInterface,
      anims,
      elemSheet,
      manifest.water ?? null,
      manifest.houseExplosions,
      manifest.goals,
      entitiesFile.sensors,
    )
  }

  async function build(
    vol: VolFile,
    choq: VolFile,
    sec: SecFile,
    sheet: Spritesheet,
    entities: MissionEntity[],
    missionInterface: MissionInterface,
    anims: Record<string, AnmFile>,
    elemSheet: Spritesheet,
    water: MissionWater | null,
    houseExplosions: MissionHouseExplosions | undefined,
    goals: MissionGoals | undefined,
    sensors: MissionSensors,
  ) {
    const mapWidth = vol.mapWidth
    const mapHeight = vol.mapHeight

    // One render group for the whole map: moving the camera updates a single matrix.
    const world = new Container({ isRenderGroup: true, label: 'map' })
    // No tile is drawn live: the whole map (ground and objects, in draw order) is composited at
    // 1:1 into render textures and only the finished image is scaled (see bakedLayer.ts). The
    // ground leaves holes under objects (~300k px in MAPA0000); filtering ground and objects
    // separately opened cracks along object edges that the game, which composites at 1:1, never
    // shows. Baked in two images, ground and objects, so the snow marks can go in between; both
    // are composited at 1:1 and drawn at the same scale, which keeps the edges as they were.
    // (Additive tiles over the bare objects image would not add to the ground, but the only ones
    // in MAPA0000 are hidden explosions.)
    const groundSource = new Container({ label: 'ground-source' })
    const objectsSource = new Container({ label: 'objects-source' })
    // Screen-space layer for the tile picker, so its label stays crisp at any zoom.
    const hud = new Container({ label: 'hud' })
    app.stage.addChild(world, hud)

    // Sub-textures of the atlas, one per distinct crop, shared by every sprite that uses it.
    // Cleanups run in reverse: the sprites are destroyed before these textures.
    const subTextures = new Map<string, Texture>()
    cleanups.push(() => {
      for (const texture of subTextures.values()) texture.destroy(false)
    })
    cleanups.push(() => {
      world.destroy({ children: true })
      hud.destroy({ children: true })
      groundSource.destroy({ children: true })
      objectsSource.destroy({ children: true })
    })
    const subTexture = (
      base: Texture,
      name: string,
      x: number,
      y: number,
      w: number,
      h: number,
    ) => {
      const key = `${name}|${x},${y},${w},${h}`
      let texture = subTextures.get(key)
      if (!texture) {
        const f = base.frame
        texture = new Texture({ source: base.source, frame: new Rectangle(f.x + x, f.y + y, w, h) })
        subTextures.set(key, texture)
      }
      return texture
    }

    // Sprites are created once; `arrange` puts them in draw order in `tilesSource`.
    const tilesByPoly = new Map<VolPoly, TileRecord[]>()
    const missing = new Set<string>()
    // The `.WATER` texture's ground tiles: drawn live by the water layer, holes in the baked ground.
    const waterTexture = water?.texture.toUpperCase()
    const waterTiles: VolTile[] = []
    const waterSprites: Sprite[] = []
    /** The sprites a tile is drawn with, showing `name` (its own sprite, or a ruin's); null if not in the atlas. */
    const tileSprites = (tile: VolTile, name: string): Sprite[] | null => {
      const base = sheet.textures[name]
      if (!base) return null
      const repeat = name.toUpperCase().endsWith('.BMP')
      const { flipX, flipY, light } = tile.transform
      const pieces = tilePieces(
        { ...tile, flipX, flipY },
        base.frame.width,
        base.frame.height,
        repeat,
      )
      const originY = tileScreenY(tile.y)
      return pieces.map((piece) => {
        const sprite = new Sprite(
          subTexture(base, name, piece.srcX, piece.srcY, piece.width, piece.height),
        )
        const at = placePiece(piece, { flipX, flipY })
        sprite.position.set(tile.x + at.x, originY + at.y)
        sprite.scale.set(at.scaleX, at.scaleY)
        if (light) sprite.blendMode = 'add'
        applyBrightness(sprite, tile.brightness)
        sprite.visible = !name.startsWith('-')
        return sprite
      })
    }
    for (const poly of vol.polys) {
      const polyRecords: TileRecord[] = []
      tilesByPoly.set(poly, polyRecords)
      for (const tile of poly.tiles) {
        const sprites = tileSprites(tile, tile.sprite)
        if (!sprites) {
          missing.add(tile.sprite)
          continue
        }
        polyRecords.push({ poly, tile, current: tile.sprite, sprites })
        // In the game any tile with that texture changes. Only ground tiles do here (all of
        // them in the maps seen); one among the objects would stay still.
        if (tile.sprite.toUpperCase() === waterTexture && isGroundPoly(poly)) {
          waterTiles.push(tile)
          waterSprites.push(...sprites)
        }
      }
    }
    if (missing.size > 0)
      console.info('Map viewer: sprites not in the atlas, skipped:', [...missing])

    // Entities: still, on the first frame of their pose, sorted among the map polygons as
    // volumes and composited into the same baked image.
    const frameSize = (frame: string) => {
      const texture = elemSheet.textures[frame]
      return texture && { width: texture.frame.width, height: texture.frame.height }
    }
    const placeSprite = (sprite: Sprite, { placement }: GraphicPose) => {
      sprite.texture = elemSheet.textures[placement.frame]!
      // A mirrored sprite is flipped in place, inside the same rectangle.
      sprite.scale.x = placement.mirror ? -1 : 1
      sprite.position.set(placement.x + (placement.mirror ? placement.width : 0), placement.y)
    }
    // The characters move: they are drawn live over the baked map, not baked into it. The
    // commandos are the ones the player selects; the green beret starts selected. So do the
    // objects the world models (the raft on the map): the commandos put them down and pick them up.
    // And the scenery that plays a loop (the flags).
    const { characters, commandos, initial, kits, objects, houses, scenery } = missionCast(
      entities,
      anims,
      missionInterface,
    )
    const live = new Set([...objects.map((o) => o.id), ...scenery.map((e) => e.token)])
    const staticEntities = entities.filter(
      (e) => isDrawable(e) && !characters.includes(e) && !live.has(e.token),
    )
    const entityRecords: EntityRecord[] = staticEntities.map((entity) => {
      const poses = entityPoses(entity, anims, frameSize)
      const sprites = poses.map((pose) => {
        const sprite = new Sprite({ label: entity.token })
        placeSprite(sprite, pose)
        return sprite
      })
      const sortable = entitySortable(entity, poses)
      return { entity, anchor: entityAnchor(entity)!, poses, sprites, sortable }
    })
    const entityBySortable = new Map(entityRecords.map((r) => [r.sortable, r]))

    // Every tile in draw order, topmost last (for the tile picker).
    let records: TileRecord[] = []
    let bakedOrder: SortablePoly[] = []
    // The map's own order, as the game computes it when it loads the VOL. Entities are inserted
    // into it without moving the map items (the game also sorts them apart).
    const mapOrder = sortPolys<SortablePoly>(vol.polys)
    const arrange = () => {
      const order = layerVisible.entities
        ? insertVolumes(
            mapOrder,
            entityRecords.map((r) => r.sortable),
          )
        : mapOrder
      bakedOrder = order
      groundSource.removeChildren()
      objectsSource.removeChildren()
      records = []
      for (const item of order) {
        const entityRecord = entityBySortable.get(item)
        if (entityRecord) {
          if (entityRecord.sprites.length > 0) objectsSource.addChild(...entityRecord.sprites)
          continue
        }
        // The ground comes first in the order, so splitting it off keeps the draw order.
        const target = isGroundPoly(item) ? groundSource : objectsSource
        for (const record of tilesByPoly.get(item as VolPoly) ?? []) {
          if (record.sprites.length > 0) target.addChild(...record.sprites)
          records.push(record)
        }
      }
      game.invalidateOccluders()
    }
    arrange()

    const waterLayer =
      water && waterTiles.length > 0
        ? WaterLayer.create(app.renderer, sheet.textures[water.texture]!, waterTiles)
        : null
    if (water && waterTiles.length > 0 && !waterLayer)
      console.info(`Map viewer: ${water.texture} is not 256×256, the sea stays still`)
    // Animated: the water tiles cut holes in the ground, in their place in the order, so the
    // shore drawn after them stays on top; the water layer goes under the baked ground.
    const setWaterHoles = (animated: boolean) => {
      for (const sprite of waterSprites) sprite.blendMode = animated ? 'erase' : 'normal'
      if (waterLayer) waterLayer.view.visible = animated
    }
    if (waterLayer) setWaterHoles(layerVisible.water)

    const bakedGround = bakeLayer(app.renderer, groundSource, mapWidth, mapHeight)
    const bakedObjects = bakeLayer(app.renderer, objectsSource, mapWidth, mapHeight)
    world.addChildAt(bakedGround.view, 0)
    world.addChildAt(bakedObjects.view, 1)
    if (waterLayer) world.addChildAt(waterLayer.view, 0)
    // world.destroy takes the chunk sprites; this frees their render textures.
    cleanups.push(() => {
      bakedGround.destroy()
      bakedObjects.destroy()
      waterLayer?.destroy()
    })
    const baked = {
      rebake() {
        bakedGround.rebake()
        bakedObjects.rebake()
      },
    }

    const overlays: Partial<Record<DebugLayer, Container>> = {
      secNavmesh: createSecNavmesh(sec),
      volOutlines: createVolOutlines(vol),
      choqObstacles: createChoqOutlines(choq),
      entityMarkers: createEntityMarkers(
        entityRecords.map(({ entity, anchor, sortable }) => ({
          entity,
          anchor,
          footprint: sortable.points,
        })),
      ),
    }
    for (const overlay of Object.values(overlays)) {
      overlay.visible = false
      world.addChild(overlay)
    }

    // Tile picker: box + name of the topmost tile under a tap.
    const pickBox = new Graphics()
    const pickLabel = new Text({
      text: '',
      style: { fontFamily: 'system-ui, sans-serif', fontSize: 13, fill: 0xffffff },
    })
    const pickLabelBg = new Graphics()
    hud.addChild(pickBox, pickLabelBg, pickLabel)
    let picked: TileRecord | null = null
    let pickedEntity: EntityRecord | null = null

    const camera = new Camera({ mapWidth, mapHeight })
    // Read on every resize: the pointer can change (a tablet's keyboard, the devtools emulator).
    // The device's ratio, not the renderer's: the camera may set the renderer's above it.
    // A fractional scale draws the canvas at a whole scale, bigger than the screen, and the
    // browser shrinks it (see camera.ts). Changing the resolution keeps the size in CSS pixels and
    // does not emit `resize` again, but it reallocates the canvas: during a pinch the old one stays
    // (blocks of uneven size for a moment) and the sharp one comes when the fingers lift.
    const applyResolution = () => {
      if (app.renderer.resolution !== camera.resolution) app.renderer.resolution = camera.resolution
    }
    const setViewport = (width: number, height: number) => {
      // Pixi reports the rounded canvas pixels divided by its current resolution.
      // Recover the integral CSS size of the host, independent of the last pinch.
      camera.setViewport(Math.round(width), Math.round(height), {
        pixelRatio: window.devicePixelRatio,
        minPixelSize: matchMedia('(pointer: coarse)').matches ? TOUCH_MIN_PIXEL_SIZE : undefined,
      })
      applyResolution()
    }
    setViewport(app.screen.width, app.screen.height)
    camera.centerOn(mapWidth / 2, mapHeight / 2)

    const drawPick = () => {
      pickBox.clear()
      pickLabelBg.clear()
      pickLabel.visible = picked !== null || pickedEntity !== null
      if (pickedEntity) {
        const [x, y] = camera.worldToScreen(...pickedEntity.anchor)
        pickLabel.text = pickedEntity.entity.token
        pickLabel.position.set(x - pickLabel.width / 2, Math.max(2, y + 8))
      } else if (picked) {
        const { tile } = picked
        const [x0, y0] = camera.worldToScreen(tile.x, tileScreenY(tile.y))
        const [x1, y1] = camera.worldToScreen(
          tile.x + tile.width,
          tileScreenY(tile.y) + tile.height,
        )
        pickBox.rect(x0, y0, x1 - x0, y1 - y0).stroke({ color: 0x00e5ff, width: 2 })
        pickLabel.text = `${tile.sprite}  ·  ${picked.poly.name}`
        pickLabel.position.set(x0 + 4, Math.max(2, y0 - pickLabel.height - 4))
      } else {
        return
      }
      pickLabelBg
        .rect(pickLabel.x - 4, pickLabel.y - 2, pickLabel.width + 8, pickLabel.height + 4)
        .fill({ color: 0x000000, alpha: 0.7 })
    }

    // The screen's shake, in map pixels (the game session moves it).
    let shake: [number, number] = [0, 0]
    const applyCamera = () => {
      world.scale.set(camera.zoom)
      world.position.set((shake[0] - camera.x) * camera.zoom, (shake[1] - camera.y) * camera.zoom)
      drawPick()
    }

    // The camera travelling to a commando just selected; the player's drag or pinch stops it.
    const glide = new CameraGlide()
    let menuOpen = false
    const onGlide = (ticker: Ticker) => {
      if (!menuOpen && glide.update(camera, ticker.deltaMS)) applyCamera()
    }
    app.ticker.add(onGlide)
    cleanups.push(() => app.ticker.remove(onGlide))

    const pick = (sx: number, sy: number) => {
      const [wx, wy] = camera.screenToWorld(sx, sy)
      // Topmost first. Rectangle test only: transparent parts of a sprite still count.
      picked = null
      for (let i = records.length - 1; i >= 0; i--) {
        const record = records[i]!
        const { tile } = record
        if (record.current.startsWith('-') && !layerVisible.hiddenTiles) continue
        const top = tileScreenY(tile.y)
        if (wx >= tile.x && wx < tile.x + tile.width && wy >= top && wy < top + tile.height) {
          picked = record
          break
        }
      }
      drawPick()
      bus.emit('engine:tile-picked', picked && toPickedTile(picked))
    }

    /** Nearest entity point within its collision radius (or ENTITY_PICK_RADIUS) of a tap. */
    const pickEntity = (sx: number, sy: number): boolean => {
      const [wx, wy] = camera.screenToWorld(sx, sy)
      pickedEntity = null
      let best = Infinity
      for (const record of entityRecords) {
        const [ax, ay] = record.anchor
        // Back to world units, where the radius is measured.
        const d = Math.hypot(wx - ax, (wy - ay) / PROJECTION_Y_SCALE)
        if (d <= Math.max(record.entity.collisionRadius, ENTITY_PICK_RADIUS) && d < best) {
          best = d
          pickedEntity = record
        }
      }
      drawPick()
      bus.emit('engine:entity-picked', pickedEntity && toPickedEntity(pickedEntity))
      return pickedEntity !== null
    }

    applyDirection = () => {
      for (const record of entityRecords) {
        record.poses = entityPoses(record.entity, anims, frameSize, forcedDir)
        record.poses.forEach((pose, i) => placeSprite(record.sprites[i]!, pose))
        Object.assign(record.sortable, entitySortable(record.entity, record.poses))
      }
      arrange()
      baked.rebake()
      if (pickedEntity) bus.emit('engine:entity-picked', toPickedEntity(pickedEntity))
    }

    applyLayer = (layer) => {
      const visible = layerVisible[layer]
      if (layer === 'entities') {
        for (const { sprites } of entityRecords) for (const s of sprites) s.visible = visible
        game.setOthersVisible(visible)
        arrange()
        baked.rebake()
      } else if (layer === 'entityMarkers') {
        overlays.entityMarkers!.visible = visible
        if (!visible) clearEntityPick()
      } else if (layer === 'hiddenTiles') {
        for (const { current, sprites } of records) {
          if (current.startsWith('-')) for (const s of sprites) s.visible = visible
        }
        // The baked map does not see sprite changes until it is drawn again.
        baked.rebake()
        game.invalidateOccluders()
        if (!visible && picked?.current.startsWith('-')) clearPick()
      } else if (layer === 'tilePicker') {
        if (!visible) clearPick()
      } else if (layer === 'navRoute') {
        game.setRouteVisible(visible)
      } else if (layer === 'noises') {
        game.setNoisesVisible(visible)
      } else if (layer === 'footprints') {
        game.setFootprintsVisible(visible)
      } else if (layer === 'water') {
        if (!waterLayer) return
        setWaterHoles(visible)
        bakedGround.rebake()
      } else {
        overlays[layer]!.visible = visible
      }
    }
    const clearPick = () => {
      picked = null
      drawPick()
      bus.emit('engine:tile-picked', null)
    }
    const clearEntityPick = () => {
      pickedEntity = null
      drawPick()
      bus.emit('engine:entity-picked', null)
    }
    // The map was arranged and baked with the default entity layer and no forced direction.
    for (const layer of Object.keys(layerVisible) as DebugLayer[]) {
      if (layer !== 'entities' || !layerVisible.entities) applyLayer(layer)
    }
    if (forcedDir !== null) applyDirection()

    const onResize = (width: number, height: number) => {
      setViewport(width, height)
      applyCamera()
    }
    app.renderer.on('resize', onResize)
    cleanups.push(() => app.renderer.off('resize', onResize))

    const input: CameraInputOptions = {
      onChange: applyCamera,
      onZoomEnd: applyResolution,
      onUserMove: () => glide.cancel(),
      grab: { take: game.takeScope, onDrag: game.dragScope },
      onLongPress: (x, y) => {
        if (!layerVisible.entityMarkers && !layerVisible.tilePicker) game.longPress(x, y)
      },
      onTap: (x, y) => {
        // An entity marker wins over the tile under it.
        if (layerVisible.entityMarkers && pickEntity(x, y)) {
          if (picked) clearPick()
          return
        }
        if (layerVisible.tilePicker) {
          pick(x, y)
          return
        }
        game.tap(x, y)
      },
    }
    let detachInput: (() => void) | undefined
    const onPauseMenu = (open: boolean) => {
      if (menuOpen === open) return
      menuOpen = open
      if (open) {
        // Discard any captured pointers and pending tap before the player leaves the page.
        detachInput?.()
        applyResolution()
      } else {
        detachInput = attachCameraInput(app.canvas, camera, input)
      }
    }
    bus.on('ui:pause-menu', onPauseMenu)
    cleanups.push(() => {
      bus.off('ui:pause-menu', onPauseMenu)
      if (!menuOpen) detachInput?.()
    })

    /**
     * A ruin's `.CAMBIATILES` (FUN_0061a4a0 → FUN_00619120): in each polygon, for each pair in turn,
     * every tile showing `from` shows `to` (FUN_00618570; NADA, nothing); then every tile whose
     * sprite starts with `-R` shows it without the `-` (FUN_00618680): the ruins appear. Then the
     * map is arranged and baked again.
     */
    const polyByName = new Map(vol.polys.map((p) => [p.name, p]))
    const swapTiles = (swaps: readonly TileSwap[]) => {
      for (const swap of swaps) {
        const poly = polyByName.get(swap.poly)
        const polyRecords = poly ? (tilesByPoly.get(poly) ?? []) : []
        for (const [from, to] of swap.pairs) {
          for (const record of polyRecords) {
            if (record.current !== from) continue
            record.current = to
            const made = to === 'NADA' ? null : tileSprites(record.tile, to)
            if (made) {
              for (const sprite of record.sprites) sprite.destroy()
              record.sprites = made
            } else for (const sprite of record.sprites) sprite.visible = false
          }
        }
        for (const record of polyRecords) {
          if (!record.current.toUpperCase().startsWith('-R')) continue
          // The atlas keeps the sprite under its name in the VOL, with the `-`.
          record.current = record.current.slice(1)
          for (const sprite of record.sprites) sprite.visible = true
        }
      }
      arrange()
      baked.rebake()
    }

    let gameReady: Promise<void> | undefined
    if (initial) {
      gameReady = game.attach({
        camera,
        sec,
        polygons: vol.polys,
        obstacles: choq.polys,
        anims,
        elemSheet,
        commandos,
        kits,
        objects,
        houses,
        destructibles: missionRuins(vol.polys, entities, houseExplosions),
        goals,
        sensors,
        volPolys: vol.polys,
        swapTiles,
        initial,
        characters,
        entities,
        scenery,
        water: water && waterLayer ? { params: water, layer: waterLayer } : null,
        occluders: {
          order: () => bakedOrder,
          sprites: (item) =>
            entityBySortable.get(item)?.sprites ??
            tilesByPoly.get(item as VolPoly)?.flatMap((r) => r.sprites) ??
            [],
        },
        // Just above the baked map, under the debug overlays.
        addToMap: (layer) => world.addChildAt(layer, world.getChildIndex(bakedObjects.view) + 1),
        addToGround: (layer) => world.addChildAt(layer, world.getChildIndex(bakedObjects.view)),
        map: world,
        // Under the tile picker's box.
        addToScreen: (layer) => hud.addChildAt(layer, 0),
        focus: (x, y) => glide.start(camera, x, y),
        shake: (dx, dy) => {
          shake = [dx, dy]
          applyCamera()
        },
      })
      cleanups.push(() => game.destroy())
    }

    applyCamera()
    // The squad and verbs are now known. Let the UI prepare its artwork and music too.
    const pending: Promise<void>[] = []
    bus.emit('engine:prepare', (task) => pending.push(task))
    // A stalled request must also offer Retry. Never start the session after a timeout.
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Mission asset load timed out')), 120_000)
    })
    const cancelTimer = () => clearTimeout(timer)
    cleanups.push(cancelTimer)
    await Promise.race([Promise.all([gameReady, ...pending]), timeout]).finally(cancelTimer)
    if (destroyed) return
    detachInput = attachCameraInput(app.canvas, camera, input)
    game.start()
    bus.emit('engine:map-loaded', {
      mission: urls.id,
      tiles: records.length,
      entities: entityRecords.length,
    })
  }

  load().catch((error: unknown) => {
    if (destroyed) return
    console.error('Map viewer: failed to load the mission', error)
    bus.emit('engine:map-error', {
      message: error instanceof Error ? error.message : String(error),
    })
  })

  return {
    destroy() {
      if (destroyed) return
      destroyed = true
      // Reverse order: display objects go before the textures they use.
      for (const cleanup of cleanups.reverse()) cleanup()
      cleanups.length = 0
    },
  }
}

function toPickedTile({ poly, tile }: TileRecord): PickedTile {
  return {
    polyName: poly.name,
    sprite: tile.sprite,
    x: tile.x,
    y: tile.y,
    width: tile.width,
    height: tile.height,
    offsetX: tile.offsetX,
    offsetY: tile.offsetY,
    hidden: tile.hidden,
    transform: tile.transform.raw,
  }
}

function toPickedEntity({ entity, poses }: EntityRecord): PickedEntity {
  return {
    token: entity.token,
    class: entity.class,
    macro: entity.macro,
    side: entity.side,
    position: entity.position!,
    angle: entity.angle,
    angleSource: entity.angleSource,
    collisionRadius: entity.collisionRadius,
    positionAssumed: entity.positionAssumed,
    graphics: poses.map(({ anim, sequence, dir, directions }) => ({
      anim,
      sequence,
      dir,
      directions,
    })),
  }
}

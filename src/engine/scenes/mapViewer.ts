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
} from 'pixi.js'

import type { Bus, DebugLayer, PickedTile } from '@/bridge/bus'
import type { SecFile } from '@/formats/sec'
import type { VolFile, VolPoly, VolTile } from '@/formats/vol'
import { Camera } from '../map/camera'
import { bakeLayer } from '../map/bakedLayer'
import { attachCameraInput } from '../map/cameraInput'
import { createChoqOutlines, createSecNavmesh, createVolOutlines } from '../map/debugOverlays'
import type { MissionAssetUrls } from '../map/missionAssets'
import { tileScreenY } from '../map/projection'
import { sortPolys } from '../map/sortPolys'
import { placePiece, tilePieces } from '../map/tileLayout'

export interface MapViewer {
  destroy(): void
}

interface TileRecord {
  poly: VolPoly
  tile: VolTile
  sprites: Sprite[]
}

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
  const layerVisible: Record<DebugLayer, boolean> = {
    volOutlines: false,
    secNavmesh: false,
    choqObstacles: false,
    hiddenTiles: false,
    tilePicker: false,
  }

  // Layer switches can arrive before the map has loaded: remember them and apply on load.
  let applyLayer: (layer: DebugLayer) => void = () => {}
  const onDebugLayer = ({ layer, visible }: { layer: DebugLayer; visible: boolean }) => {
    layerVisible[layer] = visible
    applyLayer(layer)
  }
  bus.on('ui:debug-layer', onDebugLayer)
  cleanups.push(() => bus.off('ui:debug-layer', onDebugLayer))

  async function load() {
    const [atlasData, vol, choq, sec, atlasTexture] = await Promise.all([
      fetchJson<SpritesheetData>(urls.atlasJson),
      fetchJson<VolFile>(urls.vol),
      fetchJson<VolFile>(urls.choq),
      fetchJson<SecFile>(urls.sec),
      Assets.load<Texture>(urls.atlasPng),
    ])
    // Hand-built sheet: the JSON's meta.image is not used, Vite gives us the PNG URL.
    const sheet = new Spritesheet({ texture: atlasTexture, data: atlasData })
    await sheet.parse()
    const release = () => {
      sheet.destroy()
      void Assets.unload(urls.atlasPng)
    }
    // Destroyed while loading (unmount, HMR): nothing was built, just free the atlas.
    if (destroyed) return release()
    cleanups.push(release)
    build(vol, choq, sec, sheet)
  }

  function build(vol: VolFile, choq: VolFile, sec: SecFile, sheet: Spritesheet) {
    const mapWidth = vol.mapWidth
    const mapHeight = vol.mapHeight

    // One render group for the whole map: moving the camera updates a single matrix.
    const world = new Container({ isRenderGroup: true, label: 'map' })
    // No tile is drawn live: the whole map (ground and objects, in draw order) is composited at
    // 1:1 into render textures and only the finished image is scaled (see bakedLayer.ts). The
    // ground leaves holes under objects (~300k px in MAPA0000); filtering ground and objects
    // separately opened cracks along object edges that the game, which composites at 1:1, never
    // shows.
    const tilesSource = new Container({ label: 'tiles-source' })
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
      tilesSource.destroy({ children: true })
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

    const records: TileRecord[] = []
    const missing = new Set<string>()
    for (const poly of sortPolys(vol.polys)) {
      for (const tile of poly.tiles) {
        const base = sheet.textures[tile.sprite]
        if (!base) {
          missing.add(tile.sprite)
          continue
        }
        const repeat = tile.sprite.toUpperCase().endsWith('.BMP')
        const { flipX, flipY, light } = tile.transform
        const pieces = tilePieces(
          { ...tile, flipX, flipY },
          base.frame.width,
          base.frame.height,
          repeat,
        )
        const originY = tileScreenY(tile.y)
        const sprites = pieces.map((piece) => {
          const sprite = new Sprite(
            subTexture(base, tile.sprite, piece.srcX, piece.srcY, piece.width, piece.height),
          )
          const at = placePiece(piece, { flipX, flipY })
          sprite.position.set(tile.x + at.x, originY + at.y)
          sprite.scale.set(at.scaleX, at.scaleY)
          if (light) sprite.blendMode = 'add'
          applyBrightness(sprite, tile.brightness)
          sprite.visible = !tile.hidden
          tilesSource.addChild(sprite)
          return sprite
        })
        records.push({ poly, tile, sprites })
      }
    }
    if (missing.size > 0)
      console.info('Map viewer: sprites not in the atlas, skipped:', [...missing])

    const baked = bakeLayer(app.renderer, tilesSource, mapWidth, mapHeight)
    world.addChildAt(baked.view, 0)
    // world.destroy takes the chunk sprites; this frees their render textures.
    cleanups.push(() => baked.destroy())

    const overlays: Partial<Record<DebugLayer, Container>> = {
      secNavmesh: createSecNavmesh(sec),
      volOutlines: createVolOutlines(vol),
      choqObstacles: createChoqOutlines(choq),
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

    const camera = new Camera({ mapWidth, mapHeight })
    camera.setViewport(app.screen.width, app.screen.height)
    camera.centerOn(mapWidth / 2, mapHeight / 2)

    const drawPick = () => {
      pickBox.clear()
      pickLabelBg.clear()
      pickLabel.visible = picked !== null
      if (!picked) return
      const { tile } = picked
      const [x0, y0] = camera.worldToScreen(tile.x, tileScreenY(tile.y))
      const [x1, y1] = camera.worldToScreen(tile.x + tile.width, tileScreenY(tile.y) + tile.height)
      pickBox.rect(x0, y0, x1 - x0, y1 - y0).stroke({ color: 0x00e5ff, width: 2 })
      pickLabel.text = `${tile.sprite}  ·  ${picked.poly.name}`
      pickLabel.position.set(x0 + 4, Math.max(2, y0 - pickLabel.height - 4))
      pickLabelBg
        .rect(pickLabel.x - 4, pickLabel.y - 2, pickLabel.width + 8, pickLabel.height + 4)
        .fill({ color: 0x000000, alpha: 0.7 })
    }

    const applyCamera = () => {
      world.scale.set(camera.zoom)
      world.position.set(-camera.x * camera.zoom, -camera.y * camera.zoom)
      drawPick()
    }

    const pick = (sx: number, sy: number) => {
      const [wx, wy] = camera.screenToWorld(sx, sy)
      // Topmost first. Rectangle test only: transparent parts of a sprite still count.
      picked = null
      for (let i = records.length - 1; i >= 0; i--) {
        const record = records[i]!
        const { tile } = record
        if (tile.hidden && !layerVisible.hiddenTiles) continue
        const top = tileScreenY(tile.y)
        if (wx >= tile.x && wx < tile.x + tile.width && wy >= top && wy < top + tile.height) {
          picked = record
          break
        }
      }
      drawPick()
      bus.emit('engine:tile-picked', picked && toPickedTile(picked))
    }

    applyLayer = (layer) => {
      const visible = layerVisible[layer]
      if (layer === 'hiddenTiles') {
        for (const { tile, sprites } of records) {
          if (tile.hidden) for (const s of sprites) s.visible = visible
        }
        // The baked map does not see sprite changes until it is drawn again.
        baked.rebake()
        if (!visible && picked?.tile.hidden) clearPick()
      } else if (layer === 'tilePicker') {
        if (!visible) clearPick()
      } else {
        overlays[layer]!.visible = visible
      }
    }
    const clearPick = () => {
      picked = null
      drawPick()
      bus.emit('engine:tile-picked', null)
    }
    for (const layer of Object.keys(layerVisible) as DebugLayer[]) applyLayer(layer)

    const onResize = (width: number, height: number) => {
      camera.setViewport(width, height)
      applyCamera()
    }
    app.renderer.on('resize', onResize)
    cleanups.push(() => app.renderer.off('resize', onResize))

    const detachInput = attachCameraInput(app.canvas, camera, {
      onChange: applyCamera,
      onTap: (x, y) => {
        if (layerVisible.tilePicker) pick(x, y)
      },
    })
    cleanups.push(detachInput)

    applyCamera()
    bus.emit('engine:map-loaded', { mission: urls.id, tiles: records.length })
  }

  load().catch((error: unknown) => {
    // The atlas may have loaded even if something else failed.
    void Assets.unload(urls.atlasPng)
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

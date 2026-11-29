// Where an entity's sprites go on the map, and how it takes part in the draw order.
// Pure maths, no Pixi.

import { angleToDir, dir8ToDir, type AnmFile } from '@/formats/anm'
import { elemFrameName, type MissionEntity } from '@/formats/entities'
import { worldToScreen } from './projection'
import type { SortablePoly } from './sortPolys'

/** Height of an entity without one in `.VOLCOLISION`, for the draw order (any value > 0 works). */
const DEFAULT_HEIGHT = 40

export interface SpritePlacement {
  /** Frame name in the ELEM atlas. */
  frame: string
  /** Top-left corner of the drawn (already mirrored) image, in map pixels. */
  x: number
  y: number
  width: number
  height: number
  mirror: boolean
}

export interface GraphicPose {
  anim: string
  sequence: string
  /** Sprite index in the frame, and how many the frame has. */
  dir: number
  directions: number
  placement: SpritePlacement
}

/** Entities drawn on the map: not carried, with a position and at least one graphic. */
export function isDrawable(entity: MissionEntity): boolean {
  return !entity.carried && entity.position !== null && entity.graphics.length > 0
}

/**
 * The entity's point on screen, rounded so its sprites land on whole pixels (the map is
 * composited at 1:1). In MAPA0000 every drawn entity has z = 0.
 */
export function entityAnchor(entity: MissionEntity): [number, number] | null {
  if (!entity.position) return null
  return screenAnchor(...entity.position)
}

/** A world point on screen, rounded to whole map pixels. */
export function screenAnchor(x: number, y: number, z = 0): [number, number] {
  const [sx, sy] = worldToScreen(x, y, z)
  return [Math.round(sx), Math.round(sy)]
}

/**
 * First frame of each graphic's still pose, facing the entity's angle (or `forcedDir8`, one of
 * 8 directions mapped onto however many the frame has). The ANM offset is the top-left corner
 * of the drawn image: a mirrored sprite is flipped in place (see docs/formatos/anm.md).
 * Graphics whose ANM, sequence or sprite is missing are left out.
 */
export function entityPoses(
  entity: MissionEntity,
  anims: Readonly<Record<string, AnmFile>>,
  frameSize: (frame: string) => { width: number; height: number } | undefined,
  forcedDir8: number | null = null,
): GraphicPose[] {
  const anchor = entityAnchor(entity)
  if (!anchor || entity.carried) return []
  const poses: GraphicPose[] = []
  for (const graphic of entity.graphics) {
    const sequence = anims[graphic.anim]?.sequences.find((s) => s.name === graphic.sequence)
    const sprites = sequence?.frames[0]
    if (!sequence || !sprites || sprites.length === 0) continue
    const directions = sprites.length
    const dir =
      forcedDir8 === null ? angleToDir(entity.angle, directions) : dir8ToDir(forcedDir8, directions)
    const sprite = sprites[dir]!
    const frame = elemFrameName(graphic.anim, sprite.name)
    const size = frameSize(frame)
    if (!size) continue
    poses.push({
      anim: graphic.anim,
      sequence: sequence.name,
      dir,
      directions,
      placement: {
        frame,
        x: anchor[0] + sprite.dx,
        y: anchor[1] + sprite.dy,
        width: size.width,
        height: size.height,
        mirror: sprite.mirror,
      },
    })
  }
  return poses
}

/**
 * Sprite of one frame of a sequence, facing `angle`, with the entity's point at `anchor` (map
 * pixels, already rounded). Null if the sequence, frame or sprite is missing.
 */
export function framePlacement(
  anim: string,
  anm: AnmFile | undefined,
  sequenceName: string,
  frameIndex: number,
  angle: number,
  anchor: readonly [number, number],
  frameSize: (frame: string) => { width: number; height: number } | undefined,
): (SpritePlacement & { dir: number; directions: number }) | null {
  const sequence = anm?.sequences.find((s) => s.name === sequenceName)
  const sprites = sequence?.frames[Math.min(frameIndex, sequence.frames.length - 1)]
  if (!sprites || sprites.length === 0) return null
  const directions = sprites.length
  const dir = angleToDir(angle, directions)
  const sprite = sprites[dir]!
  const frame = elemFrameName(anim, sprite.name)
  const size = frameSize(frame)
  if (!size) return null
  return {
    frame,
    x: anchor[0] + sprite.dx,
    y: anchor[1] + sprite.dy,
    width: size.width,
    height: size.height,
    mirror: sprite.mirror,
    dir,
    directions,
  }
}

/**
 * The entity as a volume for `sortPolys`: its footprint (a circle of the collision radius, or
 * the `.VOLCOLISION` polygon turned by its angle) around its point, extruded by the collision
 * height, with its sprites as the screen rectangles.
 */
export function entitySortable(entity: MissionEntity, poses: readonly GraphicPose[]): SortablePoly {
  const [cx, cy, cz] = entity.position ?? [0, 0, 0]
  const collision = entity.collision
  let points: [number, number][] = []
  if (collision?.kind === 'poly' && collision.vertices.length >= 3) {
    // Local +x is the facing; angles grow clockwise with +y south, the usual rotation in y-down.
    const a = (entity.angle * Math.PI) / 180
    const cos = Math.cos(a)
    const sin = Math.sin(a)
    points = collision.vertices.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos])
  }
  return {
    name: entity.token,
    cx,
    cy,
    cz,
    height: collision && collision.h > 0 ? collision.h : DEFAULT_HEIGHT,
    points,
    radius: entity.collisionRadius,
    tiles: poses.map(({ placement: { x, y, width, height } }) => ({ x, y, width, height })),
  }
}

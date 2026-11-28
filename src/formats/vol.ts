// VOL: static volumes of a map (polygons in world coordinates + the sprite tiles that draw them).
// Also used by CHOQxxxx.VOL (small obstacles). `;` starts a comment.

import { FormatError, splitLines, toNumber } from './text.ts'

export type VolPolyKind = 'POLY' | 'POLYRAMPA' | 'POLYZOOM'

/** TRANSF field, read by character position. */
export interface VolTransform {
  /** `X` in the 1st position: horizontal mirror. */
  flipX: boolean
  /** `Y` in the 2nd position: vertical flip. */
  flipY: boolean
  /** `L` in the 3rd position: explosion or light (additive). */
  light: boolean
  /** The field as written, e.g. `"X  "`. */
  raw: string
}

export interface VolTile {
  /** Destination in screen pixels. Raw value: `y = -1` is kept as is (the viewer draws it at 0). */
  x: number
  y: number
  width: number
  height: number
  /** Crop origin inside the sprite. For tiled `.BMP` textures it wraps around. */
  offsetX: number
  offsetY: number
  /** 0 normal, +20 white, −20 black. */
  brightness: number
  /** Sprite name exactly as in the WAD, including a leading `-` if there is one. */
  sprite: string
  /** Leading `-` in the name: hidden state (after a destruction). Not drawn. */
  hidden: boolean
  transform: VolTransform
}

export interface VolPoly {
  kind: VolPolyKind
  name: string
  /** Centre in world coordinates. */
  cx: number
  cy: number
  cz: number
  height: number
  /** POLYRAMPA only. */
  endHeight?: number
  /** POLYZOOM only. */
  zoom?: number
  /** Vertices relative to the centre, in world coordinates. */
  points: [number, number][]
  radius?: number
  /** 8 debris ids for destructions (unused for now). */
  extraInfo?: number[]
  tiles: VolTile[]
}

export interface VolFile {
  /** `MAPDIMXY`: map size in screen pixels. */
  mapWidth: number
  mapHeight: number
  polys: VolPoly[]
  /** Top-level `EXTRASPRITE` names (not present in MAPA0000). */
  extraSprites: string[]
}

/** Splits on commas outside quotes. Quoted fields keep their inner spaces; others are trimmed. */
function splitArgs(rest: string): string[] {
  const args: string[] = []
  let current = ''
  let quoted = false
  for (const c of rest) {
    if (c === '"') {
      quoted = !quoted
      current += c
    } else if (c === ',' && !quoted) {
      args.push(current)
      current = ''
    } else {
      current += c
    }
  }
  args.push(current)
  return args.map((a) => a.trim())
}

function unquote(raw: string, line: number): string {
  if (raw.length < 2 || !raw.startsWith('"') || !raw.endsWith('"')) {
    throw new FormatError('VOL', `expected a quoted string, got ${raw}`, line)
  }
  return raw.slice(1, -1)
}

/** Removes a `;` comment, ignoring `;` inside quotes. */
function stripComment(line: string): string {
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted
    else if (line[i] === ';' && !quoted) return line.slice(0, i)
  }
  return line
}

export function parseTransform(raw: string): VolTransform {
  return {
    flipX: raw[0]?.toUpperCase() === 'X',
    flipY: raw[1]?.toUpperCase() === 'Y',
    light: raw[2]?.toUpperCase() === 'L',
    raw,
  }
}

interface PendingPoly {
  poly: VolPoly
  nVert: number
  nTiles: number
  line: number
}

export function parseVol(text: string): VolFile {
  let mapWidth: number | undefined
  let mapHeight: number | undefined
  const polys: VolPoly[] = []
  const extraSprites: string[] = []
  let pending: PendingPoly | null = null

  const close = () => {
    if (!pending) return
    const { poly, nVert, nTiles, line } = pending
    if (poly.points.length !== nVert || poly.tiles.length !== nTiles) {
      throw new FormatError(
        'VOL',
        `${poly.kind} "${poly.name}" declares ${nVert} points and ${nTiles} tiles, ` +
          `found ${poly.points.length} and ${poly.tiles.length}`,
        line,
      )
    }
    polys.push(poly)
    pending = null
  }

  const lines = splitLines(text)
  lines.forEach((rawLine, index) => {
    const lineNo = index + 1
    const content = stripComment(rawLine).trim()
    if (content === '' || content === '{' || content === '}' || content === 'MAPTABPOLYS') return

    const match = /^(\S+)\s*(.*)$/.exec(content)!
    const keyword = match[1]!.toUpperCase()
    const args = splitArgs(match[2]!)
    const num = (i: number) => toNumber(args[i] ?? '', 'VOL', lineNo)
    const expect = (n: number) => {
      if (args.length !== n) {
        throw new FormatError('VOL', `${keyword} expects ${n} fields, got ${args.length}`, lineNo)
      }
    }
    const current = () => {
      if (!pending) throw new FormatError('VOL', `${keyword} outside a polygon`, lineNo)
      return pending.poly
    }

    switch (keyword) {
      case 'MAPDIMXY':
        expect(2)
        mapWidth = num(0)
        mapHeight = num(1)
        return
      case 'POLY':
      case 'POLYRAMPA':
      case 'POLYZOOM': {
        close()
        // Common prefix: name, cx, cy, cz. Then the kind-specific fields, then #vertices, #tiles.
        const layout = { POLY: 7, POLYRAMPA: 8, POLYZOOM: 8 }[keyword]
        expect(layout)
        const poly: VolPoly = {
          kind: keyword,
          name: unquote(args[0]!, lineNo),
          cx: num(1),
          cy: num(2),
          cz: num(3),
          height: 0,
          points: [],
          tiles: [],
        }
        if (keyword === 'POLY') {
          poly.height = num(4)
        } else if (keyword === 'POLYRAMPA') {
          poly.height = num(4)
          poly.endHeight = num(5)
        } else {
          poly.zoom = num(4)
          poly.height = num(5)
        }
        pending = { poly, nVert: num(layout - 2), nTiles: num(layout - 1), line: lineNo }
        return
      }
      case 'POINT':
        expect(2)
        current().points.push([num(0), num(1)])
        return
      case 'RADIO':
        expect(1)
        current().radius = num(0)
        return
      case 'EXTRAINFO':
        current().extraInfo = args.map((_, i) => num(i))
        return
      case 'TILE': {
        expect(9)
        const sprite = unquote(args[7]!, lineNo)
        current().tiles.push({
          x: num(0),
          y: num(1),
          width: num(2),
          height: num(3),
          offsetX: num(4),
          offsetY: num(5),
          brightness: num(6),
          sprite,
          hidden: sprite.startsWith('-'),
          transform: parseTransform(unquote(args[8]!, lineNo)),
        })
        return
      }
      case 'EXTRASPRITE':
        close()
        expect(1)
        extraSprites.push(unquote(args[0]!, lineNo))
        return
      default:
        throw new FormatError('VOL', `unknown keyword ${keyword}`, lineNo)
    }
  })
  close()

  if (mapWidth === undefined || mapHeight === undefined) {
    throw new FormatError('VOL', 'missing MAPDIMXY')
  }
  return { mapWidth, mapHeight, polys, extraSprites }
}

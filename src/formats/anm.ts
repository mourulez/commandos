// ANM: animations of an element (`DATOS/RECURSOS/ELEM/<NAME>.ANM`), sprites in `<NAME>.WAD`.
// Text, CRLF, one statement per line. See docs/formatos/anm.md.

import { FormatError, splitLines, toNumber } from './text.ts'

export interface AnmSprite {
  /** WAD image name, e.g. `ALAN0000.RLE`. */
  name: string
  /** Offset of the drawn image's top-left corner from the entity's point (screen pixels). */
  dx: number
  dy: number
  /** Last field as written: 0–3. Bit 0 is the mirror; bit 1 only appears in effects (open). */
  flags: number
  /** Drawn flipped horizontally (bit 0 of `flags`). */
  mirror: boolean
  /** `SIZESPRITE` only: two extra numbers between the offset and the mirror flag. Open. */
  size?: [number, number]
  /** `HOTSPOT x,y,?` lines after the sprite, as written. */
  hotspots: [number, number, number][]
}

/** One frame: one sprite per direction (1 in objects, 8/16/24/48 in characters and vehicles). */
export type AnmFrame = AnmSprite[]

export type AnmSequenceKind = 'loop' | 'once' | 'chain'

export interface AnmSequence {
  name: string
  /** `SEQUENCE` loops, `NLSEQUENCE` plays once, `CHAINSEQUENCE` goes from one sequence to another. */
  kind: AnmSequenceKind
  /** The two numbers after the frame count. Not named yet (open). */
  unknown: [number, number]
  /** `CHAINSEQUENCE` only. */
  from?: string
  to?: string
  /** `NHOTSPOTS` of the sequence (0 if not given). */
  hotspotCount: number
  frames: AnmFrame[]
}

export interface AnmFile {
  sequences: AnmSequence[]
  /** Tolerated inconsistencies in the file (see parseAnm). */
  warnings: string[]
}

function unquote(raw: string, line: number): string {
  const s = raw.trim()
  if (s.length < 2 || !s.startsWith('"') || !s.endsWith('"'))
    throw new FormatError('ANM', `expected a quoted name, got ${raw}`, line)
  return s.slice(1, -1)
}

/**
 * Parses an ANM. Frames per sequence and sprites per frame are checked: a mismatch fails with the
 * line number. Two inconsistencies of the game's files are tolerated and reported in `warnings`:
 * sprites with no HOTSPOT in a sequence that declares them (METRALLA.ANM) and a NUM_SEQUENCES
 * that does not match (TPNZ3.ANM repeats REPOSO).
 */
export function parseAnm(text: string): AnmFile {
  const sequences: AnmSequence[] = []
  const warnings: string[] = []
  let spritesWithoutHotspots = 0
  let declaredSequences: number | null = null
  let sequence: AnmSequence | null = null
  let declaredFrames = 0
  let frame: AnmFrame | null = null
  let frameLine = 0
  let declaredSprites = 0
  let sprite: AnmSprite | null = null
  let spriteLine = 0

  const closeSprite = () => {
    if (sprite && sequence && sprite.hotspots.length === 0 && sequence.hotspotCount > 0) {
      spritesWithoutHotspots++
    } else if (sprite && sequence && sprite.hotspots.length !== sequence.hotspotCount) {
      throw new FormatError(
        'ANM',
        `${sprite.name} has ${sprite.hotspots.length} HOTSPOT, the sequence declares ${sequence.hotspotCount}`,
        spriteLine,
      )
    }
    sprite = null
  }
  const closeFrame = () => {
    closeSprite()
    if (frame && frame.length !== declaredSprites) {
      throw new FormatError(
        'ANM',
        `FRAME ${declaredSprites} has ${frame.length} sprites`,
        frameLine,
      )
    }
    frame = null
  }
  const closeSequence = () => {
    closeFrame()
    if (sequence && sequence.frames.length !== declaredFrames) {
      throw new FormatError(
        'ANM',
        `sequence ${sequence.name} declares ${declaredFrames} frames, has ${sequence.frames.length}`,
      )
    }
    sequence = null
  }

  const lines = splitLines(text)
  let opened = false
  let closed = false
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1
    const line = lines[i]!.trim()
    if (line === '') continue
    if (closed) throw new FormatError('ANM', `content after '}': ${line}`, lineNo)
    if (line === '{') {
      if (opened) throw new FormatError('ANM', "second '{'", lineNo)
      opened = true
      continue
    }
    if (!opened) throw new FormatError('ANM', `expected '{', got ${line}`, lineNo)
    if (line === '}') {
      closeSequence()
      closed = true
      continue
    }

    const space = line.search(/\s/)
    const keyword = space < 0 ? line : line.slice(0, space)
    const rest = space < 0 ? '' : line.slice(space + 1)
    const fields = rest.split(',')
    const num = (k: number) => toNumber(fields[k] ?? '', 'ANM', lineNo)
    const expectFields = (n: number) => {
      if (fields.length !== n)
        throw new FormatError('ANM', `${keyword} needs ${n} fields, got ${fields.length}`, lineNo)
    }

    switch (keyword) {
      case 'NUM_SEQUENCES':
        declaredSequences = toNumber(rest, 'ANM', lineNo)
        break
      case 'SEQUENCE':
      case 'NLSEQUENCE':
      case 'CHAINSEQUENCE': {
        closeSequence()
        const chain = keyword === 'CHAINSEQUENCE'
        expectFields(chain ? 6 : 4)
        const current: AnmSequence = {
          name: unquote(fields[0]!, lineNo),
          kind: chain ? 'chain' : keyword === 'SEQUENCE' ? 'loop' : 'once',
          unknown: [num(2), num(3)],
          hotspotCount: 0,
          frames: [],
        }
        if (chain) {
          current.from = unquote(fields[4]!, lineNo)
          current.to = unquote(fields[5]!, lineNo)
        }
        declaredFrames = num(1)
        sequence = current
        sequences.push(current)
        break
      }
      case 'NHOTSPOTS':
        if (!sequence) throw new FormatError('ANM', 'NHOTSPOTS outside a sequence', lineNo)
        if (sequence.frames.length > 0)
          throw new FormatError('ANM', 'NHOTSPOTS after the first FRAME', lineNo)
        sequence.hotspotCount = toNumber(rest, 'ANM', lineNo)
        break
      case 'FRAME': {
        if (!sequence) throw new FormatError('ANM', 'FRAME outside a sequence', lineNo)
        closeFrame()
        declaredSprites = toNumber(rest, 'ANM', lineNo)
        const current: AnmFrame = []
        frame = current
        frameLine = lineNo
        sequence.frames.push(current)
        break
      }
      case 'SPRITE':
      case 'SIZESPRITE': {
        if (!frame) throw new FormatError('ANM', `${keyword} outside a FRAME`, lineNo)
        closeSprite()
        const sized = keyword === 'SIZESPRITE'
        expectFields(sized ? 6 : 4)
        const flags = num(sized ? 5 : 3)
        const current: AnmSprite = {
          name: unquote(fields[0]!, lineNo),
          dx: num(1),
          dy: num(2),
          flags,
          mirror: (flags & 1) !== 0,
          hotspots: [],
        }
        if (sized) current.size = [num(3), num(4)]
        ;(frame as AnmFrame).push(current)
        sprite = current
        spriteLine = lineNo
        break
      }
      case 'HOTSPOT':
        if (!sprite) throw new FormatError('ANM', 'HOTSPOT without a SPRITE', lineNo)
        expectFields(3)
        ;(sprite as AnmSprite).hotspots.push([num(0), num(1), num(2)])
        break
      default:
        throw new FormatError('ANM', `unknown keyword ${keyword}`, lineNo)
    }
  }
  if (!closed) throw new FormatError('ANM', "missing '}'")
  if (declaredSequences !== null && declaredSequences !== sequences.length)
    warnings.push(`NUM_SEQUENCES ${declaredSequences}, found ${sequences.length} sequences`)
  if (spritesWithoutHotspots > 0)
    warnings.push(`${spritesWithoutHotspots} sprites without the HOTSPOT their sequence declares`)
  return { sequences, warnings }
}

/** Every sprite name an ANM uses, sorted, without repeats. */
export function anmSpriteNames(anm: AnmFile): string[] {
  const names = new Set<string>()
  for (const s of anm.sequences) for (const f of s.frames) for (const sp of f) names.add(sp.name)
  return [...names].sort()
}

/**
 * Pose a still entity shows: the first of `preferred` that exists (REPOSO by default),
 * otherwise the first sequence.
 */
export function initialSequence(
  anm: AnmFile,
  preferred: readonly string[] = ['REPOSO'],
): AnmSequence | undefined {
  for (const name of preferred) {
    const found = anm.sequences.find((s) => s.name.toUpperCase() === name.toUpperCase())
    if (found) return found
  }
  return anm.sequences[0]
}

/**
 * Sprite index in a frame of `directions` sprites for an angle in degrees.
 *
 * Direction 0 faces east (+x) and they go clockwise on screen: with 8, 0 E, 1 SE, 2 S (towards
 * the camera), 3 SW, 4 W, 5 NW, 6 N, 7 NE. `.ANGULO` uses the same convention: 0° east, growing
 * clockwise (+y of the world is south). See docs/formatos/anm.md for the evidence.
 */
export function angleToDir(angle: number, directions: number): number {
  if (directions <= 1) return 0
  const step = 360 / directions
  return (((Math.round(angle / step) % directions) + directions) % directions) | 0
}

/** Maps one of 8 directions to the closest of `directions` (for the forced-direction switch). */
export function dir8ToDir(dir8: number, directions: number): number {
  return angleToDir(dir8 * 45, directions)
}

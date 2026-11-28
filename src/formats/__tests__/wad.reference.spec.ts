// @vitest-environment node
// Equivalence with the reference decoder (source-data/verificacion/wad_referencia.py).
// source-data is outside git, so this only runs where the game files, Python and Pillow exist.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'

import { decodeWadImage, parseWad } from '../wad'

const root = new URL('../../../', import.meta.url)
const wadPath = fileURLToPath(
  new URL('source-data/original/DATOS/RECURSOS/BMPS/MAP/FASE0000.WAD', root),
)
const referenceDir = fileURLToPath(new URL('source-data/verificacion/', root))

// Prints one JSON line per image: name, size and SHA-1 of the RGBA bytes Pillow renders.
const SCRIPT = `
import hashlib, json, sys
sys.path.insert(0, sys.argv[1])
import wad_referencia as w
d, npal, pals, nimg, imgs, end = w.load(sys.argv[2])
print(json.dumps({"palettes": npal, "images": nimg, "end": end, "size": len(d)}))
for name, img in imgs.items():
    im = w.render(img, pals)
    print(json.dumps({"name": name, "w": im.width, "h": im.height,
                      "sha1": hashlib.sha1(im.tobytes()).hexdigest()}))
`

function findPython(): string | null {
  for (const cmd of ['python3', 'python', 'py']) {
    const r = spawnSync(cmd, ['-c', 'import PIL'], { encoding: 'utf8' })
    if (r.status === 0) return cmd
  }
  return null
}

const python = existsSync(wadPath) && existsSync(referenceDir) ? findPython() : null

describe.skipIf(python === null)('WAD decoder vs wad_referencia.py', () => {
  it('reads FASE0000.WAD exactly and decodes every image to the same RGBA', () => {
    const run = spawnSync(python!, ['-c', SCRIPT, referenceDir, wadPath], {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    })
    // stderr in the object so a Python failure shows its traceback.
    expect({ status: run.status, stderr: run.stderr }).toEqual({ status: 0, stderr: '' })
    const [summary, ...lines] = run.stdout
      .trim()
      .split(/\r?\n/)
      .map((l) => JSON.parse(l))

    const bytes = new Uint8Array(readFileSync(wadPath))
    const wad = parseWad(bytes) // throws if a single byte is left over
    expect(summary).toEqual({
      palettes: wad.palettes.length,
      images: wad.images.length,
      end: bytes.length,
      size: bytes.length,
    })

    const reference = new Map<string, { w: number; h: number; sha1: string }>(
      lines.map((l: { name: string; w: number; h: number; sha1: string }) => [l.name, l]),
    )
    expect(reference.size).toBe(wad.images.length)
    const kinds = new Set<string>()
    for (const image of wad.images) {
      const rgba = decodeWadImage(image, wad.palettes[image.paletteId]!)
      const sha1 = createHash('sha1').update(rgba).digest('hex')
      expect({ name: image.name, w: image.width, h: image.height, sha1 }).toEqual({
        name: image.name,
        ...reference.get(image.name),
      })
      kinds.add(image.kind)
    }
    // The sample really covers both encodings.
    expect([...kinds].sort()).toEqual(['BMP', 'RLE'])
  }, 120_000)
})
